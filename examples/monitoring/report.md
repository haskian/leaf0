---
title: Service Monitoring
theme: leaf0-kelp
toc: true
data:
  metrics: ./metrics.csv
  events: ./events.jsonl
---

# Service monitoring

<Alert status=warning>
Two incidents this week: INC-2291, payment provider timeouts in checkout, and
INC-2294, a memory leak in search's ranking cache. Both are resolved.
</Alert>

One week of telemetry for four services, sampled every 5 minutes: traffic, errors,
latency percentiles, CPU, memory, garbage collection, network, cache, database pool
and queue. Pick a time range at the top, or drag across the request chart; every
panel follows. Double-click the chart to see the whole week again.

```sql services
SELECT DISTINCT service FROM metrics ORDER BY service
```

```sql timeline
SELECT DISTINCT ts FROM metrics ORDER BY ts
```

<FilterBar>

<DateRange name=window data={timeline} dates=ts title="Time range" presetRanges={['Last 1 Hour', 'Last 6 Hours', 'Last 24 Hours', 'Last 3 Days', 'Last 7 Days', 'All Time']} defaultValue="All Time" />

<Dropdown name=service data={services} value=service title="Service">
  <DropdownOption value="%" valueLabel="All services" />
</Dropdown>

</FilterBar>

```sql traffic
SELECT ts, service, requests
FROM metrics
WHERE service LIKE :service
ORDER BY ts, service
```

```sql incidents
SELECT
  substr(message, 1, 8) AS incident,
  MIN(ts) AS started,
  MAX(ts) AS ended
FROM events
WHERE kind = 'incident'
GROUP BY incident
```

<AreaChart data={traffic} x=ts y=requests series=service title="Requests per 5 minutes" subtitle="Shaded: open incidents. Drag to select a time window" xFmt='ddd hh:mm' yFmt=num0 brush=window>
  <ReferenceArea data={incidents} xMin=started xMax=ended label=incident color="#ee8a7a" />
</AreaChart>

```sql window_kpis
SELECT
  SUM(requests) AS requests,
  SUM(errors) * 1.0 / SUM(requests) AS error_rate,
  MAX(p99_ms) AS worst_p99,
  AVG(cpu_pct) / 100 AS cpu,
  MAX(memory_mb) AS peak_memory,
  SUM(cache_hit_rate * requests) / SUM(requests) AS cache_hit_rate
FROM metrics
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
```

<Grid cols=3>

<BigValue data={window_kpis} value=requests title="Requests" fmt=num1k />

<BigValue data={window_kpis} value=error_rate title="Error rate" fmt=pct2 />

<BigValue data={window_kpis} value=worst_p99 title="Worst p99 latency" fmt='#,##0 "ms"' />

<BigValue data={window_kpis} value=cpu title="Average CPU" fmt=pct0 />

<BigValue data={window_kpis} value=peak_memory title="Peak memory" fmt='#,##0 "MB"' />

<BigValue data={window_kpis} value=cache_hit_rate title="Cache hit rate" fmt=pct1 />

</Grid>

## Golden signals

```sql percentiles
SELECT
  ts,
  AVG(p50_ms) AS p50,
  AVG(p95_ms) AS p95,
  AVG(p99_ms) AS p99
FROM metrics
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
GROUP BY ts
ORDER BY ts
```

```sql errors
SELECT ts, service, errors * 1.0 / requests AS error_rate
FROM metrics
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
ORDER BY ts, service
```

<Grid cols=2>

<LineChart data={percentiles} x=ts y={['p50', 'p95', 'p99']} title="Latency percentiles" subtitle="Mean over the selected services" xFmt='ddd hh:mm' yFmt='#,##0 "ms"' />

<LineChart data={errors} x=ts y=error_rate series=service title="Error rate" xFmt='ddd hh:mm' yFmt=pct1 />

</Grid>

## Resources

