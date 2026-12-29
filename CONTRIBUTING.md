# Contributing

Use a feature branch, keep changes focused and test behavior at the client and CLI boundaries. Keep the client model-neutral and the Sony protocol in Blood. Restrict C code to native library adapters.

## Local checks

Follow [the build instructions](README.md#build-on-apple-silicon), then run the following commands.

```sh
make check test build release
make standalone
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

Install Rust stable with Cargo and fetch enough Git history to include Rust commit `516fbfb` and the initial Blood port at `0bd2c22`. Run `make compare PYTHON=.venv/bin/python`. The target exports both commits under `target/reference`, builds Rust with its original lockfile, checks both current Blood builds against Rust, then runs [the benchmark](COMPARISON.md). Raw samples, TLS negotiation results and macOS memory measurements go to `target/blood/comparison.json`. No checkout switch or live reader is needed.

The standalone target stages the current source with [a separate native package manifest](tools/standalone/package.blood) to keep static archives out of regular builds. Keep its C sources and exported symbols in sync with `pkg/native/package.blood`. On a curl update, verify the archive digest against an independent source such as the [Homebrew formula](https://formulae.brew.sh/api/formula/curl.json) before updating the pin in the Makefile.

## Hardware

Start with a read-only folder and document inventory on the intended reader. Confirm the device identity before transfers. Use a dedicated test directory and verify downloaded bytes. Keep destructive operations, network reconfiguration and firmware tests confined to the simulator unless explicitly requested.

Include the behavioral changes, tests and any unverified hardware paths in the pull request.
