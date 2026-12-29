"""The reader side of the registration exchange using ephemeral test credentials."""
from base64 import b64decode, b64encode
import hashlib
import hmac
import os
from uuid import UUID

from cryptography.hazmat.primitives import padding, serialization
from cryptography.hazmat.primitives.asymmetric import dh
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

# RFC 3526, group 14
PRIME = int(
    "FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74"
    "020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F1437"
    "4FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED"
    "EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF05"
    "98DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB"
    "9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B"
    "E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF695581718"
    "3995497CEA956AE515D2261898FA051015728E5A8AACAA68FFFFFFFFFFFFFFFF", 16)


def reply(**data):
    return 200, {k: b64encode(v).decode() for k, v in data.items()}


class Pairing:
    def __init__(self, pin):
        self.pin = pin.encode()
        self.n1, self.mac, self.es = os.urandom(16), os.urandom(6), os.urandom(16)
        self.group = dh.DHParameterNumbers(PRIME, 2)
        self.key = self.group.parameters().generate_private_key()
        self.yb = b"\0" + self.key.public_key().public_numbers().y.to_bytes(256, "big")

    def tag(self, *parts):
        return hmac.digest(self.auth, b"".join(parts), "sha256")

    def wrap(self, data):
        iv = os.urandom(16)
        cipher = Cipher(algorithms.AES(self.kek), modes.CBC(iv)).encryptor()
        pad = padding.PKCS7(128).padder()
        padded = pad.update(data + self.tag(data)[:8]) + pad.finalize()
        return cipher.update(padded) + cipher.finalize() + iv

    def unwrap(self, data):
        cipher = Cipher(algorithms.AES(self.kek), modes.CBC(data[-16:])).decryptor()
        pad = padding.PKCS7(128).unpadder()
        plain = pad.update(cipher.update(data[:-16]) + cipher.finalize()) + pad.finalize()
        assert self.tag(plain[:-8])[:8] == plain[-8:]
        return plain[:-8]

    def __call__(self, reader, path, data):
        if path == "/register/cleanup":
            return 200, {}
        if path == "/register/pin":
            return reply(a=self.n1, b=self.mac, c=self.yb)
        m = {k: b64decode(v) for k, v in data.items()}
        assert m["a"] == self.n1
        if path == "/register/hash":
            self.n2, self.ya = m["b"], m["d"]
            assert m["c"] == self.mac and len(self.ya) == 257 and not self.ya[0]
            peer = dh.DHPublicNumbers(int.from_bytes(self.ya, "big"), self.group).public_key()
            shared = self.key.exchange(peer)
            derived = hashlib.pbkdf2_hmac("sha256", shared, self.n1 + self.mac + self.n2, 10000, 48)
            self.auth, self.kek = derived[:32], derived[32:]
            transcript = self.n1 + self.n2 + self.mac + self.ya
            assert m["e"] == self.tag(self.n1, self.mac, self.yb, transcript)
            self.ehash = self.tag(self.es, self.tag(self.pin), self.yb, self.ya)
            self.mac3 = self.tag(transcript, m["e"], self.n2, self.ehash)
            return reply(a=self.n2, b=self.ehash, e=self.mac3)
        if path == "/register/ca":
            assert m["e"] == self.tag(self.n2, self.ehash, self.mac3, self.n1, m["b"], m["d"])
            assert m["b"] == self.tag(self.unwrap(m["d"]), self.tag(self.pin), self.yb, self.ya)
            self.wrapped = self.wrap(self.es + b"fixture certificate")
            self.mac5 = self.tag(self.n1, m["b"], m["d"], m["e"], self.n2, self.wrapped)
            return reply(a=self.n2, d=self.wrapped, e=self.mac5)
        assert path == "/register"
        assert m["e"] == self.tag(self.n2, self.wrapped, self.mac5, self.n1, m["d"])
        payload = self.unwrap(m["d"])
        reader.client_id = str(UUID(payload[:36].decode()))
        assert payload[36:].startswith(b"-----BEGIN RSA PUBLIC KEY-----")
        reader.client = serialization.load_pem_public_key(payload[36:])
        return 200, {}
