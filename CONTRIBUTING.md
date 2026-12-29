# Contributing

Use a feature branch, keep changes focused and test behavior at the client and CLI boundaries. Keep the client model-neutral and the Sony protocol in Blood. Restrict C code to native library adapters.

## Local checks

Follow [the build instructions](README.md#build-on-apple-silicon), then run the following commands.

```sh
make check test build release
make run-cli ARGS="--help"
```

Tests use Blood's native engine for the FFI adapters. The production code needs no Rust toolchain. The Blood toolchain cache lives outside the checkout. If the default cache is unavailable, set `BLOOD_CACHE_DIR` to a writable directory outside the repository.

## Reader fixture

Use Python 3 with `cryptography`. The tested version was 51.0.1. Its legacy finite-field DH interface, required to simulate the Sony protocol, issues a deprecation warning.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install 'cryptography==51.0.1'
make integration PYTHON=.venv/bin/python
```

The fixture binds only to `127.0.0.1` on ports 8080 and 8443. It creates temporary credentials, a self-signed test certificate and a private home directory. On macOS, it compiles the print service there without starting it. The integration tests use the release executable.

## Compare with Rust

Install Rust stable with Cargo and fetch enough Git history to include commit `516fbfb`. Run `make compare PYTHON=.venv/bin/python`. The target exports that commit under `target/reference`, builds with its original lockfile, checks interoperability, then runs [the benchmark](COMPARISON.md). Raw samples go to `target/blood/comparison.json`. No checkout switch or live reader is needed.

## Hardware

Start with a read-only folder and document inventory on the intended reader. Confirm the device identity before transfers. Use a dedicated test directory and verify downloaded bytes. Keep destructive operations, network reconfiguration and firmware tests confined to the simulator unless explicitly requested.

Include the behavioral changes, tests and any unverified hardware paths in the pull request.
