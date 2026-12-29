# Blood and Rust release comparison

Measured on 2026-12-29 on an Apple M5 running macOS 27.3 arm64. Rust 1.101.0 built commit `516fbfb` with `cargo build --release --locked`. Blood 0.0.26 built the rewrite with `blood build --release`. Both programs ran as `dpt`.

**Rust finished each workload faster.** The Blood rewrite used 54% fewer production lines including the C adapters. Its executable was 84.5% smaller. Counting the external OpenSSL library narrowed the release size difference to 6.9%.

## End-to-end time

Times are milliseconds per command. Lower is better.

| Workload | Rust median | Blood median | Rust p95 | Blood p95 | Blood / Rust median |
| --- | ---: | ---: | ---: | ---: | ---: |
| `--help` | 2.294 | 3.847 | 2.552 | 4.143 | 1.68× |
| List 1 document | 5.535 | 11.058 | 5.820 | 11.219 | 2.00× |
| List 1,000 documents | 8.285 | 13.345 | 8.673 | 13.781 | 1.61× |
| Download 1,048,588 bytes | 7.831 | 18.696 | 9.302 | 21.308 | 2.39× |

Each workload used three warm-ups and 30 measured launches per binary, alternating execution order. The timer covered process creation through exit. Both CLIs wrote standard output to the null device. The harness verified equal output before timing and verified the downloaded bytes outside each timed interval. The p95 uses the nearest rank.

Device workloads used the same HTTP and HTTPS loopback reader with an explicit address. Timing includes probing, nonce authentication, local I/O and response handling. The download includes writing the file. Blood uses atomic replacement while Rust writes the destination directly. The workloads exclude LAN discovery, physical reader latency and PIN registration. These measurements compare the complete implementations, including their different TLS stacks.

## Disk footprint

| Bytes | Rust | Blood |
| --- | ---: | ---: |
| Release executable | 6,388,992 | 989,360 |
| Copy after macOS `strip -x` | 5,268,584 | 989,400 |
| Direct non-system dynamic libraries | 0 | 4,956,112 |
| Release executable plus those libraries | 6,388,992 | 5,945,472 |

Blood uses the system libcurl and Homebrew libcrypto 4.1.1. Rust links its HTTP and crypto stack into the executable. The library-inclusive figure counts libcrypto once even if already installed. It excludes system libraries, build tools and unrelated Homebrew files. Counting libcrypto and comparing stripped copies puts Blood about 13% above Rust.

## Production source

| Measure | Rust | Blood | C adapters | Blood + C |
| --- | ---: | ---: | ---: | ---: |
| Physical lines | 3,410 | 1,362 | 213 | 1,575 |
| Nonblank lines excluding full-line comments | 3,192 | 1,228 | 193 | 1,421 |
| UTF-8 bytes | 118,754 | 57,735 | 8,247 | 65,982 |

Counts exclude manifests, tests, fixture code, generated artifacts and dependencies. The [harness](tests/compare.py) excludes Rust's trailing test modules and Blood's separate test files. Differences in formatting and work performed by libraries affect these counts.

## Reproduce

Run `make compare` with the [fixture dependencies](CONTRIBUTING.md#reader-fixture) installed. The command verifies command help, representative JSON streams, credentials and checkpoint interoperability before writing the raw timing samples to `target/blood/comparison.json`.
