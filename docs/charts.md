# Any ECharts chart: iridia-chart

`iridia-graph` covers lines, filled lines and bars with a form. `iridia-chart` is for everything else:
you write an [Apache ECharts option](https://echarts.apache.org/en/option.html) as YAML and fill it with
live Home Assistant data. Most of this card comes from
[ECharts Raw Card](https://github.com/rsr5/lovelace-echarts-raw-card) by Robin Ridler.

```yaml
type: custom:iridia-chart
title: Weekly Example
height: 320px
option:
  tooltip: {}
  xAxis:
    type: category
    data: [Mon, Tue, Wed, Thu, Fri, Sat, Sun]
  yAxis:
    type: value
  series:
    - type: line
      data: [150, 230, 224, 218, 135, 147, 260]
```

## Entity Tokens (`$entity`)

You can bind **any Home Assistant entity** directly into the chart.

```yaml
option:
  series:
    - type: gauge
      min: 0
      max: 100
      data:
        - value:
            $entity: sensor.living_room_humidity
            $coerce: number
            $round: 1
```

### Token fields

| Field | Purpose |
|------|---------|
| `$entity` | Entity ID |
| `$attr` | Attribute instead of state |
| `$coerce` | `auto` \| `number` \| `string` \| `bool` |
| `$default` | Fallback if unavailable |
| `$abs` | Absolute value |
| `$scale` | Multiply |
| `$offset` | Add |
| `$min` / `$max` | Clamp bounds |
| `$clamp` | `[min, max]` |
| `$round` | Decimal places |
| `$map` | `log`, `sqrt`, or `pow` |

## `$data`: Bulk Entity Extraction

Use `$data` when you want **multiple entities turned into chart data automatically**.

```yaml
option:
  series:
    - type: pie
      radius: 60%
      data:
        $data:
          entities:
            - sensor.power_kitchen
            - sensor.power_living_room
            - sensor.power_office
          mode: pairs
          name_from: friendly_name
          coerce: number
          exclude_zero: true
          sort: desc
```

### `$data` modes

| Mode | Output |
|------|--------|
| `pairs` | `{ name, value }[]` |
| `names` | `string[]` |
| `values` | `unknown[]` (use `coerce: number` to ensure numeric output) |

### `$data` notes

- Unavailable/unknown entities are **excluded by default** (`exclude_unavailable: true`).
- `include_unavailable` exists for backwards compatibility, but `exclude_unavailable` is the preferred flag.

## `$history`: Historical Data

Fetch Home Assistant history **directly into ECharts**.

### Single-entity history

```yaml
option:
  xAxis:
    type: time
  yAxis:
    type: value
  series:
    - type: line
      showSymbol: false
      data:
        $history:
          entities:
            - sensor.outdoor_temperature
          hours: 24
          coerce: number
```


### Multi-entity history → series

```yaml
option:
  xAxis:
    type: time
  yAxis:
    type: value
  series:
    $history:
      entities:
        - sensor.power_kitchen
        - sensor.power_living_room
      hours: 12
      mode: series
      series_type: line
      show_symbol: false
```

> If `mode` is omitted, it defaults to `values` for one entity or `series` for multiple.
> If `coerce` is omitted for `$history`, it behaves as `number`.


### Downsampling

```yaml
$history:
  entities:
    - sensor.energy_usage
  hours: 48
  sample:
    max_points: 300
    method: mean
    round: 1 # decimals applied after averaging (avoids 21.433333333 in tooltips)
```


### Per-series overrides

```yaml
$history:
  entities:
    - sensor.solar_power
    - sensor.grid_power
  series_overrides:
    Solar:
      areaStyle: {}
      smooth: true
```

Overrides may target **friendly name or entity ID**.

## `$statistics`: Aggregated Statistics

Fetch **pre-computed statistics** from Home Assistant's long-term statistics API — perfect for daily totals, weekly averages, monthly costs, and anything where raw history is too noisy or accumulative.

Unlike `$history` (which returns every recorded state change), `$statistics` returns **aggregated buckets** (e.g. one value per day) with proper delta handling via `stat_type: change`.

### Daily bar chart

```yaml
option:
  xAxis:
    type: time
  yAxis:
    type: value
  series:
    - type: bar
      data:
        $statistics:
          entities:
            - sensor.daily_energy_cost
          period: day
          stat_type: change
          days: 14
```

### Multi-entity series

```yaml
option:
  xAxis:
    type: time
  yAxis:
    type: value
  series:
    $statistics:
      entities:
        - sensor.solar_production
        - sensor.grid_import
      period: day
      stat_type: change
      days: 30
      mode: series
      series_type: bar
```

### Pie / donut aggregation

```yaml
option:
  series:
    - type: pie
      data:
        $statistics:
          entities:
            - sensor.power_kitchen
            - sensor.power_office
            - sensor.power_hvac
          period: day
          stat_type: sum
          days: 7
          mode: pairs
```

### `$statistics` options

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `entities` | string[] | *(required)* | Entity IDs |
| `period` | string | `day` | `5minute` · `hour` · `day` · `week` · `month` |
| `stat_type` | string | `change` | `mean` · `min` · `max` · `sum` · `change` · `state` |
| `days` | number | `14` | How many days of statistics to fetch |
| `start` / `end` | string \| number | — | Explicit time range (ISO string or epoch ms) |
| `mode` | string | auto | `values` (1 entity → `[ts, val][]`), `series` (→ ECharts series[]), `pairs` (→ `{name, value}[]`) |
| `name_from` | string | `friendly_name` | `friendly_name` or `entity_id` |
| `series_type` | string | `bar` | `line` · `bar` · `scatter` (used in `series` mode) |
| `cache_seconds` | number | `300` | Cache TTL (statistics don't change fast) |
| `round` | number | `2` | Decimals of the values, 0-10 |
| `series_overrides` | object | — | Per-series ECharts overrides keyed by name |

> **When to use `$statistics` vs `$history`:**  
> Use `$statistics` for **aggregated/bucketed data** (daily totals, hourly averages, cost deltas).  
> Use `$history` for **raw time-series** (live traces, minute-by-minute readings).

## Live options

Top-level card options (next to `option`). The defaults give the "never blank" behaviour; each can
be switched back to the behaviour of the original ECharts Raw Card.

| Option | Default | Effect |
| --- | --- | --- |
| `show_loading` | `false` | Show the dimmed "Loading…" overlay while `$history`/`$statistics` load. |
| `keep_chart_on_detach` | `true` | Keep the chart when the card is detached (view or tab switch) and reuse it on return. A chart that stays detached for 10 minutes is disposed. |
| `cache_last_chart` | `true` | Store the last resolved option in `localStorage` (max 400 kB per card) and draw it without animation as soon as the card loads, before fresh data arrives. |
| `cache_key` | _(hash of `option`)_ | Explicit storage key, e.g. to keep the snapshot when you edit the card. |
| `cache_max_kb` | `400` | Size limit per cached chart (max 4096). Larger options are simply not cached. |
| `cache_storage` | `local` | `local`: survives app/browser restarts. `session`: only for the current tab. |
| `update_mode` | `merge` | `merge`: refreshes replace only `series` (`replaceMerge`), so the chart does not redraw from scratch. `replace`: full `setOption` every time. |
| `keep_tooltip` | `true` | An open tooltip stays open through a data refresh and shows the new values (it is re-opened at the same pointer position, i.e. the same time/category). |
| `touch_emphasis` | `default` | `hold`: a highlight (e.g. sankey adjacency focus) lasts only while the finger is on the chart (cleared on lift, scroll, or after 3 s). `off`: never highlight. `default`: ECharts behaviour. |
| `frameless` | `false` | No card background, border, shadow or blur (the chart floats on the dashboard). |
| `variables` | — | CSS custom properties set on the card, e.g. `--ha-card-border-radius: 18px`. |

```yaml
type: custom:iridia-chart
show_loading: false
keep_chart_on_detach: true
cache_last_chart: true
update_mode: merge
option:
  series:
    - type: line
      data:
        $history:
          entities: [sensor.house_power]
          hours: 24
```

The cached snapshot lives only in the browser that drew the chart. A changed `option` gets a new
key, so an edited card never shows a stale layout.

`$statistics` also accepts `units`, passed straight to Home Assistant's
`recorder/statistics_during_period` for conversion:

```yaml
$statistics:
  entities: [sensor.solar_energy_total]
  period: month
  stat_type: change
  units:
    energy: kWh
```

## Recipes

Settings that make charts behave well on phones and narrow cards.

```yaml
option:
  tooltip:
    trigger: axis
    confine: true # keep the tooltip inside the card
  grid:
    containLabel: true # axis labels never cut off
  xAxis:
    type: time
    splitNumber: 5
    axisLabel:
      hideOverlap: true
      # month/day labels instead of "29 Nov1 Dec"
      formatter:
        year: "{yyyy}"
        month: "{MMM}"
        day: "{d}"
```

- **Monthly bars:** `xAxis.minInterval: 2419200000` (28 days) stops repeated month labels.
- **Wind rose (polar bars):** `angleAxis.startAngle: 101.25` with 16 categories puts N at the top.
- **Heatmap tooltip:** `{@[2]}` is not filled in for heatmap cells; put the label and value into each
  data item's `name` and use `tooltip.formatter: "{b}"`.
- **Gauge marker dot:** `pointer.offsetCenter: [0, "-88%"]`, `length: "8%"` sits on the ring.
- **Sankey on phones:** `touch_emphasis: hold` (card option) instead of `emphasis.disabled`.
- **Sections view height:** the card reports rows from `height`; use `grid_options.rows` to override.
- **No JavaScript functions:** YAML cannot carry functions; use ECharts string templates (`{b}`,
  `{c}`, `{@[n]}`) and the formatter objects above.

## Caching & Performance

- History requests are cached (`cache_seconds`, default 30s)
- Statistics requests are cached (`cache_seconds`, default 300s)
- Card throttles re-fetches automatically
- HA state churn does **not** spam history queries
- Multiple `$history` / `$statistics` blocks use the **minimum cache window**

```yaml
$history:
  entities: [sensor.foo]
  cache_seconds: 120
```

## Dark Mode

The card automatically switches ECharts theme based on Home Assistant UI mode:

- Light → default
- Dark → `dark` theme

No config required.

## Renderer

```yaml
renderer: canvas   # default
# or
renderer: svg
```

## Debugging

Add `debug` at the **top level of the card config** (a sibling of `option`, not inside it).

### Quick enable

```yaml
type: custom:iridia-chart
debug: true
option:
  ...
```

### Fine-grained debug

```yaml
type: custom:iridia-chart
debug:
  show_resolved_option: true
  log_resolved_option: true
  max_chars: 20000
option:
  ...
```

### Where the output goes

- **In-card panel**: when `show_resolved_option` is enabled, the card shows an expandable
  "Debug: resolved ECharts option" section.
- **Browser console**: when `log_resolved_option` is enabled, the card logs the resolved
  option with `console.debug`.

Notes:

- Some browsers hide `console.debug(...)` unless the console log level includes **Verbose**.
- The card only produces "resolved option" debug after it can render (the container must have
  a non-zero size). During Lovelace layout/view transitions the card can temporarily be 0×0, in
  which case option application (and debug) is deferred.

## Error Handling

- Errors are rendered inline
- Non-fatal problems (e.g. an invalid `$history` time range) render as warnings while the rest of the chart still draws
- Unavailable history states become chart gaps (or `default`, if configured), never fake zeros
- Resize/update loops are prevented

**Blank chart?** Usually a JavaScript function in the YAML (`formatter: (p) => ...`). YAML cannot carry
functions. Use an ECharts text template instead, for example `formatter: "{b}: {c} W"`.
