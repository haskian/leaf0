---
title: Component Gallery
theme: leaf0-nori
toc: true
data:
  orders: ./orders.csv
  products: ./products.csv
  traffic: ./traffic.csv
  funnel: ./funnel.csv
---

# Component gallery

A year of orders at Ember & Oak, a small coffee roaster with a web shop. Every
leaf0 component appears here at least once, on the same data.

```sql yearly
SELECT COUNT(*) AS orders, SUM(total) AS revenue, AVG(delivery_hours) AS hours
FROM orders
```

```sql weekly
SELECT strftime('%Y-%W', ts) AS week, COUNT(*) AS orders, AVG(delivery_hours) AS hours
FROM orders
WHERE ts < '2026-12-14'
GROUP BY week
ORDER BY week
```

```sql week_change
WITH weekly AS (
  SELECT strftime('%Y-%W', ts) AS week, COUNT(*) AS orders, AVG(delivery_hours) AS hours
  FROM orders
  WHERE ts < '2026-12-14'
  GROUP BY week
),
last_two AS (SELECT * FROM weekly ORDER BY week DESC LIMIT 2),
this AS (SELECT * FROM last_two ORDER BY week DESC LIMIT 1),
before AS (SELECT * FROM last_two ORDER BY week LIMIT 1)
SELECT
  this.orders,
  this.orders * 1.0 / before.orders - 1 AS order_change,
  this.hours - before.hours AS hours_change
FROM this, before
```

## Values in text

This year the shop took <Value data={yearly} column=orders fmt=num0 /> orders
worth <Value data={yearly} column=revenue fmt=eur />, and a parcel took
<Value data={yearly} column=hours fmt='0.0 "h"' /> on average to arrive. Orders
per week: <Sparkline data={weekly} dateCol=week valueCol=orders width=120 height=20 />.

Last week brought <Value data={week_change} column=orders fmt=num0 /> orders,
<Delta data={week_change} column=order_change fmt=pct1 /> on the week before.
Delivery time changed by
<Delta data={week_change} column=hours_change fmt='+0.0 "h";-0.0 "h"' downIsGood=true />;
with `downIsGood`, a fall reads green.

<Grid cols=3>

<BigValue data={yearly} value=orders title="Orders this year" fmt=num0 />

<BigValue data={week_change} value=orders title="Orders last week" fmt=num0 comparison=order_change comparisonFmt=pct1 comparisonTitle="vs the week before" />

<BigValue data={week_change} value=hours_change title="Delivery time change" fmt='+0.0 "h";-0.0 "h"' />

</Grid>

## Charts

### Relationships

```sql catalogue
SELECT product, category, price, rating, units_sold FROM products
```

```sql top_rated
SELECT price, rating, product AS label FROM products ORDER BY rating DESC LIMIT 1
```

<Grid cols=2>

<ScatterPlot data={catalogue} x=price y=rating series=category title="Price and rating" subtitle="One point per coffee" xFmt=eur yFmt='0.0'>
  <ReferenceLine x=20 label="€20" />
  <ReferencePoint data={top_rated} x=price y=rating label=label />
</ScatterPlot>

<BubbleChart data={catalogue} x=price y=rating size=units_sold series=category title="Price, rating and sales" subtitle="Bubble area: units sold" xFmt=eur yFmt='0.0' sizeFmt=num0 />

</Grid>

### Distributions

```sql deliveries
SELECT region, delivery_hours FROM orders
```

```sql delivery_spread
WITH ranked AS (
  SELECT
    region,
    delivery_hours,
    ROW_NUMBER() OVER (PARTITION BY region ORDER BY delivery_hours) AS position,
    COUNT(*) OVER (PARTITION BY region) AS total
  FROM orders
)
SELECT
  region,
  MAX(CASE WHEN position = CAST(total * 0.05 AS INTEGER) THEN delivery_hours END) AS p05,
  MAX(CASE WHEN position = CAST(total * 0.25 AS INTEGER) THEN delivery_hours END) AS p25,
  MAX(CASE WHEN position = CAST(total * 0.50 AS INTEGER) THEN delivery_hours END) AS median,
  MAX(CASE WHEN position = CAST(total * 0.75 AS INTEGER) THEN delivery_hours END) AS p75,
  MAX(CASE WHEN position = CAST(total * 0.95 AS INTEGER) THEN delivery_hours END) AS p95
FROM ranked
GROUP BY region
ORDER BY median
```

