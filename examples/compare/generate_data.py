"""
Generate two benchmark runs of the same suite; seeded, so every run is the same.

Baseline (v1.4.0) goes to CSV, candidate (v1.5.0-rc1) to Parquet, to show both
formats. Run: uv run python examples/compare/generate_data.py
"""

import csv
from pathlib import Path
import random

import duckdb
import msgspec

HERE = Path(__file__).parent
ITERATIONS = 30
# benchmark: (suite, wall ms, allocated MB, candidate speed factor, alloc factor)
BENCHMARKS = {
    "json.parse/small": ("parsing", 0.42, 0.8, 0.82, 0.95),
    "json.parse/large": ("parsing", 38.0, 64.0, 0.91, 0.88),
    "csv.read/1M-rows": ("parsing", 410.0, 220.0, 1.00, 1.02),
    "yaml.load/config": ("parsing", 2.9, 3.1, 1.09, 1.00),
    "fs.read/4KiB": ("io", 0.09, 0.01, 0.97, 1.00),
    "fs.write/1MiB": ("io", 3.4, 1.0, 1.01, 1.00),
    "sqlite.insert/10k": ("io", 61.0, 12.0, 0.74, 0.90),
    "sort/1M-ints": ("compute", 88.0, 8.0, 0.99, 1.00),
    "hash.sha256/64MiB": ("compute", 152.0, 0.5, 1.00, 1.00),
    "regex.match/logs": ("compute", 19.5, 2.2, 1.16, 1.04),
    "matrix.mul/512": ("compute", 47.0, 6.0, 0.68, 1.00),
    "http.get/local": ("network", 1.8, 0.4, 0.95, 0.97),
    "grpc.unary/local": ("network", 0.95, 0.3, 1.04, 1.10),
    "tls.handshake": ("network", 6.2, 0.9, 0.98, 1.00),
}


class Result(msgspec.Struct, frozen=True):
    """One iteration of one benchmark; the fields are the file columns, in order."""

    benchmark: str  # the benchmark name, such as `json.parse/small`
    suite: str  # the group of the benchmark, such as `parsing`
    iteration: int  # 1-based; the first iterations run cold
    wall_ms: float  # wall time in milliseconds
    cpu_ms: float  # CPU time in milliseconds
    alloc_mb: float  # allocated memory in MB
    ops_per_sec: float  # operations per second, from the wall time


def run(version: str, rng: random.Random) -> list[Result]:
    """Return the benchmark results of one version."""
    rows: list[Result] = []
    for name, (suite, wall, alloc, speed, alloc_factor) in BENCHMARKS.items():
        candidate = version != "baseline"
        base_wall = wall * (speed if candidate else 1.0)
        base_alloc = alloc * (alloc_factor if candidate else 1.0)
        for iteration in range(1, ITERATIONS + 1):
            # The first iterations run cold: caches and JIT warm up.
            warmup = 1 + 0.6 * max(0, 4 - iteration) / 4
            wall_ms = base_wall * warmup * rng.lognormvariate(0, 0.04)
            rows.append(
                Result(
                    benchmark=name,
                    suite=suite,
                    iteration=iteration,
                    wall_ms=round(wall_ms, 4),
                    cpu_ms=round(wall_ms * rng.uniform(0.85, 0.98), 4),
                    alloc_mb=round(base_alloc * rng.uniform(0.98, 1.02), 3),
                    ops_per_sec=round(1000 / wall_ms, 2),
                )
            )
    return rows


def main() -> None:
    """Write baseline.csv and candidate.parquet next to this script."""
    rng = random.Random(11)
    baseline = run("baseline", rng)
    with (HERE / "baseline.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(Result.__struct_fields__)
        writer.writerows(msgspec.structs.astuple(row) for row in baseline)
    candidate = run("candidate", rng)
    with duckdb.connect() as connection:
        connection.execute(
            "CREATE TABLE candidate (benchmark VARCHAR, suite VARCHAR, iteration INTEGER,"
            " wall_ms DOUBLE, cpu_ms DOUBLE, alloc_mb DOUBLE, ops_per_sec DOUBLE)"
        )
        connection.executemany(
            "INSERT INTO candidate VALUES (?, ?, ?, ?, ?, ?, ?)",
            [msgspec.structs.astuple(row) for row in candidate],
        )
        target = str(HERE / "candidate.parquet")
        connection.execute(f"COPY candidate TO '{target}' (FORMAT parquet)")


if __name__ == "__main__":
    main()
