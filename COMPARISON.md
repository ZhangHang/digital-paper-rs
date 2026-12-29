# Blood and Rust release comparison

The standalone Blood build cut the median 8 MiB download from **61.85 ms to 16.69 ms**. Rust took 14.86 ms. Rust finished every complete command sooner. Once authenticated, standalone Blood transferred eight files in 8.80 ms compared with 9.61 ms for Rust. That phase was faster for standalone Blood in 26 of 30 rounds.

## Builds

Measured on 2026-12-29 on an Apple M5 running macOS 27.3 arm64. Rust 1.101.0 used `cargo build --release --locked`. The three Blood builds used Blood 0.0.26 and `blood build --release`. All four executables ran as `dpt`.

| Build | Source | HTTP and TLS |
| --- | --- | --- |
| Rust | `516fbfb` | reqwest and rustls |
| Original | Blood `0bd2c22` | macOS libcurl with LibreSSL |
| System | Current Blood, `make release` | Same system libcurl, streamed downloads and borrowed JSON arrays |
| Standalone | Current Blood, `make standalone` | Same application code, static curl 8.24.0 and OpenSSL 4.1.1 |

The fixture recorded TLS 1.3 and `TLS_AES_256_GCM_SHA384` for all four builds. The original and system builds also use Homebrew libcrypto for signing and pairing.

## Latency

Cells show median / p95 in milliseconds. Lower is better.

| Workload | Rust | Original | System | Standalone |
| --- | ---: | ---: | ---: | ---: |
| `--help` | 2.490 / 2.961 | 4.164 / 4.658 | 4.004 / 4.591 | 3.313 / 4.488 |
| List 1 document | 5.966 / 6.322 | 11.987 / 12.985 | 12.064 / 12.571 | 10.687 / 11.287 |
| List 1,000 documents | 8.825 / 9.261 | 14.335 / 14.837 | 14.303 / 14.685 | 12.203 / 13.152 |
| Download 1,048,588 bytes | 7.440 / 7.837 | 18.697 / 19.378 | 18.845 / 19.669 | 11.853 / 12.608 |
| Download 8 MiB | 14.860 / 17.283 | 61.852 / 67.181 | 62.107 / 65.878 | 16.688 / 21.236 |
| Sync 8 files, full command | 16.692 / 21.310 | 64.294 / 67.511 | 65.688 / 67.521 | 20.696 / 23.858 |
| Transfer phase of that sync | 9.607 / 13.772 | 50.781 / 53.818 | 52.276 / 53.942 | 8.797 / 11.579 |

Each workload used three warm-ups and 30 measured launches per binary, rotating and reversing the order. The timer covered process creation through exit with stdout sent to the null device. The harness checked identical help and listing output before timing. It used fresh destination directories and compared every downloaded file with the expected bytes outside the timed interval. The p95 uses the nearest rank.

Device workloads used the same HTTP and HTTPS loopback reader with an explicit address. Full commands include probing, nonce authentication, local I/O and response handling. The sync started with an empty local folder and eight distinct 1,048,588-byte PDFs on the reader. The harness verified one authentication and one HTTPS connection during each sync. The last row uses reader timestamps from the first of eight path resolutions through arrival of the inventory refresh following the last download. It includes all eight resolutions, transfers and file writes. It excludes startup, authentication, initial inventory and checkpoint processing.

The system build reduced memory use with little change in wall time. Switching to the standalone transport accounted for most of the transfer speedup. This compares complete implementations with different libraries, linkage and I/O strategies. Blood replaces files atomically and Rust writes the destination directly. LAN discovery, physical reader latency and PIN registration are outside these measurements.

## Memory

Median maximum resident set size in MiB from five separate launches per cell using macOS `/usr/bin/time -l`.

| Workload | Rust | Original | System | Standalone |
| --- | ---: | ---: | ---: | ---: |
| Download 1,048,588 bytes | 8.61 | 12.39 | 10.28 | 10.83 |
| Download 8 MiB | 29.67 | 28.34 | 10.30 | 10.81 |

The new builds write each chunk to a private staging file and publish it only after a successful transfer. Neither needs a full PDF buffer in curl's adapter or in Blood.

## Disk footprint

| Bytes | Rust | Original | System | Standalone |
| --- | ---: | ---: | ---: | ---: |
| Release executable | 6,388,992 | 989,360 | 989,360 | 5,758,016 |
| Copy after macOS `strip -x` | 5,268,584 | 989,400 | 989,400 | 5,758,056 |
| Direct non-system dynamic libraries | 0 | 4,956,112 | 4,956,112 | 0 |
| Release executable plus those libraries | 6,388,992 | 5,945,472 | 5,945,472 | 5,758,016 |

The standalone executable is 9.9% smaller than the Rust release. The stripped Rust copy is smaller than stripped standalone Blood. The library-inclusive figure counts libcrypto once even if already installed. It excludes system libraries, build tools, license files and unrelated Homebrew files.

## Production source

| Measure | Rust | Original Blood + C | Current Blood | Current C | Current Blood + C |
| --- | ---: | ---: | ---: | ---: | ---: |
| Physical lines | 3,410 | 1,575 | 1,385 | 233 | 1,618 |
| Nonblank lines excluding full-line comments | 3,192 | 1,421 | 1,249 | 211 | 1,460 |
| UTF-8 bytes | 118,754 | 65,982 | 59,032 | 8,922 | 67,954 |

Both current builds use 52.6% fewer physical production lines than Rust. Counts exclude manifests, build scripts, tests, fixture code, generated artifacts and dependencies. The [harness](tests/compare.py) excludes Rust's trailing test modules and Blood's separate test files. Formatting and the work performed by libraries affect these counts.

## Reproduce

Run `make compare` with the [fixture dependencies](CONTRIBUTING.md#reader-fixture) installed and both reference commits available. The command checks both current builds against Rust, including command help, representative JSON streams, credentials and checkpoint interoperability. It writes raw samples to `target/blood/comparison.json`.