```sql resources
SELECT ts, service, cpu_pct / 100 AS cpu, memory_mb, gc_pause_ms
FROM metrics
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
ORDER BY ts, service
```

<Grid cols=3>

<LineChart data={resources} x=ts y=cpu series=service title="CPU" xFmt='ddd hh:mm' yFmt=pct0 />

<LineChart data={resources} x=ts y=memory_mb series=service title="Memory" xFmt='ddd hh:mm' yFmt='#,##0 "MB"' />

<LineChart data={resources} x=ts y=gc_pause_ms series=service title="Garbage collection pause" xFmt='ddd hh:mm' yFmt='0.0 "ms"' />

</Grid>

## Network and cache

```sql network
SELECT ts, SUM(net_in_mbps) AS inbound, SUM(net_out_mbps) AS outbound
FROM metrics
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
GROUP BY ts
ORDER BY ts
```

```sql cache
SELECT ts, service, cache_hit_rate
FROM metrics
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
ORDER BY ts, service
```

<Grid cols=2>

<AreaChart data={network} x=ts y={['inbound', 'outbound']} title="Network traffic" subtitle="Sum over the selected services" xFmt='ddd hh:mm' yFmt='#,##0 "Mbit/s"' />

<LineChart data={cache} x=ts y=cache_hit_rate series=service title="Cache hit rate" xFmt='ddd hh:mm' yFmt=pct0 />

</Grid>

## Saturation

```sql pool
SELECT ts, service, db_connections * 1.0 / db_pool_size AS pool_used
FROM metrics
WHERE db_pool_size > 0 AND service LIKE :service
  AND ts BETWEEN :window_start AND :window_end
ORDER BY ts, service
```

```sql queue
SELECT ts, service, queue_depth
FROM metrics
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
ORDER BY ts, service
```

<Grid cols=2>

<LineChart data={pool} x=ts y=pool_used series=service title="Database pool in use" subtitle="Services with a database" xFmt='ddd hh:mm' yFmt=pct0 />

<LineChart data={queue} x=ts y=queue_depth series=service title="Queue depth" subtitle="Requests waiting" xFmt='ddd hh:mm' yFmt=num0 />

</Grid>

## Where it hurts

```sql errors_by_service
SELECT service, SUM(errors) AS errors
FROM metrics
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
GROUP BY service
ORDER BY errors DESC
```

```sql load_by_hour
SELECT
  CAST(strftime('%w', ts) AS INTEGER) AS weekday,
  CAST(strftime('%H', ts) AS INTEGER) AS hour,
  SUM(requests) AS requests
FROM metrics
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
GROUP BY weekday, hour
```

<Grid cols=2>

<BarChart data={errors_by_service} x=service y=errors swapXY=true title="Errors by service" yFmt=num0 />

<ECharts config={{
  title: { text: 'Requests by weekday and hour' },
  tooltip: { position: 'top' },
  grid: { left: 48, right: 16, top: 40, bottom: 56 },
  xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0')) },
  yAxis: { type: 'category', data: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  visualMap: {
    min: 0,
    max: Math.max(1, ...load_by_hour.map((row) => row.requests)),
    calculable: false,
    orient: 'horizontal',
    left: 'center',
    bottom: 0,
    itemHeight: 120
  },
  series: [{
    type: 'heatmap',
    data: load_by_hour.map((row) => [row.hour, row.weekday, row.requests])
  }]
}} />

</Grid>

## Events

```sql window_events
SELECT ts, service, kind, severity, message
FROM events
WHERE service LIKE :service AND ts BETWEEN :window_start AND :window_end
ORDER BY ts DESC
```

<DataTable data={window_events} search=true rows=15>
  <Column id=ts title="Time" fmt='ddd d mmm hh:mm' />
  <Column id=service title="Service" />
  <Column id=kind title="Kind" />
  <Column id=severity title="Severity" />
  <Column id=message title="Message" />
</DataTable>
