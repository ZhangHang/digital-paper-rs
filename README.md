# Digital Paper in Blood

This experimental branch implements the `dpt` CLI and a reusable Sony Digital Paper client in [Blood](https://github.com/anomalyco/blood/releases/tag/v0.0.26). It retains the 29 commands from the Rust version on `main`, inspired by [janten/dpt-rp1-py](https://github.com/janten/dpt-rp1-py).

The CLI supports discovery over Wi-Fi or USB Ethernet, PIN pairing, PDF transfers and sync, templates, device configuration, screenshots, firmware updates and a macOS PDF service. See [the operating guide](skills/dpt/SKILL.md) and the [Rust comparison](COMPARISON.md).

## Build on Apple Silicon

Install Xcode Command Line Tools and Homebrew OpenSSL with headers and libraries under `/opt/homebrew`. The tested configuration used macOS 27.3, Apple Clang 21, the macOS libcurl SDK and OpenSSL 4.1.1. Blood is pre-alpha. The workspace pins 0.0.26.

```sh
brew install openssl
make bootstrap
make check test
make release
target/blood/release/dpt --help
```

`make bootstrap` downloads the tagged upstream installer and installs the checksum-verified compiler under `target/blood-sdk`. It leaves your default compiler and shell configuration alone. Skip it if Blood 0.0.26 is on PATH. Override the executable with `make BLOOD=/path/to/blood release`. Development builds go to `target/blood/dpt`.

The executable dynamically links libcurl and libcrypto. Keep the compatible OpenSSL library installed. The local Homebrew library targets macOS 27, which triggers a linker warning against Blood’s macOS 15 deployment target. Older macOS releases and other platforms remain unverified.

## First connection

```sh
target/blood/release/dpt --addr digitalpaper.local list-folders
target/blood/release/dpt --addr digitalpaper.local list-documents
target/blood/release/dpt --addr digitalpaper.local document-info 'Document/Books/Example.pdf'
```

Omit `--addr` to discover readers. Use `--serial` to select one discovered reader. `DPT_DEVICE_ADDRS` adds comma-separated candidates. Registration uses HTTP on port 8080. The device API uses HTTPS on 8443. Like the Rust client, this client accepts the reader's self-signed certificate without checking its identity. Use a trusted local network and verify which reader answered before sending credentials or files.

Existing pairings work without conversion. Supply both `--client-id` and `--key` as file paths or use `deviceid.dat` and `privatekey.dat` in the first applicable directory below.

1. `$DPT_CONFIG_DIR`
2. `$XDG_CONFIG_HOME/dpt`
3. `$HOME/.config/dpt`

The client also searches the Sony Digital Paper App support directory. Pair a new reader with `dpt --addr <host> register` and enter the eight-digit PIN when prompted. Keep keys, pending pairing data and configuration exports private.

## Synchronization

`dpt sync <local-folder> [remote-folder]` uses a bidirectional PDF checkpoint at `<local-folder>/.sync`. The remote default is `Document`. Use an existing local directory and specify a dedicated remote directory. Deletions can propagate either way. Keep backups.

Sync requires a complete reader inventory with a matching count. It ignores non-PDF entries and rejects invalid paths, symlinks inside the local folder and unreadable checkpoints before applying a plan. Answering no cancels before folder creation, clock updates or transfers. `--yes` before `sync` skips the prompt. A successful sync replaces the checkpoint after refreshing both inventories. First-time overlaps are reported as conflicts. When both versions changed since a checkpoint, the newer timestamp wins, with local winning ties.

## Source and tests

- `apps/dpt` handles command parsing, output and the macOS print service.
- `pkg/digital_paper` owns the protocol, client state, pairing, document operations, settings and sync. The `paper.Http` service is replaceable in tests. `Client.plan` computes a read-only plan.
- `pkg/native` binds libcurl, OpenSSL and local interface enumeration. Normal builds require neither Rust nor Python.

For the isolated reader fixture and the Rust comparison, see [CONTRIBUTING.md](CONTRIBUTING.md). The simulator verified pairing, authentication, transfers, sync and firmware prechecks. Physical reader acceptance remains open.

Licensed under [Apache-2.0](LICENSE).
