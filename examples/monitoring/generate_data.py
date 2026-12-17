"""
Generate a week of service telemetry with two incidents; seeded, so every run is the same.

metrics.csv: one row per service every 5 minutes with 14 metrics. events.jsonl: deploys, alerts and
incidents. Run: uv run python examples/monitoring/generate_data.py
"""

import csv
from datetime import datetime, timedelta
import math
from pathlib import Path
import random

import msgspec

HERE = Path(__file__).parent
START = datetime(2026, 12, 7)
STEP = timedelta(minutes=5)
DAYS = 7


class Profile(msgspec.Struct, frozen=True):
    """A service at peak traffic."""

    peak: int  # requests per 5 min
    p50: float  # ms
    cpu_peak: float  # %
    memory: float  # MB
    net_out: float  # Mbit/s
    hit_rate: float  # cache hits per lookup
    pool: int  # database pool size; 0: no database


class Sample(msgspec.Struct, frozen=True):
    """The metrics of one service at one moment; the fields are the `metrics.csv` columns, in order."""

    ts: str  # the moment, as `YYYY-MM-DD HH:MM`
    service: str  # the service name
    requests: int  # requests in the 5 minutes
    errors: int  # failed requests in the 5 minutes
    p50_ms: float  # median latency
    p95_ms: float  # 95th percentile latency
    p99_ms: float  # 99th percentile latency
    cpu_pct: float  # CPU use, at most 100
    memory_mb: int  # resident memory
    gc_pause_ms: float  # garbage collection pause
    net_in_mbps: float  # inbound network traffic
    net_out_mbps: float  # outbound network traffic
    cache_hit_rate: float  # cache hits per lookup
    db_connections: int  # open database connections
    db_pool_size: int  # database pool size; 0: no database
    queue_depth: int  # requests that wait


class Event(msgspec.Struct, frozen=True):
    """A deploy, an alert or an incident: one `events.jsonl` line."""

    ts: str  # ISO 8601 moment
    service: str  # the service name
    kind: str  # `deploy`, `alert` or `incident`
    severity: str  # such as `info`, `critical` or `resolved`
    message: str  # what happened, for the reader


SERVICES = {
    "api": Profile(5200, 38.0, 46.0, 1400.0, 180.0, 0.93, 0),
    "auth": Profile(2100, 12.0, 22.0, 520.0, 24.0, 0.98, 20),
    "checkout": Profile(640, 95.0, 31.0, 900.0, 15.0, 0.81, 50),
    "search": Profile(2900, 61.0, 58.0, 2300.0, 120.0, 0.88, 0),
}
# Incident 1: checkout's payment provider slows down and fails; requests queue up
# and hold database connections.
PAYMENT_START = START + timedelta(days=3, hours=14, minutes=5)
PAYMENT_END = PAYMENT_START + timedelta(minutes=85)
# Incident 2: a search deploy leaks memory in its ranking cache until a rollback;
# garbage collection pauses grow and the cache hit rate drops.
SEARCH_DEPLOY = START + timedelta(days=4, hours=10, minutes=30)
SEARCH_ROLLBACK = START + timedelta(days=5, hours=9, minutes=15)
# A marketing e-mail on Saturday morning doubles traffic for two hours.
CAMPAIGN_START = START + timedelta(days=5, hours=9)
CAMPAIGN_END = CAMPAIGN_START + timedelta(hours=2)


def traffic(moment: datetime) -> float:
    """
    Return the share of peak traffic at `moment`.

    The share follows a daily curve. It is lower at weekends and double during the campaign.
    """
    hour = moment.hour + moment.minute / 60
    daily = 0.25 + 0.75 * math.pow(max(0.0, math.sin(math.pi * (hour - 6) / 16)), 1.5)
    campaign = 2.0 if CAMPAIGN_START <= moment < CAMPAIGN_END else 1.0
    return daily * (0.7 if moment.weekday() >= 5 else 1.0) * campaign


