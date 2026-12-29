"""Compare fresh CLI launches and the authenticated transfer phase of a sync."""
import json
import math
from pathlib import Path
import platform
import statistics
import subprocess
import sys
import tempfile
import time

from reader import DOC, HOST, PDF, entry, fixture

WARMUP = 3
SAMPLES = 30


def source(paths):
    lines = []
    for path in sorted(paths):
        if path.name in ("package.blood", "workspace.blood") or path.name.endswith("_tests.blood"):
            continue
        code = path.read_text()
        if path.suffix == ".rs":
            code = code.partition("#[cfg(test)]")[0]
        lines.extend(code.splitlines(keepends=True))
    return dict(lines=len(lines),
                nonblank_noncomment=sum(1 for x in lines if x.strip() and not x.lstrip().startswith("//")),
                bytes=sum(len(x.encode()) for x in lines))


def sizes(binary):
    info = dict(release_bytes=binary.stat().st_size)
    if sys.platform == "darwin":
        with tempfile.TemporaryDirectory() as work:
            stripped = Path(work) / "stripped"
            subprocess.run(["strip", "-x", "-o", stripped, binary], check=True)
            info["strip_x_bytes"] = stripped.stat().st_size
        libraries = subprocess.check_output(["otool", "-L", binary], text=True).splitlines()[1:]
        info["dynamic_libraries"] = [line.split()[0] for line in libraries]
        info["non_system_dylib_bytes"] = sum(Path(p).stat().st_size for p in info["dynamic_libraries"]
                                              if not p.startswith(("/usr/lib/", "/System/")))
    return info


def stats(values):
    return dict(median_ms=round(statistics.median(values), 3),
                p95_ms=round(sorted(values)[math.ceil(0.95 * len(values)) - 1], 3),
                samples_ms=[round(v, 3) for v in values])


def batch_ms(reader, folder):
    # Use the reader's clock for both boundaries. Each PDF needs one resolve and
    # one GET. The final inventory begins after the last file is on disk.
    paths = [path for path, *_ in reader.https]
    stop = len(paths) - 1
    start = stop - 2 * len(reader.uploads)
    if paths.count("/auth") != 1 or len({r[2] for r in reader.https}) != 1:
        raise ValueError("sync did not reuse one authenticated connection")
    if start < 0 or paths[stop] != "/documents2":
        raise ValueError(f"unexpected sync trace: {paths}")
    for i in range(start, stop, 2):
        if not paths[i].startswith("/resolve/entry/path/") or paths[i + 1] not in reader.uploads:
            raise ValueError(f"unexpected transfer: {paths[i:i+2]}")
    for item in reader.entries[1:]:
        data = (folder / Path(item["entry_path"]).name).read_bytes()
        if data != reader.uploads[f"/documents/{item['entry_id']}/file"]:
            raise ValueError("sync file differs from fixture")
    return (reader.https[stop][1] - reader.https[start][1]) / 1e6


