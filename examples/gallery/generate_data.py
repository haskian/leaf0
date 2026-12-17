"""
Generate a year of orders for a small coffee roaster's web shop; seeded, so every run is the same.

orders.csv: one row per order, with its region, channel, total and delivery time.
products.csv: the catalogue with prices, ratings and units sold. traffic.csv:
sessions by traffic source, shop channel and outcome. funnel.csv: visitors at each
step to an order. Run: uv run python examples/gallery/generate_data.py
"""

import csv
from datetime import datetime, timedelta
import math
from pathlib import Path
import random
lazy from collections.abc import Sequence

import msgspec

HERE = Path(__file__).parent
START = datetime(2026, 1, 1)
DAYS = 349
# Orders on an average weekday; weekends sell less, December more.
BASE_ORDERS = 38
# Regions: share of orders and median delivery time in hours.
REGIONS = {
    "North": (0.22, 30.0),
    "South": (0.31, 24.0),
    "East": (0.27, 27.0),
    "West": (0.20, 36.0),
}
CHANNELS = {"Web shop": 0.62, "Mobile app": 0.29, "Marketplace": 0.09}
# The spring sale doubles orders for ten days.
SALE_START = datetime(2026, 4, 13)
SALE_END = SALE_START + timedelta(days=10)
# Order hours, weighted: a morning peak and an evening peak.
HOUR_WEIGHTS = [
    1,
    1,
    1,
    1,
    1,
    2,
    4,
    9,
    14,
    12,
    10,
    9,
    10,
    9,
    8,
    8,
    9,
    11,
    13,
    14,
    12,
    8,
    4,
    2,
]


class Product(msgspec.Struct, frozen=True):
    """One coffee in the catalogue; the fields are the `products.csv` columns, in order."""

    product: str  # the product name
    category: str  # such as `Espresso` or `Filter`
    price: float  # in euros
    rating: float  # average customer rating, 1 to 5
    units_sold: int  # units sold in the year


class Order(msgspec.Struct, frozen=True):
    """One order; the fields are the `orders.csv` columns, in order."""

    order_id: str  # such as `EO-00042`, in time order; empty until the orders are sorted
    ts: str  # the moment, as `YYYY-MM-DD HH:MM`
    region: str  # the delivery region
    channel: str  # the shop channel
    items: int  # items in the order
    total: float  # in euros
    delivery_hours: float  # time from order to delivery


class Traffic(msgspec.Struct, frozen=True):
    """Sessions of one traffic source, shop channel and outcome: one `traffic.csv` row."""

    source: str  # such as `Search`
    channel: str  # the shop channel
    outcome: str  # `Order` or `No order`
    sessions: int  # count of sessions


class FunnelStep(msgspec.Struct, frozen=True):
    """Visitors at one step to an order: one `funnel.csv` row."""

    step: int  # 1-based position in the funnel
    stage: str  # such as `Added to cart`
    visitors: int  # visitors who reach the step


PRODUCTS = [
    Product("Morning Ember", "Espresso", 14.5, 4.6, 1840),
    Product("Oak Smoke", "Espresso", 16.0, 4.4, 1210),
    Product("Night Shift", "Espresso", 17.5, 4.7, 960),
    Product("Velvet Crema", "Espresso", 19.0, 4.8, 640),
    Product("Ristretto Rosso", "Espresso", 21.5, 4.3, 310),
    Product("Highland Bloom", "Filter", 13.0, 4.2, 1520),
    Product("Kenya Peaberry", "Filter", 18.5, 4.7, 870),
    Product("Ethiopia Guji", "Filter", 17.0, 4.6, 1030),
    Product("Colombia Huila", "Filter", 15.0, 4.1, 1390),
    Product("Panama Geisha", "Filter", 34.0, 4.9, 180),
    Product("House Decaf", "Decaf", 13.5, 3.9, 720),
    Product("Swiss Water Decaf", "Decaf", 15.5, 4.2, 430),
    Product("Cold Brew Blend", "Cold brew", 14.0, 4.0, 980),
    Product("Nitro Base", "Cold brew", 16.5, 4.3, 520),
    Product("Sampler Box", "Gifts", 29.0, 4.5, 610),
    Product("Roaster's Choice", "Gifts", 39.0, 4.6, 240),
]
# Sessions by traffic source, then the share that reaches each shop channel.
SOURCES = {
    "Search": 41000,
    "Social": 18500,
    "Newsletter": 9600,
    "Direct": 14200,
}
SOURCE_CHANNELS = {
    "Search": {"Web shop": 0.8, "Mobile app": 0.2},
    "Social": {"Web shop": 0.45, "Mobile app": 0.55},
    "Newsletter": {"Web shop": 0.7, "Mobile app": 0.3},
    "Direct": {"Web shop": 0.5, "Mobile app": 0.5},
}
# The share of a channel's sessions that ends in an order.
CONVERSION = {"Web shop": 0.031, "Mobile app": 0.044}
FUNNEL = [
    ("Visits", 1.0),
    ("Product views", 0.46),
    ("Added to cart", 0.13),
    ("Checkout started", 0.071),
    ("Order placed", 0.036),
]


