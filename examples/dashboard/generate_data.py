"""
Generate the dashboard example data; seeded, so every run writes the same files.

Run: python examples/dashboard/generate_data.py
"""

import csv
from datetime import date, timedelta
from pathlib import Path
import random

import msgspec

HERE = Path(__file__).parent
REGIONS = {"North": 1.0, "South": 0.8, "East": 1.15, "West": 0.9}
CHANNELS = {"Online": 0.5, "Retail": 0.35, "Partner": 0.15}
CATEGORIES = {
    "Electronics": (180.0, 0.28),
    "Home": (75.0, 0.42),
    "Outdoor": (120.0, 0.38),
    "Apparel": (55.0, 0.55),
}


class Order(msgspec.Struct, frozen=True):
    """One order; the fields are the `orders.csv` columns, in order."""

    order_id: int  # 1-based, in date order
    order_date: str  # ISO 8601 date
    year: int  # the year of the order date
    month: str  # the month of the order date, as `YYYY-MM`
    region: str  # the sales region
    channel: str  # the sales channel
    category: str  # the product category
    customer_id: str  # such as `C0042`
    units: int  # units sold
    revenue: float  # in euros
    cost: float  # in euros


class Target(msgspec.Struct, frozen=True):
    """The revenue target of one region in one month: one `targets.jsonl` line."""

    month: str  # as `YYYY-MM`
    region: str  # the sales region
    target: float  # in euros, rounded to hundreds


def orders(rng: random.Random) -> list[Order]:
    """Return two years of orders, one row each."""
    rows: list[Order] = []
    day = date(2025, 1, 1)
    order_id = 1
    while day <= date(2026, 12, 31):
        # Growth year over year, a summer and a December peak, quieter weekends.
        season = 1 + 0.25 * (day.month in {6, 7, 8}) + 0.6 * (day.month == 12)
        growth = 1.18 if day.year == 2026 else 1.0
        weekend = 0.7 if day.weekday() >= 5 else 1.0
        for _ in range(round(4 * season * growth * weekend + rng.random() * 2)):
            region = rng.choices(list(REGIONS), weights=list(REGIONS.values()))[0]
            channel = rng.choices(list(CHANNELS), weights=list(CHANNELS.values()))[0]
            category = rng.choice(list(CATEGORIES))
            price, margin = CATEGORIES[category]
            units = rng.randint(1, 4)
            revenue = round(units * price * REGIONS[region] * rng.uniform(0.8, 1.2), 2)
            cost = round(revenue * (1 - margin * rng.uniform(0.85, 1.15)), 2)
            rows.append(
                Order(
                    order_id=order_id,
                    order_date=day.isoformat(),
                    year=day.year,
                    month=day.strftime("%Y-%m"),
                    region=region,
                    channel=channel,
                    category=category,
                    customer_id=f"C{rng.randint(1, 900):04d}",
                    units=units,
                    revenue=revenue,
                    cost=cost,
                )
            )
            order_id += 1
        day += timedelta(days=1)
    return rows


def main() -> None:
    """Write orders.csv and targets.jsonl next to this script."""
    rng = random.Random(7)
    rows = orders(rng)
    with (HERE / "orders.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(Order.__struct_fields__)
        writer.writerows(msgspec.structs.astuple(row) for row in rows)
    actual: dict[tuple[str, str], float] = {}
    for row in rows:
        key = (row.month, row.region)
        actual[key] = actual.get(key, 0.0) + row.revenue
    with (HERE / "targets.jsonl").open("w", encoding="utf-8") as file:
        for (month, region), revenue in sorted(actual.items()):
            target = round(revenue * rng.uniform(0.9, 1.12), -2)
            file.write(msgspec.json.encode(Target(month, region, target)).decode())
            file.write("\n")


if __name__ == "__main__":
    main()