def measure(reader, binaries, name, args, tls):
    samples = {key: [] for key in binaries}
    batches = {key: [] for key in binaries}
    keys = list(binaries)
    for i in range(WARMUP + SAMPLES):
        shift = i % len(keys)
        order = keys[shift:] + keys[:shift]
        if (i // len(keys)) % 2:
            order.reverse()
        for key in order:
            reader.requests.clear()
            reader.https.clear()
            with tempfile.TemporaryDirectory(dir=reader.home) as folder:
                cmd = [binaries[key], *args]
                if "sync" in args:
                    cmd.append(folder)
                if "download" in args:
                    cmd.append(Path(folder) / "out.pdf")
                start = time.perf_counter_ns()
                subprocess.run(cmd, env=reader.env, check=True, stdin=subprocess.DEVNULL,
                               stdout=subprocess.DEVNULL, timeout=30)
                elapsed = (time.perf_counter_ns() - start) / 1e6
                if reader.https:
                    tls[key].update((r[3], r[4]) for r in reader.https)
                if "download" in args and cmd[-1].read_bytes() != reader.pdf:
                    raise ValueError(f"{key} download differs from fixture")
                if "sync" in args:
                    span = batch_ms(reader, Path(folder))
                    if i >= WARMUP:
                        batches[key].append(span)
                if i >= WARMUP:
                    samples[key].append(elapsed)
    yield name, {key: stats(values) for key, values in samples.items()}
    if "sync" in args:
        yield "authenticated_8_files", {key: stats(values) for key, values in batches.items()}


def peak_rss(reader, binary, args):
    # Separate invocations keep /usr/bin/time out of the latency samples.
    samples = []
    for _ in range(5):
        with tempfile.TemporaryDirectory(dir=reader.home) as folder:
            path = Path(folder) / "out.pdf"
            run = subprocess.run(["/usr/bin/time", "-l", binary, *args, path], env=reader.env,
                                 check=True, capture_output=True, text=True, timeout=30)
            if path.read_bytes() != reader.pdf:
                raise ValueError("download differs during memory measurement")
            samples.append(next(int(line.split()[0]) for line in run.stderr.splitlines()
                                if "maximum resident set size" in line))
    return dict(median_bytes=statistics.median(samples), samples_bytes=samples)


def compare(blood, rust, reference, standalone, previous):
    binaries = {"rust": rust, "original": previous / "dpt", "blood": blood, "standalone": standalone}
    tls = {key: set() for key in binaries}
    src = {"rust": source([*(reference / "apps").rglob("*.rs"), *(reference / "crates").rglob("*.rs")]),
           "original": source([*previous.rglob("*.blood"), *previous.rglob("*.c")]),
           "blood": source([*Path("apps/dpt").rglob("*.blood"), *Path("pkg").rglob("*.blood")]),
           "c": source(Path("pkg/native").glob("*.c"))}
    results = dict(host=platform.platform(), rust_commit=reference.name, original_commit=previous.name,
                   warmup=WARMUP, samples=SAMPLES,
                   source=src, binaries={k: sizes(v) for k, v in binaries.items()}, workloads={})
    with fixture() as reader:
        flags = ["--addr", HOST]
        download = [*flags, "download", DOC]
        workloads = [
            ("help", ["--help"]),
            ("one_document", [*flags, "list-documents"]),
            ("1000_documents", [*flags, "list-documents"]),
            ("download", download),
            ("download_8mib", download),
            ("sync_8_files", [*flags, "--yes", "sync"]),
        ]
        for name, args in workloads:
            if name == "1000_documents":
                reader.entries.extend(entry(f"Document/示例 {i:04}.pdf", str(i)) for i in range(999))
            if name == "download_8mib":
                reader.pdf = bytes(range(256)) * 32768
                reader.entries[1]["file_size"] = str(len(reader.pdf))
            if "sync" in args:
                reader.entries = reader.entries[:1]
                for i in range(8):
                    reader.entries.append(entry(f"Document/{i}.pdf", str(i)))
                    reader.uploads[f"/documents/{i}/file"] = PDF[:-1] + bytes([i])
            elif "download" in args:
                reader.entries = reader.entries[:2]
                if sys.platform == "darwin":
                    results.setdefault("peak_rss", {})[name] = {
                        k: peak_rss(reader, b, args) for k, b in binaries.items()}
            else:
                outputs = [subprocess.check_output([b, *args], env=reader.env) for b in binaries.values()]
                if len(set(outputs)) != 1:
                    raise ValueError(f"outputs differ for {name}")
            for label, timings in measure(reader, binaries, name, args, tls):
                results["workloads"][label] = timings
                print(label, {k: (v["median_ms"], v["p95_ms"]) for k, v in timings.items()}, flush=True)
    results["tls"] = {key: sorted(values) for key, values in tls.items()}
    print(json.dumps({k: v for k, v in results.items() if k != "workloads"}, indent=2))
    Path("target/blood/comparison.json").write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    compare(*map(Path, sys.argv[1:]))
