#include <limits.h>
#include <openssl/bn.h>
#include <openssl/crypto.h>
#include <openssl/evp.h>
#include <openssl/encoder.h>
#include <openssl/pem.h>
#include <openssl/rsa.h>

// Thin, length-checked adapters. No reader protocol or secret logging here.
int dp_equal(const unsigned char *a, size_t n, const unsigned char *b, size_t m) {
    return n == m && CRYPTO_memcmp(a, b, n) == 0;
}

int dp_mac(const unsigned char *key, size_t k, const unsigned char *data, size_t n,
           unsigned char *out, size_t len) {
    size_t written = 0;
    return EVP_Q_mac(NULL, "HMAC", NULL, "SHA256", NULL, key, k, data, n,
                     out, len, &written) != NULL && written == 32;
}

int dp_derive(const unsigned char *secret, size_t n, const unsigned char *salt, size_t s,
              int rounds, unsigned char *out, size_t len) {
    return n <= INT_MAX && s <= INT_MAX && len <= INT_MAX &&
        PKCS5_PBKDF2_HMAC((const char *)secret, (int)n, salt, (int)s, rounds,
                          EVP_sha256(), (int)len, out);
}

int dp_group14(const unsigned char *peer, size_t n, unsigned char *pub, size_t p,
               unsigned char *shared, size_t s) {
    if (n < 1 || n > 257 || p != 256 || s != 256) return 0;
    BN_CTX *ctx = BN_CTX_new();
    BIGNUM *prime = BN_get_rfc3526_prime_2048(NULL), *x = BN_secure_new();
    BIGNUM *y = BN_bin2bn(peer, (int)n, NULL), *tmp = BN_new(), *g = BN_new();
    int ok = ctx && prime && x && y && tmp && g &&
        BN_set_word(g, 2) && BN_copy(tmp, prime) && BN_sub_word(tmp, 1) &&
        BN_cmp(y, BN_value_one()) > 0 && BN_cmp(y, tmp) < 0 &&
        BN_priv_rand(x, 256, BN_RAND_TOP_ONE, BN_RAND_BOTTOM_ANY) &&
        BN_mod_exp_mont_consttime(tmp, g, x, prime, ctx, NULL) &&
        BN_bn2binpad(tmp, pub, 256) == 256 &&
        BN_mod_exp_mont_consttime(tmp, y, x, prime, ctx, NULL) &&
        BN_bn2binpad(tmp, shared, 256) == 256;
    BN_clear_free(tmp);
    BN_clear_free(x);
    BN_free(prime);
    BN_free(y);
    BN_free(g);
    BN_CTX_free(ctx);
    return ok;
}

int dp_aes(int encrypt, const unsigned char *key, size_t k, const unsigned char *iv, size_t v,
           const unsigned char *data, size_t n, unsigned char *out, size_t len) {
    if (k != 16 || v != 16 || n > INT_MAX - 16 || len < n + 16) return -1;
    EVP_CIPHER_CTX *ctx = EVP_CIPHER_CTX_new();
    int a = 0, b = 0;
    int ok = ctx && EVP_CipherInit_ex(ctx, EVP_aes_128_cbc(), NULL, key, iv, encrypt) &&
        EVP_CipherUpdate(ctx, out, &a, data, (int)n) && EVP_CipherFinal_ex(ctx, out + a, &b);
    EVP_CIPHER_CTX_free(ctx);
    return ok ? a + b : -1;
}

static int encode(EVP_PKEY *key, int selection, unsigned char *dst, size_t *size) {
    OSSL_ENCODER_CTX *ctx = OSSL_ENCODER_CTX_new_for_pkey(key, selection, "PEM", "type-specific", NULL);
    size_t left = *size;
    int ok = ctx && OSSL_ENCODER_to_data(ctx, &dst, &left);
    *size -= left;
    OSSL_ENCODER_CTX_free(ctx);
    return ok;
}

int dp_keypair(unsigned char *priv, size_t a, unsigned char *pub, size_t b, size_t *n, size_t *m) {
    EVP_PKEY *key = EVP_RSA_gen(2048);
    *n = a;
    *m = b;
    int ok = key && encode(key, EVP_PKEY_KEYPAIR, priv, n) &&
        encode(key, EVP_PKEY_PUBLIC_KEY, pub, m);
    EVP_PKEY_free(key);
    return ok;
}

static int no_passphrase(char *buf, int size, int rwflag, void *data) { return 0; }

int dp_sign(const unsigned char *pem, size_t n, const unsigned char *message, size_t m,
            unsigned char *out, size_t len) {
    if (n == 0 || n > INT_MAX) return -1;
    BIO *bio = BIO_new_mem_buf(pem, (int)n);
    EVP_PKEY *key = bio ? PEM_read_bio_PrivateKey(bio, NULL, no_passphrase, NULL) : NULL;
    EVP_MD_CTX *md = EVP_MD_CTX_new();
    EVP_PKEY_CTX *ctx = NULL;
    int ok = md && key && EVP_PKEY_is_a(key, "RSA") &&
        EVP_DigestSignInit(md, &ctx, EVP_sha256(), NULL, key) > 0 &&
        EVP_PKEY_CTX_set_rsa_padding(ctx, RSA_PKCS1_PADDING) > 0 &&
        EVP_DigestSign(md, out, &len, message, m) > 0;
    EVP_MD_CTX_free(md);
    EVP_PKEY_free(key);
    BIO_free(bio);
    return ok ? (int)len : -1;
}