<Grid cols=2>

<Histogram data={deliveries} x=delivery_hours title="Delivery time" subtitle="Orders per band of hours" xFmt='0 "h"' />

<BoxPlot data={delivery_spread} name=region min=p05 intervalBottom=p25 midpoint=median intervalTop=p75 max=p95 title="Delivery time by region" subtitle="Whiskers: 5th and 95th percentile" yFmt='0 "h"' />

</Grid>

### Flows

```sql steps
SELECT stage, visitors FROM funnel ORDER BY step
```

```sql flows
SELECT source, channel AS target, SUM(sessions) AS sessions
FROM traffic GROUP BY source, channel
UNION ALL
SELECT channel, outcome, SUM(sessions)
FROM traffic GROUP BY channel, outcome
```

<Grid cols=2>

<FunnelChart data={steps} nameCol=stage valueCol=visitors title="From visit to order" subtitle="Visitors at each step" valueFmt=num0 />

<SankeyDiagram data={flows} sourceCol=source targetCol=target valueCol=sessions title="Where sessions go" subtitle="Traffic source, shop channel, outcome" valueFmt=num0 />

</Grid>

### Patterns in time

```sql by_hour
SELECT
  CASE CAST(strftime('%w', ts) AS INTEGER)
    WHEN 1 THEN 'Mon' WHEN 2 THEN 'Tue' WHEN 3 THEN 'Wed' WHEN 4 THEN 'Thu'
    WHEN 5 THEN 'Fri' WHEN 6 THEN 'Sat' ELSE 'Sun' END AS weekday,
  strftime('%H', ts) AS hour,
  COUNT(*) AS orders
FROM orders
WHERE CAST(strftime('%H', ts) AS INTEGER) BETWEEN 6 AND 22
GROUP BY weekday, hour
ORDER BY (CAST(strftime('%w', ts) AS INTEGER) + 6) % 7, hour
```

<Heatmap data={by_hour} x=hour y=weekday value=orders title="Orders by weekday and hour" subtitle="06:00 to 22:59" valueFmt=num0 />

```sql daily
SELECT date(ts) AS day, COUNT(*) AS orders, SUM(total) AS revenue
FROM orders GROUP BY day ORDER BY day
```

<CalendarHeatmap data={daily} date=day value=orders title="Orders per day" subtitle="The spring sale and December stand out" valueFmt=num0 />

### Annotations

```sql monthly
SELECT strftime('%Y-%m', ts) AS month, COUNT(*) AS orders
FROM orders GROUP BY month ORDER BY month
```

<Grid cols=2>

<LineChart data={daily} x=day y=revenue title="Daily revenue" subtitle="With the spring sale and the daily target" xFmt='mmm d' yFmt=eur0>
  <ReferenceArea xMin='2026-04-13' xMax='2026-04-22' label="Spring sale" />
  <ReferenceLine y=1500 label="Daily target" lineType=solid />
</LineChart>

<BarChart data={monthly} x=month y=orders title="Orders per month" subtitle="Against the goal of 1,200" yFmt=num0>
  <ReferenceLine y=1200 label="Goal" />
</BarChart>

</Grid>

## Filters and tables

The bar below sticks to the top of the page. The time range and the region
filter the three panels under it; dragging across the area chart sets the time
range too.

```sql days
SELECT DISTINCT date(ts) AS day FROM orders ORDER BY day
```

```sql regions
SELECT DISTINCT region FROM orders ORDER BY region
```

<FilterBar>

<DateRange name=period data={days} dates=day title="Order date" defaultValue="All Time" />

