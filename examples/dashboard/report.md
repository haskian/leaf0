---
title: Sales Dashboard
theme: leaf0-crocus
toc: true
data:
  orders: ./orders.csv
  targets: ./targets.jsonl
---

# Sales dashboard

Revenue, margin and customers by region, channel and category. Pick a year and a
region; every tile and chart follows.

```sql years
SELECT DISTINCT year FROM orders ORDER BY year DESC
```

```sql regions
SELECT DISTINCT region FROM orders ORDER BY region
```

<FilterBar>

<Dropdown name=year data={years} value=year title="Year" />

<Dropdown name=region data={regions} value=region title="Region">
  <DropdownOption value="%" valueLabel="All regions" />
</Dropdown>

</FilterBar>

```sql kpis
WITH by_year AS (
  SELECT
    year,
    SUM(revenue) AS revenue,
    SUM(revenue - cost) / SUM(revenue) AS margin,
    COUNT(DISTINCT customer_id) AS customers,
    SUM(revenue) / COUNT(*) AS order_value
  FROM orders
  WHERE year IN (:year, :year - 1) AND region LIKE :region
  GROUP BY year
)
SELECT
  this.revenue,
  this.revenue / last.revenue - 1 AS revenue_growth,
  this.margin,
  this.margin - last.margin AS margin_change,
  this.customers,
  this.customers * 1.0 / last.customers - 1 AS customer_growth,
  this.order_value,
  this.order_value / last.order_value - 1 AS order_value_growth
FROM by_year AS this
LEFT JOIN by_year AS last ON last.year = this.year - 1
WHERE this.year = :year
```

## Key figures

<Grid cols=4>

<BigValue data={kpis} value=revenue title="Revenue" fmt=eur comparison=revenue_growth comparisonFmt=pct1 comparisonTitle="vs last year" />

<BigValue data={kpis} value=margin title="Gross margin" fmt=pct1 comparison=margin_change comparisonFmt=pct1 comparisonTitle="vs last year" />

<BigValue data={kpis} value=customers title="Customers" fmt=num0 comparison=customer_growth comparisonFmt=pct1 comparisonTitle="vs last year" />

<BigValue data={kpis} value=order_value title="Average order" fmt=eur comparison=order_value_growth comparisonFmt=pct1 comparisonTitle="vs last year" />

</Grid>

## Trends

```sql monthly_by_channel
SELECT month, channel, SUM(revenue) AS revenue
FROM orders
WHERE year = :year AND region LIKE :region
GROUP BY month, channel
ORDER BY month, channel
```

```sql revenue_vs_target
SELECT a.month, a.revenue, t.target
FROM (
  SELECT month, SUM(revenue) AS revenue
  FROM orders
  WHERE year = :year AND region LIKE :region
  GROUP BY month
) AS a
JOIN (
  SELECT month, SUM(target) AS target
  FROM targets
  WHERE region LIKE :region
  GROUP BY month
) AS t USING (month)
ORDER BY a.month
```

```sql monthly_target
SELECT AVG(target) AS target, 'Average target' AS label
FROM (
  SELECT month, SUM(target) AS target
  FROM targets
  WHERE month LIKE :year || '-%' AND region LIKE :region
  GROUP BY month
)
```

<Grid cols=2>

<AreaChart data={monthly_by_channel} x=month y=revenue series=channel title="Monthly revenue by channel" subtitle="Against the average monthly target" yFmt=eur0k>
  <ReferenceLine data={monthly_target} y=target label=label />
</AreaChart>

<LineChart data={revenue_vs_target} x=month y={['revenue', 'target']} title="Revenue against target" yFmt=eur0k />

</Grid>

## Mix

```sql by_category
SELECT category, SUM(revenue) AS revenue
FROM orders
WHERE year = :year AND region LIKE :region
GROUP BY category
ORDER BY revenue DESC
```

```sql by_channel
SELECT channel AS name, SUM(revenue) AS value
FROM orders
WHERE year = :year AND region LIKE :region
GROUP BY channel
ORDER BY value DESC
```

```sql quarterly_by_region
SELECT
  year || '-Q' || ((CAST(substr(month, 6, 2) AS INTEGER) + 2) / 3) AS quarter,
  region,
  SUM(revenue) AS revenue
FROM orders
WHERE year = :year
GROUP BY quarter, region
ORDER BY quarter, region
```

<Grid cols=3>

<BarChart data={by_category} x=category y=revenue swapXY=true title="Revenue by category" yFmt=eur0k />

<ECharts config={{
  title: { text: 'Channel share' },
  tooltip: { trigger: 'item' },
  series: [{ type: 'pie', radius: ['45%', '70%'], data: by_channel }]
}} />

<BarChart data={quarterly_by_region} x=quarter y=revenue series=region title="Quarterly revenue by region" yFmt=eur0k />

</Grid>

## Top customers

```sql top_customers
SELECT
  customer_id AS customer,
  COUNT(*) AS orders,
  SUM(units) AS units,
  SUM(revenue) AS revenue,
  SUM(revenue - cost) / SUM(revenue) AS margin
FROM orders
WHERE year = :year AND region LIKE :region
GROUP BY customer_id
ORDER BY revenue DESC
LIMIT 10
```

<DataTable data={top_customers}>
  <Column id=customer title="Customer" />
  <Column id=orders title="Orders" />
  <Column id=units title="Units" />
  <Column id=revenue title="Revenue" fmt=eur />
  <Column id=margin title="Margin" fmt=pct1 />
</DataTable>
