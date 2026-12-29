#include <arpa/inet.h>
#include <curl/curl.h>
#include <errno.h>
#include <ifaddrs.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

// curl owns the connection cache. Only in-memory responses use the two buffers.
typedef struct { unsigned char *data; size_t len, cap; } Buffer;
typedef struct { CURL *easy; Buffer body, headers; } Client;

static size_t append(char *data, size_t size, size_t count, void *context) {
    Buffer *buf = context;
    if (size && count > SIZE_MAX / size) return 0;
    size_t n = size * count;
    if (n > SIZE_MAX / 2 - buf->len) return 0;
    if (buf->len + n > buf->cap) {
        size_t cap = 2 * (buf->len + n);
        void *p = realloc(buf->data, cap);
        if (!p) return 0;
        buf->data = p;
        buf->cap = cap;
    }
    if (n) memcpy(buf->data + buf->len, data, n);
    buf->len += n;
    return n;
}

// Blood owns the staging file. Borrow its descriptor only during curl_easy_perform.
static size_t write_chunk(char *data, size_t size, size_t count, void *context) {
    if (size && count > SIZE_MAX / size) return 0;
    size_t n = size * count, pos = 0;
    while (pos < n) {
        ssize_t written = write(*(int *)context, data + pos, n - pos);
        if (written < 0 && errno == EINTR) continue;
        if (written <= 0) return 0;
        pos += (size_t)written;
    }
    return n;
}

Client *dp_open(void) {
    Client *c = calloc(1, sizeof *c);
    if (c && !(c->easy = curl_easy_init())) { free(c); return NULL; }
    return c;
}

void dp_close(Client *c) {
    curl_easy_cleanup(c->easy);
    free(c->body.data);
    free(c->headers.data);
    free(c);
}

void dp_copy(const Client *c, unsigned char *body, size_t n, unsigned char *headers, size_t h) {
    if (n && n == c->body.len) memcpy(body, c->body.data, n);
    if (h && h == c->headers.len) memcpy(headers, c->headers.data, h);
}

#define SET(option, value) do { if ((err = curl_easy_setopt(easy, CURLOPT_##option, value))) goto done; } while (0)
long dp_send(Client *c, const char *method, const char *url, const char *cookie,
             const unsigned char *body, size_t len, const char *filename, long timeout,
             int output_fd, size_t *body_size, size_t *header_size) {
    CURL *easy = c->easy;
    curl_easy_reset(easy);
    c->body.len = c->headers.len = 0;
    curl_mime *mime = NULL;
    struct curl_slist *headers = NULL;
    long status = 0;
    CURLcode err;
    SET(URL, url);
    SET(PROTOCOLS_STR, "http,https");
    SET(HTTP_VERSION, CURL_HTTP_VERSION_1_1);
    SET(PROXY, "");
    SET(NOSIGNAL, 1L);
    SET(TIMEOUT_MS, timeout);
    // Sony readers use self-signed certificates. Never follow redirects or use a proxy.
    SET(SSL_VERIFYPEER, 0L);
    SET(SSL_VERIFYHOST, 0L);
    if (output_fd >= 0) {
        SET(WRITEFUNCTION, write_chunk);
        SET(WRITEDATA, &output_fd);
    } else {
        SET(WRITEFUNCTION, append);
        SET(WRITEDATA, &c->body);
        SET(HEADERFUNCTION, append);
        SET(HEADERDATA, &c->headers);
    }
    SET(CUSTOMREQUEST, method);
    if (*cookie) SET(COOKIE, cookie);
    if (*filename) {
        mime = curl_mime_init(easy);
        curl_mimepart *part = mime ? curl_mime_addpart(mime) : NULL;
        if (!part || curl_mime_name(part, "file") || curl_mime_filename(part, filename) ||
            curl_mime_data(part, len ? (const char *)body : "", len)) {
            err = CURLE_OUT_OF_MEMORY;
            goto done;
        }
        SET(MIMEPOST, mime);
    } else if (len) {
        headers = curl_slist_append(NULL, "Content-Type: application/json");
        if (!headers) { err = CURLE_OUT_OF_MEMORY; goto done; }
        struct curl_slist *json = curl_slist_append(headers, "Accept: application/json");
        if (!json) { err = CURLE_OUT_OF_MEMORY; goto done; }
        headers = json;
        SET(POSTFIELDSIZE_LARGE, (curl_off_t)len);
        SET(POSTFIELDS, body);
    }
    if (headers) SET(HTTPHEADER, headers);
    err = curl_easy_perform(easy);
    if (!err) err = curl_easy_getinfo(easy, CURLINFO_RESPONSE_CODE, &status);
done:
    curl_easy_reset(easy);
    curl_slist_free_all(headers);
    curl_mime_free(mime);
    *body_size = c->body.len;
    *header_size = c->headers.len;
    return err ? -(long)err : status;
}

// Return host-order pairs so discovery policy stays in Blood.
size_t dp_interfaces(uint32_t *out, size_t len) {
    struct ifaddrs *head = NULL;
    if (getifaddrs(&head)) return 0;
    size_t n = 0;
    for (struct ifaddrs *a = head; a && n + 2 <= len; a = a->ifa_next) {
        if (!a->ifa_addr || !a->ifa_netmask || a->ifa_addr->sa_family != AF_INET) continue;
        out[n++] = ntohl(((struct sockaddr_in *)a->ifa_addr)->sin_addr.s_addr);
        out[n++] = ntohl(((struct sockaddr_in *)a->ifa_netmask)->sin_addr.s_addr);
    }
    freeifaddrs(head);
    return n;
}