<Dropdown name=region data={regions} value=region title="Region">
  <DropdownOption value="%" valueLabel="All regions" />
</Dropdown>

</FilterBar>

```sql daily_by_channel
SELECT date(ts) AS day, channel, SUM(total) AS revenue
FROM orders
WHERE region LIKE :region AND date(ts) BETWEEN :period_start AND :period_end
GROUP BY day, channel
ORDER BY day, channel
```

<AreaChart data={daily_by_channel} x=day y=revenue series=channel title="Revenue by channel" subtitle="Drag to pick a time range" xFmt='mmm d' yFmt=eur0 brush=period />

```sql channel_share
SELECT channel AS name, SUM(total) AS value
FROM orders
WHERE region LIKE :region AND date(ts) BETWEEN :period_start AND :period_end
GROUP BY channel
ORDER BY value DESC
```

```sql largest_orders
SELECT order_id, date(ts) AS day, region, channel, items, total, delivery_hours
FROM orders
WHERE region LIKE :region AND date(ts) BETWEEN :period_start AND :period_end
ORDER BY total DESC
LIMIT 50
```

<Grid cols=2>

<ECharts config={{
  title: { text: 'Channel share' },
  tooltip: { trigger: 'item' },
  series: [{ type: 'pie', radius: ['45%', '70%'], data: channel_share }]
}} />

<DataTable data={largest_orders} title="Largest orders" rows=8 search=true>
  <Column id=order_id title="Order" />
  <Column id=day title="Date" />
  <Column id=region title="Region" />
  <Column id=total title="Total" fmt=eur align=right />
  <Column id=delivery_hours title="Delivery" fmt='0.0 "h"' align=right />
</DataTable>

</Grid>

## Layouts

### Tabs

```sql by_region
SELECT region, COUNT(*) AS orders, SUM(total) AS revenue
FROM orders GROUP BY region ORDER BY revenue DESC
```

```sql by_channel
SELECT channel, COUNT(*) AS orders, SUM(total) AS revenue
FROM orders GROUP BY channel ORDER BY revenue DESC
```

<Tabs>
<Tab label="By region">
<BarChart data={by_region} x=region y=revenue swapXY=true title="Revenue by region" yFmt=eur0k />
</Tab>
<Tab label="By channel">
<BarChart data={by_channel} x=channel y=revenue swapXY=true title="Revenue by channel" yFmt=eur0k />
</Tab>
<Tab label="About the data">
The orders come from the shop's order export. Each row is one order, with its
region, channel, total in euros and the hours from payment to delivery.
</Tab>
</Tabs>

### Accordion and details

<Accordion single>
<AccordionItem title="How is delivery time measured?">
From the moment the payment clears to the moment the carrier scans the parcel
at the door, in hours.
</AccordionItem>
<AccordionItem title="Why does the West region take longest?">
Parcels to the West go through a second depot. The median there is
<Value data={delivery_spread} column=median row=3 fmt='0.0 "h"' />.
</AccordionItem>
<AccordionItem title="What counts as an order?">
A paid order. Cancelled and refunded orders are not in the data.
</AccordionItem>
</Accordion>

<Details title="Definitions">
**Revenue** is the order total in euros, VAT included. **Sessions** are visits
to the web shop or the app, from any traffic source.
</Details>

### Alerts

<Alert>
A plain alert, without a status.
</Alert>

<Alert status=info>
The data covers 1 January to 15 December 2026.
</Alert>

<Alert status=positive>
Orders grew through the year, with the spring sale as the strongest week.
</Alert>

<Alert status=warning>
The West region's 95th percentile delivery time is above two days.
</Alert>

<Alert status=negative>
The marketplace channel brought 9% of orders, below its goal of 15%.
</Alert>

### Links

<LinkButton url='https://github.com/evidence-dev/evidence'>Evidence on GitHub</LinkButton>

<BigLink url='https://docs.evidence.dev'>The Evidence documentation</BigLink>