def sample(service: str, moment: datetime, rng: random.Random) -> Sample:
    """Return the metrics row of one service at one moment."""
    profile = SERVICES[service]
    memory, hit_rate = profile.memory, profile.hit_rate
    load = traffic(moment)
    requests = max(1, round(profile.peak * load * rng.uniform(0.92, 1.08)))
    error_share = 0.002 * rng.uniform(0.5, 1.5)
    latency = profile.p50 * (1 + 0.35 * load) * rng.uniform(0.95, 1.05)
    cpu = profile.cpu_peak * (0.3 + 0.7 * load) * rng.uniform(0.93, 1.07)
    gc_pause = 4.0 * (0.6 + 0.4 * load) * rng.uniform(0.8, 1.2)
    connections = profile.pool * (0.15 + 0.35 * load) * rng.uniform(0.9, 1.1)
    queue = 2.0 * load * rng.uniform(0.5, 1.5)
    tail = rng.uniform(2.6, 3.1)
    payment = PAYMENT_START <= moment < PAYMENT_END
    leak = service == "search" and SEARCH_DEPLOY <= moment < SEARCH_ROLLBACK
    if service == "checkout" and payment:
        latency *= 6.5
        error_share = 0.09 * rng.uniform(0.8, 1.2)
        connections = profile.pool * rng.uniform(0.96, 1.0)
        queue = 180 * rng.uniform(0.8, 1.2)
        tail *= 1.6
    if service in {"api", "checkout"} and payment:
        cpu *= 1.25
    if leak:
        hours = (moment - SEARCH_DEPLOY).total_seconds() / 3600
        memory += 95 * hours
        latency *= 1 + 0.02 * hours
        gc_pause *= 1 + 0.35 * hours
        hit_rate -= 0.18
    memory *= rng.uniform(0.99, 1.01)
    return Sample(
        ts=moment.strftime("%Y-%m-%d %H:%M"),
        service=service,
        requests=requests,
        errors=round(requests * error_share),
        p50_ms=round(latency, 1),
        p95_ms=round(latency * tail, 1),
        p99_ms=round(latency * tail * rng.uniform(1.8, 2.4), 1),
        cpu_pct=round(min(cpu, 100.0), 1),
        memory_mb=round(memory),
        gc_pause_ms=round(gc_pause, 2),
        net_in_mbps=round(profile.net_out * 0.22 * load * rng.uniform(0.9, 1.1), 1),
        net_out_mbps=round(profile.net_out * load * rng.uniform(0.9, 1.1), 1),
        cache_hit_rate=round(min(0.999, hit_rate * rng.uniform(0.985, 1.01)), 4),
        db_connections=round(connections),
        db_pool_size=profile.pool,
        queue_depth=round(queue),
    )


def events() -> list[Event]:
    """Return the deploys, alerts and incidents of the week."""

    def at(moment: datetime) -> str:
        """Write `moment` as ISO 8601, the text form of the metrics timestamps, so both compare as text in SQLite."""
        return moment.isoformat()

    return [
        Event(
            ts=at(START + timedelta(days=1, hours=11)),
            service="api",
            kind="deploy",
            severity="info",
            message="api 3.18.0 rolled out",
        ),
        Event(
            ts=at(START + timedelta(days=2, hours=16, minutes=40)),
            service="auth",
            kind="deploy",
            severity="info",
            message="auth 2.4.1: token cache TTL 10 min",
        ),
        Event(
            ts=at(PAYMENT_START + timedelta(minutes=5)),
            service="checkout",
            kind="alert",
            severity="critical",
            message="checkout p95 latency above 1 s for 5 min",
        ),
        Event(
            ts=at(PAYMENT_START + timedelta(minutes=10)),
            service="checkout",
            kind="alert",
            severity="critical",
            message="checkout error rate above 5%",
        ),
        Event(
            ts=at(PAYMENT_START + timedelta(minutes=20)),
            service="checkout",
            kind="incident",
            severity="major",
            message="INC-2291: payment provider timeouts; failover started",
        ),
        Event(
            ts=at(PAYMENT_END),
            service="checkout",
            kind="incident",
            severity="resolved",
            message="INC-2291 resolved: provider recovered",
        ),
        Event(
            ts=at(SEARCH_DEPLOY),
            service="search",
            kind="deploy",
            severity="info",
            message="search 5.0.0: new ranking model",
        ),
        Event(
            ts=at(SEARCH_DEPLOY + timedelta(hours=14)),
            service="search",
            kind="alert",
            severity="warning",
            message="search memory above 3.5 GB",
        ),
        Event(
            ts=at(SEARCH_DEPLOY + timedelta(hours=14, minutes=10)),
            service="search",
            kind="incident",
            severity="minor",
            message="INC-2294: search memory leak in ranking cache",
        ),
        Event(
            ts=at(SEARCH_ROLLBACK),
            service="search",
            kind="deploy",
            severity="info",
            message="search rolled back to 4.9.3",
        ),
        Event(
            ts=at(SEARCH_ROLLBACK),
            service="search",
            kind="incident",
            severity="resolved",
            message="INC-2294 resolved: search rolled back",
        ),
        Event(
            ts=at(CAMPAIGN_START),
            service="api",
            kind="alert",
            severity="warning",
            message="api requests 2x the usual rate: campaign",
        ),
        Event(
            ts=at(START + timedelta(days=6, hours=9)),
            service="search",
            kind="deploy",
            severity="info",
            message="search 5.0.1: cache bounded",
        ),
    ]


def main() -> None:
    """Write metrics.csv and events.jsonl next to this script."""
    rng = random.Random(23)
    rows: list[Sample] = []
    moment = START
    while moment < START + timedelta(days=DAYS):
        rows.extend(sample(service, moment, rng) for service in SERVICES)
        moment += STEP
    with (HERE / "metrics.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(Sample.__struct_fields__)
        writer.writerows(msgspec.structs.astuple(row) for row in rows)
    with (HERE / "events.jsonl").open("w", encoding="utf-8") as file:
        for event in events():
            file.write(msgspec.json.encode(event).decode() + "\n")


if __name__ == "__main__":
    main()
