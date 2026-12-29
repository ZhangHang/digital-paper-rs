"""Subprocess tests against an isolated reader. Run via make integration."""
import json
from pathlib import Path
import sys

from pairing import Pairing
from reader import DOC, PDF, STAMP, entry, fixture

BIN = str(Path(sys.argv[1]).resolve())
REFERENCE = str(Path(sys.argv[2]).resolve()) if len(sys.argv) > 2 else None


def check(f):
    def run(*args, **kwargs):
        return f.run(BIN, *map(str, args), **kwargs).stdout

    root = f.home
    if REFERENCE:
        for command in ("list-documents", "list-folders", "document-info", "wifi-list", "wifi-scan"):
            assert run(command) == f.run(REFERENCE, command).stdout, command
        help_text = run("--help")
        assert help_text == f.run(REFERENCE, "--help").stdout.replace(Path(REFERENCE).name, "dpt")
        commands = help_text.split("Commands:")[1].split("Options:")[0].split()
        assert len(commands) == 29
        for command in commands:
            usage = f.run(REFERENCE, command, "--help").stdout.replace(Path(REFERENCE).name, "dpt")
            assert run(command, "--help") == usage, command
    assert run("help", "sync") == "Usage: dpt sync\n"
    if sys.platform == "darwin":
        # HOME is the fixture's temporary directory. Compile without invoking the service.
        run("install-print-service")
        assert (root / "Library/PDF Services/Send to Digital Paper.app/Contents/Info.plist").is_file()
    run("download", DOC, code=2)
    run("display-document", DOC, "oops", code=2)
    run("--key", "missing", "wifi", code=1)
    run("sync", "--yes", code=2)
    f.expire = 1
    assert json.loads(run("list-documents"))["path"] == DOC
    assert [r[1] for r in f.requests[-6:]] == ["/auth/nonce/local-fixture", "/auth", "/documents2"] * 2
    f.expire = 2
    run("list-folders", code=1)
    assert json.loads(run("--client-id", root / "deviceid.dat", "--key", root / "privatekey.dat",
                          "list-folders"))["path"] == "Document"
    assert json.loads(run("document-info", DOC))["entry_id"] == "doc"
    assert json.loads((root / "known_devices.json").read_text())["addrs"] == ["127.0.0.1"]
    f.count = 9
    assert json.loads(run("list-documents"))["name"] == DOC.split("/")[1]
    f.count = None
    local = root / "file.pdf"
    local.write_bytes(b"keep on failure")
    f.fail["/documents/doc/file"] = 500
    run("download", DOC, local, code=1)
    assert local.read_bytes() == b"keep on failure"
    f.fail.clear()
    f.truncate_download = True
    run("download", DOC, local, code=1)
    f.truncate_download = False
    assert local.read_bytes() == b"keep on failure"
    f.expire_download = 2
    run("download", DOC, local, code=1)
    assert local.read_bytes() == b"keep on failure" and f.expire_download == 0
    assert not list(root.glob(".*.blood-tmp-*"))
    f.expire_download = 1
    run("download", DOC, local)
    assert local.read_bytes() == PDF
    assert local.stat().st_mode & 0o077 == 0
    assert not list(root.glob(".*.blood-tmp-*"))
    run("download", DOC, root)
    assert (root / Path(DOC).name).read_bytes() == PDF
    run("upload", local, DOC)
    assert f.uploads["/documents/doc/file"] == PDF
    f.fail["/documents/doc/file"] = 401
    before = len(f.requests)
    run("upload", local, DOC, code=1)
    assert sum(method == "PUT" and path.endswith("/file") for method, path, _ in f.requests[before:]) == 1
    f.fail.clear()
    run("new-folder", "Books")
    run("upload", local, "Books")
    assert f.uploads["/documents/3/file"] == PDF
    run("move-document", DOC, "Books/new.pdf")
    assert f.requests[-1] == ("PUT", "/documents/doc", {"file_name": "new.pdf", "parent_folder_id": "2"})
    run("copy-document", DOC, "Books")
    assert f.requests[-1] == ("POST", "/documents/doc/copy", {"parent_folder_id": "2"})
    run("delete", "Books/file.pdf")
    assert f.requests[-1][:2] == ("DELETE", "/documents/3")
    run("delete-folder", "Books")
    assert f.requests[-1][:2] == ("DELETE", "/folders/2")
    assert json.loads(run("list-templates"))["template_list"][0]["template_name"] == "Paper"
    run("upload-template", local, "Paper")
    assert f.uploads["/viewer/configs/note_templates/t/file"] == PDF
    run("delete-template", "Paper")
    assert f.requests[-1][:2] == ("DELETE", "/viewer/configs/note_templates/t")
    run("display-document", DOC, "7")
    assert f.requests[-1][-1] == {"page": 7, "document_id": "doc"}
    run("screenshot", root / "screen.jpg")
    assert (root / "screen.jpg").read_bytes() == b"\xff\xd8\x00\xff\xd9"
    assert json.loads(run("wifi"))["value"] == "on"
    assert json.loads(run("wifi-list"))["connected"]
    assert not json.loads(run("wifi-scan"))["connected"]
    cfg = root / "config.json"
    cfg.write_text(json.dumps(dict(ssid="Test", passwd="test", security="psk", dhcp="true",
                                   staticAddress="", gateway="", networkMask="", dns1="", dns2="", proxy="false")))
    run("wifi-add", cfg)
    assert f.requests[-1][-1]["ssid"] == "VGVzdA=="
    run("wifi-del", cfg)
    assert f.requests[-1][:2] == ("DELETE", "/system/configs/wifi_accesspoints/Test/psk")
    for verb, value in [("wifi-enable", "on"), ("wifi-disable", "off")]:
        run(verb)
        assert f.requests[-1][-1] == dict(value=value)
    run("get-configuration", cfg)
    run("set-configuration", cfg)
    assert f.requests[-1] == ("PUT", "/system/configs/owner", {"value": "Fixture"})
    f.battery = "low"
    run("update-firmware", local, code=1)
    assert f.requests[-1][1].endswith("/precheck")
    f.battery = "ok"
    run("update-firmware", local)
    assert f.requests[-1] == ("PUT", "/system/controls/update_firmware", {})
    print("PASS auth, listing, CLI, file operations, templates, settings, firmware precheck")

    folder = root / "sync"
    folder.mkdir()
    checkpoint = folder / ".sync"
    start = len(f.requests)
    assert '"cancelled": true' in run("sync", folder, stdin="n\n")
    assert not checkpoint.exists()
    for f.count in (5, "omit"):
        run("--yes", "sync", folder, code=1)
    assert all(method == "GET" or path == "/auth" for method, path, _ in f.requests[start:])
    f.count = None
    f.entries.append(entry("Document/.sync", "non-pdf"))
    summary = json.loads(run("--yes", "sync", folder))
    f.entries.pop()
    assert summary["download"] == [DOC]
    downloaded = folder / DOC.split("/")[-1]
    assert downloaded.read_bytes() == PDF
    saved = checkpoint.read_bytes()
    assert json.loads(saved)["files"][DOC]["remote_modified_at"] == STAMP
    if REFERENCE:
        # Each client must be able to continue where the other stopped.
        rust_summary = json.loads(f.run(REFERENCE, "--yes", "sync", str(folder)).stdout)
        assert not any(rust_summary.values())
        assert not any(json.loads(run("--yes", "sync", folder)).values())
    assert not json.loads(run("sync", folder))["conflicts"]
    downloaded.unlink()
    saved = checkpoint.read_bytes()
    f.fail["/documents/doc"] = 500
    run("--yes", "sync", folder, code=1)
    assert checkpoint.read_bytes() == saved
    f.fail.clear()
    assert json.loads(run("--yes", "sync", folder))["deleteRemote"] == [DOC]
    local_doc = folder / "local.pdf"
    local_doc.write_bytes(PDF)
    assert json.loads(run("--yes", "sync", folder))["upload"] == ["Document/local.pdf"]
    f.entries.pop()
    assert json.loads(run("--yes", "sync", folder))["deleteLocal"] == ["Document/local.pdf"]
    assert not local_doc.exists()
    f.entries.append(entry("Document/../escaped.pdf"))
    run("--yes", "sync", folder, code=1)
    assert not (root / "escaped.pdf").exists()
    print("PASS sync, cancellation, incomplete inventory, interrupted write, checkpoint, root containment")


if __name__ == "__main__":
    with fixture() as reader:
        check(reader)

        reader.pin = Pairing("01234567")
        original = (reader.home / "privatekey.dat").read_bytes()
        reader.run(BIN, "register", stdin="bad\n", code=1)
        assert (reader.home / "privatekey.dat").read_bytes() == original
        pending = reader.home / "pending_pairing.json"
        assert pending.stat().st_mode & 0o077 == 0
        assert len(json.loads(pending.read_text())["auth_key"]) == 32
        reader.run(BIN, "register", stdin="01234567\n")
        assert not (reader.home / "pending_pairing.json").exists()
        assert (reader.home / "privatekey.dat").read_bytes().startswith(b"-----BEGIN RSA PRIVATE KEY-----")
        assert (reader.home / "privatekey.dat").stat().st_mode & 0o077 == 0
        assert (reader.home / "deviceid.dat").read_text() == reader.client_id
        assert json.loads(reader.run(BIN, "wifi").stdout)["value"] == "on"
        if REFERENCE:
            assert json.loads(reader.run(REFERENCE, "wifi").stdout)["value"] == "on"
        print("PASS PIN pairing, PKCS#1 persistence and reauthentication")
