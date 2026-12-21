# digital-paper-rs

Rust workspace for managing Sony Digital Paper devices.

This repo ships a model-neutral DPT core and command-line tool.

It is inspired by:

- [HappyZ/dpt-tools](https://github.com/HappyZ/dpt-tools)
- [janten/dpt-rp1-py](https://github.com/janten/dpt-rp1-py)

This repository is implemented as a Rust-first project for personal usage.

## Features

- Device connect/pair flows
- File transfer and document management
- Sync, Wi-Fi, configuration, screenshot, and firmware commands

## Project Scope

- Primary target: model-neutral DPT command-line management
- Main reliable path: Wi-Fi
- This is personal software and intentionally pragmatic

## Repository Layout

- `apps/digital-paper-cli` DPT CLI app
- `apps/digital-paper-tui` keyboard-first NSH terminal app
- `crates/digital-paper` model-neutral client library

The core exposes `DigitalPaperClient` and keeps device protocol, authentication, discovery,
document operations, configuration, and synchronization behind that boundary. The CLI owns
argument parsing, local file output, and terminal presentation. Future companion apps can use
the core without depending on CLI behavior.

## Portability

The core uses RustCrypto for RSA and AES-CBC, and rustls for HTTPS. OpenSSL and native TLS are
not required. LAN interface probing is enabled by the default `lan-discovery` feature and can be
disabled for mobile or embedded consumers with `--no-default-features`.

```bash
cargo check -p digital-paper --no-default-features
cargo check -p digital-paper --no-default-features --target aarch64-unknown-linux-ohos
cargo check -p digital-paper --no-default-features --target aarch64-apple-ios
```

HarmonyOS and Apple clients should provide platform-native MDNS discovery and call the core with
the resolved endpoint. HarmonyOS can expose the core through Node-API, while Apple clients can
package Rust static libraries in an XCFramework.

## Quick Start

Requirements:

- Rust toolchain (stable)

Run:

```bash
make check
make build
make run-cli ARGS="discover"
```

Direct cargo examples:

```bash
cargo run -p digital-paper-cli --bin dpt -- list-documents

# NSH terminal client
nsh check apps/digital-paper-tui
nsh run apps/digital-paper-tui --target tui
```

## Configuration

- `DPT_CONFIG_DIR`: credentials and discovery state directory (`deviceid.dat`, `privatekey.dat`, pending pairing, known devices)

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and contribution workflow.

## License

Licensed under Apache-2.0. See [LICENSE](LICENSE).
