---
title: Benchmark Comparison
theme: leaf0-moss
toc: true
data:
  baseline: ./baseline.csv
  candidate: ./candidate.parquet
---

# Benchmark comparison

The same benchmark suite, run on **v1.4.0** (baseline, CSV) and **v1.5.0-rc1**
(candidate, Parquet). Each benchmark ran 30 times; the averages skip the first five
iterations, which run cold. A change beyond ±3% counts as faster or slower.

```sql suites
SELECT DISTINCT suite FROM baseline ORDER BY suite
```

```sql benchmarks
SELECT DISTINCT benchmark FROM baseline ORDER BY benchmark
```

<FilterBar>

<Dropdown name=suite data={suites} value=suite title="Suite">
  <DropdownOption value="%" valueLabel="All suites" />
</Dropdown>

<Dropdown name=benchmark data={benchmarks} value=benchmark title="Benchmark for the iteration chart" defaultValue="sqlite.insert/10k" />

</FilterBar>

```sql summary
WITH
  base AS (
    SELECT benchmark, suite, AVG(wall_ms) AS wall, AVG(alloc_mb) AS alloc
    FROM baseline
    WHERE iteration > 5
    GROUP BY benchmark, suite
  ),
  cand AS (
    SELECT benchmark, AVG(wall_ms) AS wall, AVG(alloc_mb) AS alloc
    FROM candidate
    WHERE iteration > 5
    GROUP BY benchmark
  )
SELECT
  base.benchmark,
  base.suite,
  base.wall AS baseline_ms,
  cand.wall AS candidate_ms,
  cand.wall / base.wall - 1 AS wall_change,
  cand.alloc / base.alloc - 1 AS alloc_change,
  CASE
    WHEN cand.wall / base.wall - 1 < -0.03 THEN 'faster'
    WHEN cand.wall / base.wall - 1 > 0.03 THEN 'slower'
    ELSE 'unchanged'
  END AS verdict
FROM base
JOIN cand USING (benchmark)
WHERE base.suite LIKE :suite
ORDER BY wall_change
```

```js kpis
[{
  // The geometric mean is the usual summary of speed ratios: a 2x speed-up and a
  // 2x slow-down cancel out.
  geomean_change:
    Math.exp(summary.reduce((sum, row) => sum + Math.log(1 + row.wall_change), 0) / summary.length) - 1,
  faster: summary.filter((row) => row.verdict === 'faster').length,
  slower: summary.filter((row) => row.verdict === 'slower').length,
  alloc_change: summary.reduce((sum, row) => sum + row.alloc_change, 0) / summary.length,
}]
```

## Summary

Across the selected suites, v1.5.0-rc1 changes wall time by
<Delta data={kpis} column=geomean_change fmt=pct1 downIsGood=true /> (geometric
mean): <Value data={kpis} column=faster fmt=num0 /> benchmarks got faster and
<Value data={kpis} column=slower fmt=num0 /> slower.

<Grid cols=4>

<BigValue data={kpis} value=geomean_change title="Wall time, geometric mean" fmt=pct1 />

<BigValue data={kpis} value=faster title="Benchmarks faster" fmt=num0 />

<BigValue data={kpis} value=slower title="Benchmarks slower" fmt=num0 />

<BigValue data={kpis} value=alloc_change title="Memory allocated, mean" fmt=pct1 />

</Grid>

## Where the time went

```sql by_suite
SELECT
  b.suite,
  AVG(c.wall_ms / b.wall_ms - 1) AS wall_change,
  AVG(c.alloc_mb / b.alloc_mb - 1) AS alloc_change
FROM baseline AS b
JOIN candidate AS c USING (benchmark, iteration)
WHERE b.iteration > 5 AND b.suite LIKE :suite
GROUP BY b.suite
ORDER BY b.suite
```

```sql iterations
SELECT iteration, 'v1.4.0' AS version, wall_ms
FROM baseline
WHERE benchmark = :benchmark
UNION ALL
SELECT iteration, 'v1.5.0-rc1' AS version, wall_ms
FROM candidate
WHERE benchmark = :benchmark
ORDER BY iteration, version
```

<Grid cols=2>

<BarChart data={summary} x=benchmark y=wall_change swapXY=true title="Wall time change per benchmark" subtitle="Negative is faster" yFmt=pct1 />

<BarChart data={by_suite} x=suite y={['wall_change', 'alloc_change']} type=grouped title="Change per suite" subtitle="Wall time and memory allocated" yFmt=pct1 />

</Grid>

<Grid cols=2>

<LineChart data={iterations} x=iteration y=wall_ms series=version title="Wall time per iteration" subtitle="The selected benchmark; the first iterations run cold" yFmt='#,##0.00 "ms"'>
  <ReferenceArea xMin=1 xMax=5 label="Warm-up" />
</LineChart>

<ScatterPlot data={summary} x=wall_change y=alloc_change series=suite title="Time against memory" subtitle="Each point is one benchmark; down and left is better" xFmt=pct0 yFmt=pct0>
  <ReferenceLine x=0 />
  <ReferenceLine y=0 />
</ScatterPlot>

</Grid>

## All benchmarks

<DataTable data={summary} search=true rows=20>
  <Column id=benchmark title="Benchmark" />
  <Column id=suite title="Suite" />
  <Column id=baseline_ms title="v1.4.0" fmt='#,##0.000 "ms"' />
  <Column id=candidate_ms title="v1.5.0-rc1" fmt='#,##0.000 "ms"' />
  <Column id=wall_change title="Wall time" fmt=pct1 />
  <Column id=alloc_change title="Memory" fmt=pct1 />
  <Column id=verdict title="Verdict" />
</DataTable>
