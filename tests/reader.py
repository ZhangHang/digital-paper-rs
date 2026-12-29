"""Local HTTP + self-signed HTTPS Digital Paper fixture. Never contacts a reader."""
import base64
import datetime as dt
import json
import os
from pathlib import Path
import ssl
import subprocess
import tempfile
import threading
import time
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote_plus

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization as ser
from cryptography.hazmat.primitives.asymmetric import padding, rsa

HOST = "127.0.0.1"
DOC = "Document/会议 + Notes.pdf"
PDF = b"%PDF-1.7\n\x00\xff\n" + bytes(range(256)) * 4096
STAMP = "2026-01-01T00:00:00Z"


def entry(path, ident="doc", kind="document"):
    return dict(entry_id=ident, entry_path=path, entry_type=kind,
                modified_date=STAMP, file_size=str(len(PDF)))


class Reader:
    def __init__(self, home):
        self.home = home
        self.env = dict(os.environ, DPT_CONFIG_DIR=str(home), HOME=str(home))
        self.requests = []
        self.https = []
        self.pdf = PDF
        self.entries = [entry("Document", "root", "folder"), entry(DOC)]
        self.expire = 0
        self.count = None
        self.uploads = {}
        self.fail = {}
        self.expire_download = 0
        self.truncate_download = False
        self.pin = None
        self.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.client = self.key.public_key()
        self.client_id = "local-fixture"
        (home / "deviceid.dat").write_text(self.client_id)
        private = self.key.private_bytes(ser.Encoding.PEM, ser.PrivateFormat.TraditionalOpenSSL,
                                         ser.NoEncryption())
        (home / "privatekey.dat").write_bytes(private)
        name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "localhost")])
        now = dt.datetime.now(dt.timezone.utc)
        cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
                .public_key(self.client).serial_number(1).not_valid_before(now - dt.timedelta(days=1))
                .not_valid_after(now + dt.timedelta(days=1)).sign(self.key, hashes.SHA256()))
        (home / "cert.pem").write_bytes(cert.public_bytes(ser.Encoding.PEM))
        self.ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.ctx.load_cert_chain(home / "cert.pem", home / "privatekey.dat")

    def run(self, binary, *args, stdin="", code=0, **env):
        result = subprocess.run([binary, "--addr", HOST, *args], env=self.env | env,
                                input=stdin, text=True, capture_output=True, timeout=20)
        if result.returncode != code:
            raise AssertionError((args, result.returncode, result.stderr, result.stdout[:300]))
        return result

    def route(self, request):
        method, path = request.command, request.path.partition("?")[0]
        if isinstance(request.connection, ssl.SSLSocket):
            self.https.append((path, time.perf_counter_ns(), request.client_address,
                               request.connection.version(), request.connection.cipher()[0]))
        data = request.rfile.read(int(request.headers.get("Content-Length", "0")))
        body = json.loads(data) if data and request.headers.get_content_type() == "application/json" else {}
        self.requests.append((method, path, body))
        if path in self.fail:
            return self.fail[path], {}
        if path == "/register/information":
            return 200, dict(model_name="DPT-RP1", serial_number="TEST")
        if path.startswith("/register") and self.pin:
            return self.pin(self, path, body)
        if path == "/auth/nonce/" + self.client_id:
            return 200, dict(nonce="fixture-challenge")
        if path == "/auth":
            assert body["client_id"] == self.client_id
            self.client.verify(base64.b64decode(body["nonce_signed"]), b"fixture-challenge",
                               padding.PKCS1v15(), hashes.SHA256())
            return 200, {}
        if "Credentials=test-cookie" not in request.headers.get("Cookie", ""):
            return 403, {}
        if self.expire:
            self.expire -= 1
            return 401, {}
        if path == "/documents2" and method == "GET":
            if self.count == "omit":
                return 200, dict(entry_list=self.entries)
            return 200, dict(count=len(self.entries) if self.count is None else self.count,
                             entry_list=self.entries)
        if path.startswith("/resolve/entry/path/"):
            path = unquote_plus(path[20:])
            for item in self.entries:
                if path == item["entry_path"]:
                    return 200, item
            return 404, {}
        if path == "/folders/root/entries2":
            return 200, dict(entry_list=self.entries[1:])
        if path == "/documents/doc/file" and method == "GET":
            if self.expire_download:
                self.expire_download -= 1
                return 401, b"expired session"
            return 200, self.pdf
        if path in ("/documents2", "/folders2") and method == "POST":
            name = body.get("file_name", body.get("folder_name"))
            ident = str(len(self.entries))
            root = next(x["entry_path"] for x in self.entries if x["entry_id"] == body["parent_folder_id"])
            self.entries.append(entry(root + "/" + name, ident, "folder" if path == "/folders2" else "document"))
            return 200, {"document_id": ident, "folder_id": ident}
        if path.endswith("/file") and method == "PUT":
            from email.parser import BytesParser
            header = request.headers["Content-Type"]
            form = BytesParser().parsebytes(f"Content-Type: {header}\r\n\r\n".encode() + data)
            part, = form.get_payload()
            assert part.get_param("name", header="content-disposition") == "file"
            self.uploads[path] = part.get_payload(decode=True)
            return 200, {}
        if path.endswith("/file") and method == "GET" and path in self.uploads:
            return 200, self.uploads[path]
        if path.startswith(("/documents/", "/folders/")):
            if method == "DELETE":
                self.entries = [it for it in self.entries if it["entry_id"] != path.split("/")[-1]]
            return 200, b"" if method == "PUT" else {}
        if path == "/viewer/configs/note_templates":
            if method == "GET":
                return 200, dict(template_list=[dict(template_name="Paper", note_template_id="t")])
            return 200, dict(note_template_id="t")
        if path == "/system/controls/screen_shot2":
            return 200, b"\xff\xd8\x00\xff\xd9"
        if path == "/system/controls/update_firmware/precheck":
            return 200, dict(battery=self.battery, image_file="ok")
        if path == "/system/configs/":
            return 200, dict(owner=dict(value="Fixture"))
        if path == "/system/configs/wifi" and method == "GET":
            return 200, dict(value="on")
        if path.endswith(("/wifi_accesspoints", "/wifi_accesspoints/scan")):
            return 200, dict(aplist=[dict(ssid="VGVzdA==", security="psk", connected="on")])
        if path.startswith(("/system/", "/viewer/")):
            return 200, b""
        return 404, {}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def handle_request(self):
        status, obj = self.server.reader.route(self)
        data = obj if isinstance(obj, bytes) else json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        if self.path == "/auth":
            self.send_header("Set-Cookie", "Other=a")
            self.send_header("Set-Cookie", "Credentials=test-cookie; Path=/; HttpOnly")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.server.reader.truncate_download and self.path == "/documents/doc/file":
            self.close_connection = True
            data = data[:len(data) // 2]
        self.wfile.write(data)

    do_GET = do_POST = do_PUT = do_DELETE = handle_request


@contextmanager
def fixture():
    with tempfile.TemporaryDirectory(prefix="dpt-test-") as root:
        reader = Reader(Path(root))
        with ThreadingHTTPServer((HOST, 8080), Handler) as http, \
                ThreadingHTTPServer((HOST, 8443), Handler) as https:
            https.socket = reader.ctx.wrap_socket(https.socket, server_side=True)
            for server in (http, https):
                server.reader = reader
                threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                yield reader
            finally:
                http.shutdown()
                https.shutdown()