def daily_orders(day: datetime, rng: random.Random) -> int:
    """
    Return the number of orders on `day`.

    The count follows a weekly rhythm, a slow rise, the sale and December.
    """
    weekend = 0.72 if day.weekday() >= 5 else 1.0
    growth = 1 + 0.25 * (day - START).days / DAYS
    sale = 2.0 if SALE_START <= day < SALE_END else 1.0
    december = 1.0 + 0.5 * max(0.0, (day.timetuple().tm_yday - 320) / 30)
    season = 1 + 0.08 * math.sin(2 * math.pi * (day.timetuple().tm_yday - 30) / 365)
    mean = BASE_ORDERS * weekend * growth * sale * december * season
    return max(0, round(rng.gauss(mean, mean * 0.12)))


def order(day: datetime, rng: random.Random) -> Order:
    """Return one order on `day`, without its number."""
    region = rng.choices(list(REGIONS), weights=[share for share, _ in REGIONS.values()])[0]
    channel = rng.choices(list(CHANNELS), weights=list(CHANNELS.values()))[0]
    hour = rng.choices(range(24), weights=HOUR_WEIGHTS)[0]
    moment = day + timedelta(hours=hour, minutes=rng.randrange(60))
    items = rng.choices([1, 2, 3, 4, 5], weights=[38, 31, 17, 9, 5])[0]
    total = sum(rng.choice(PRODUCTS).price for _ in range(items))
    # Delivery times skew right: most arrive near the median, some take days.
    median = REGIONS[region][1]
    hours = median * math.exp(rng.gauss(0, 0.32))
    return Order(
        order_id="",
        ts=moment.strftime("%Y-%m-%d %H:%M"),
        region=region,
        channel=channel,
        items=items,
        total=round(total, 2),
        delivery_hours=round(hours, 1),
    )


def write_csv(name: str, rows: Sequence[msgspec.Struct]) -> None:
    """Write `rows`, one column for each field, to the CSV file `name` next to this script."""
    with (HERE / name).open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(type(rows[0]).__struct_fields__)
        writer.writerows(msgspec.structs.astuple(row) for row in rows)


def traffic_rows(rng: random.Random) -> list[Traffic]:
    """Return sessions by traffic source, shop channel and outcome."""
    rows: list[Traffic] = []
    for source, sessions in SOURCES.items():
        for channel, share in SOURCE_CHANNELS[source].items():
            reached = round(sessions * share * rng.uniform(0.95, 1.05))
            ordered = round(reached * CONVERSION[channel] * rng.uniform(0.9, 1.1))
            for outcome, count in (("Order", ordered), ("No order", reached - ordered)):
                rows.append(Traffic(source, channel, outcome, count))
    return rows


def main() -> None:
    """Write the four CSV files next to this script."""
    rng = random.Random(41)
    orders: list[Order] = []
    for offset in range(DAYS):
        day = START + timedelta(days=offset)
        orders.extend(order(day, rng) for _ in range(daily_orders(day, rng)))
    orders.sort(key=lambda row: row.ts)
    numbered = [msgspec.structs.replace(row, order_id=f"EO-{number:05d}") for number, row in enumerate(orders, start=1)]
    write_csv("orders.csv", numbered)
    write_csv("products.csv", PRODUCTS)
    write_csv("traffic.csv", traffic_rows(rng))
    visits = sum(SOURCES.values())
    write_csv(
        "funnel.csv",
        [
            FunnelStep(step, stage, round(visits * share * rng.uniform(0.97, 1.03)))
            for step, (stage, share) in enumerate(FUNNEL, start=1)
        ],
    )


if __name__ == "__main__":
    main()
