---
title: Sales Overview
data:
  sales: ./sales.csv
---

# Sales performance

```sql regions
SELECT DISTINCT region FROM sales ORDER BY region
```

<Dropdown name=region data={regions} value=region title="Region" />

```sql revenue
SELECT month, SUM(amount) AS total
FROM sales
WHERE region = :region
GROUP BY month
ORDER BY month
```

<LineChart data={revenue} x=month y=total yFmt=eur />

```js totals
[{ total: revenue.reduce((sum, row) => sum + row.total, 0) }]
```

<BigValue data={totals} value=total title="Total revenue" fmt=eur />

<DataTable data={revenue}>
  <Column id=month title="Month" />
  <Column id=total title="Revenue" fmt=eur />
</DataTable>
