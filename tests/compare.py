"""Measure release CLIs on identical requests, with a fresh process per sample."""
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
        if path.name == "package.blood" or path.name.endswith("_tests.blood"):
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


def measure(reader, binaries, args):
    samples = {key: [] for key in binaries}
    for i in range(WARMUP + SAMPLES):
        order = list(binaries)
        if i % 2:
            order.reverse()
        for key in order:
            cmd = [binaries[key], *args]
            start = time.perf_counter_ns()
            subprocess.run(cmd, env=reader.env, check=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
            elapsed = (time.perf_counter_ns() - start) / 1e6
            if i >= WARMUP:
                samples[key].append(elapsed)
            if "download" in args and Path(args[-1]).read_bytes() != PDF:
                raise ValueError(f"{key} download differs from fixture")
        reader.requests.clear()
    return {key: dict(median_ms=round(statistics.median(values), 3),
                      p95_ms=round(sorted(values)[math.ceil(0.95 * len(values)) - 1], 3),
                      samples_ms=[round(v, 3) for v in values])
            for key, values in samples.items()}


def compare(blood, rust, reference):
    binaries = {"rust": rust, "blood": blood}
    src = {"rust": source([*(reference / "apps").rglob("*.rs"), *(reference / "crates").rglob("*.rs")]),
           "blood": source([*Path("apps/dpt").rglob("*.blood"), *Path("pkg").rglob("*.blood")]),
           "c": source(Path("pkg/native").glob("*.c"))}
    results = dict(host=platform.platform(), rust_commit=reference.name, warmup=WARMUP, samples=SAMPLES,
                   source=src, binaries={k: sizes(v) for k, v in binaries.items()}, workloads={})
    with fixture() as reader:
        flags = ["--addr", HOST]
        workloads = [
            ("help", ["--help"]),
            ("one_document", [*flags, "list-documents"]),
            ("download", [*flags, "download", DOC, str(reader.home / "out.pdf")]),
            ("1000_documents", [*flags, "list-documents"]),
        ]
        for name, args in workloads:
            if name == "1000_documents":
                reader.entries.extend(entry(f"Document/示例 {i:04}.pdf", str(i)) for i in range(999))
            if name != "download":
                outputs = [subprocess.check_output([b, *args], env=reader.env) for b in binaries.values()]
                if outputs[0] != outputs[1]:
                    raise ValueError(f"outputs differ for {name}")
            timings = measure(reader, binaries, args)
            results["workloads"][name] = timings
            print(name, {k: (v["median_ms"], v["p95_ms"]) for k, v in timings.items()}, flush=True)
    print(json.dumps({k: v for k, v in results.items() if k != "workloads"}, indent=2))
    Path("target/blood/comparison.json").write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    compare(*map(Path, sys.argv[1:]))
