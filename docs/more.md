# Style, maps, warnings and older cards

## iridia-style

Wraps **any** card and styles it only through CSS
custom properties, which inherit into the wrapped card. No internals of the inner card are touched,
so it keeps working across Home Assistant frontend updates. A replacement for the common card-mod
uses that only change variables.

```yaml
type: custom:iridia-style
frameless: true # no background, border, shadow, blur
variables: # any --name: value pairs
  --mush-card-primary-font-size: 18px
  --mush-card-primary-font-weight: 800
  --ha-card-border-radius: 18px
card:
  type: picture-elements
  image: /local/house.svg
  elements: []
```

| Option | Default | Effect |
| --- | --- | --- |
| `card` | required | The card to wrap (any built-in or custom card). |
| `frameless` | `false` | Sets `--ha-card-background`, `--card-background-color`, `--ha-card-border-width/-color`, `--ha-card-box-shadow` and `--ha-card-backdrop-filter` to transparent / none. |
| `variables` | — | Extra CSS custom properties (names without `--` get it added; values with `;`, `{` or `}` are ignored). They win over `frameless`. A value may be a Jinja template (see below). |
| `bar` | — | Progress bar drawn by the wrapper over the bottom of the card: `value` (0-100, required), `color` (CSS background, default `var(--primary-color)`), `track` (default `rgba(255,255,255,.10)`), `opacity` (0-1), `height` (6), `inset` (16, px from left/right), `bottom` (10), `radius` (3). `value`, `color`, `track` and `opacity` may be templates. |
| `template_setup` | — | Jinja run once before all templates of this card (shared `{% set %}` lines). |

Useful variables: `--ha-card-background`, `--ha-card-border-radius`, `--ha-card-border-width`,
`--ha-card-border-color`, `--ha-card-box-shadow`, `--primary-background-color` (e.g. logbook date
headers), Mushroom's `--mush-card-primary-font-size`, `--mush-card-primary-font-weight`,
`--mush-card-secondary-font-size`, `--mush-icon-size`, `--mush-spacing`.

### Templates

Any variable value or `bar` field containing `{{ }}` or `{% %}` is rendered by Home Assistant. All
templates of one card are combined into **one** `render_template` subscription, open only while the
card is on screen (closed when it is hidden, e.g. inside a `conditional` card). HA re-renders only
when an entity used in the template changes, or once a minute when it uses `now()`. A rendered value
that is empty removes the variable, so the theme value applies again.

```yaml
type: custom:iridia-style
template_setup: >
  {% set offline = is_state('sensor.cooker_mode', 'unavailable') %}
  {% set pct = states('sensor.cooker_progress') | float(0) %}
variables:
  --ha-card-border-color: "{{ 'rgba(255,90,90,.75)' if offline else 'rgba(255,255,255,.12)' }}"
  --secondary-text-color: "{{ '#ff8a80' if offline else '' }}"
bar:
  value: "{{ pct }}"
  color: "{{ 'linear-gradient(90deg,#2ee6c5,#3aa0ff)' }}"
  opacity: "{{ 0.5 if offline else 1 }}"
card:
  type: custom:mushroom-template-card
  primary: Cooker
```

Limits: only what a card exposes as a CSS variable can be changed (no arbitrary CSS selectors);
templates live in `iridia-style` only (the chart card takes static `variables`).

## iridia-windy

`custom:iridia-windy` shows the free [Windy.com](https://www.windy.com) embed map with two
buttons on the right edge:

- **Lock** (padlock): locked, a see-through layer covers the map, so touch scrolling moves the
  page instead of the map. Unlock to pan, zoom or use the timeline.
- **Reset** (crosshair): reloads the map at the configured centre, zoom, layer and "now", and locks
  it again.

The map runs on windy.com, so the card cannot read or move it; reset reloads it (about 1-2 s).

```yaml
type: custom:iridia-windy
location: zone.home # or latitude: / longitude:
zoom: 7
overlay: wind # rain, temp, clouds, gust, radar, ...
product: ecmwf
metric_wind: km/h
metric_temp: °C
metric_rain: mm
auto_reset_minutes: 5 # reset + lock 5 min after unlocking (0 = never)
show_open_link: true # extra button: open the same view on windy.com
grid_options:
  columns: full
  rows: 10
```

| Option | Default | Notes |
| --- | --- | --- |
| `location` | `zone.home` | Any entity with `latitude`/`longitude` attributes (zone, person, device_tracker) |
| `latitude`, `longitude` | – | Override `location`; set both |
| `zoom` | `7` | 3-17 |
| `overlay`, `product`, `level` | `wind`, `ecmwf`, `surface` | Windy embed parameters |
| `metric_wind`, `metric_temp`, `metric_rain` | `default` | e.g. `km/h`, `°C`, `mm` |
| `marker` | `true` | Marker at the centre |
| `height` | `450` | px; masonry height and default sections rows. In sections views the card fills its rows |
| `locked` | `true` | Start locked |
| `auto_reset_minutes` | `0` | Reset and lock this long after unlocking |
| `show_open_link` | `false` | Open-on-windy.com button |
| `location_precision` | `2` | Decimals of the coordinates sent to windy.com (0-4). 2 is about 1 km |

Limits of the free embed: no 1-hour forecast steps, no account login. Double-tap on the locked map
also unlocks it.

## iridia-met-eireann

`custom:iridia-met-eireann` shows a met.ie-style forecast for any weather entity (built for the
core Met Éireann integration):

- **Day row**: colour weather icon, high/low and a warning triangle (highest level, with a count
  when several warnings touch the day). A "Today" tile is built from the remaining hours when the
  daily forecast starts tomorrow (as the Met Éireann integration's does).
- **Hourly strip** (scrolls sideways, labels stay put): time, warning, weather (night icons from
  `sun.sun`), rain, wind with direction arrow, gust and temperature, all in colour.
- **Day pop-up**: tap a day or an hour for that day's hourly forecast, with a temperature curve and
  rain bars. Hours the entity does not cover (the Met Éireann integration gives 24) come from
  [Open-Meteo](https://open-meteo.com/) and are labelled.
- **Warnings**: current and upcoming Met Éireann warnings for your region, colour-coded, with
  start/end times; tap one for the full text. Any number of warnings; the card grows to fit
  (sections views: `rows: auto`).

Forecasts arrive through Home Assistant's `weather/subscribe_forecast` (pushed when they change,
no polling). Warnings are fetched by the browser from Met Éireann's open-data feed
(`https://www.met.ie/Open_Data/json/warning_<region>.json`, cross-origin reads allowed) every
`refresh_minutes`, only while the card is on screen.

**Privacy:** opening a day that needs extra hours makes the browser call `api.open-meteo.com` with
Home Assistant's home location rounded to 2 decimals (about 1 km); the answer is kept for 30 minutes.
Set `extra_hours: none` to never call it. Open-Meteo is free for non-commercial use, data CC BY 4.0.

```yaml
type: custom:iridia-met-eireann
entity: weather.met_eireann
region: EI07 # your county's code
title: Weather
```

| Option | Default | Notes |
| --- | --- | --- |
| `entity` | – | Required. Weather entity with hourly forecasts |
| `region` | – | Met Éireann warning region, e.g. `EI07`. Without it (and without the two below) no warnings are shown |
| `warnings_url` | – | Full feed URL; overrides `region` (e.g. `.../warning_IRELAND.json` for all counties) |
| `warnings_entity` | – | Read warnings from this entity's `warnings` attribute instead of fetching |
| `refresh_minutes` | `10` | Warnings fetch interval |
| `hours` | all | Hours in the strip (the Met Éireann integration gives 24) |
| `days` | `7` | Days in the day row; `0` hides it |
| `show_warnings` | `true` | Warnings list and markers |
| `show_upcoming` | `true` | Include warnings that have not started yet |
| `expand_warnings` | `false` | Show warning texts open |
| `gust_colors` | `true` | Colour gusts: 20+ teal, 35+ green, 50+ lime, 70+ pale yellow, 90+ amber, 110+ orange, 130+ red km/h (the top three are Met Éireann's yellow/orange/red gust criteria) |
| `day_popup` | `true` | Tap a day or an hour for that day's hourly forecast |
| `extra_hours` | `open-meteo` | Source for pop-up hours the entity lacks; `none` = only the entity's hours |
| `title` | – | Card heading |

Region codes follow Met Éireann's feed (`EI` plus two digits; the `warning_IRELAND.json` feed lists every
code in each warning's `regions`). A missing county file (HTTP 404, which Met Éireann serves while a county has no warnings) shows as "No active warnings". If the feed can't be reached, the last list stays on screen with
a note. Theme variables: `--met-tile-background` (day tiles, warnings) and `--met-label-background`
(row labels), `--met-dialog-background` (day pop-up). Data: Met Éireann, under its open-data licence (attribution shown on the card).

## Older cards

These come from ECharts Live Card. They keep working under their old names, so a dashboard that uses them
needs no change. For new dashboards use the Iridia card in the second column.

| Old name | Use now |
| --- | --- |
| `live-flow-view` | `iridia-view` |
| `live-glance-card` | `iridia-glance` |
| `live-rooms-card` | `iridia-rooms` |
| `live-tiles-card` | `iridia-tiles`, `iridia-slider` |
| `echarts-live-card` | `iridia-chart` (same options) |
| `live-style-card` | `iridia-style` (same options) |
| `windy-live-card` | `iridia-windy` (same options) |
| `met-eireann-live-card` | `iridia-met-eireann` (same options) |

### `live-flow-view`

A view type with the same `sections:` as Home Assistant's sections view. Each section goes under the shortest column, so short sections leave no holes. Sections are never moved in the DOM, so maps and charts keep their state. Edit mode uses the native sections view.

```yaml
type: custom:live-flow-view
max_columns: 4
column_min_width: 340
sections:
  - type: grid
    column_span: 2
    min_grid_span: 2 # optional: 24 grid columns even on a phone
    cards: []
```

### `live-glance-card`

```yaml
type: custom:live-glance-card
greeting: true # or title: Energy
ok_text: House is fine
items:
  - entity: sensor.battery_soc
    name: Battery
    icon: mdi:home-battery
    color: battery
    sub: { entity: input_number.target, prefix: "Target " }
    tap: { navigate: /dashboard/energy }
alerts:
  - { entity: lock.front, state_not: locked, tone: alert, name: Front door, text: "{}", icon: mdi:lock-alert }
  - { entities: [sensor.a_battery, sensor.b_battery], below: 30, tone: warn, text: "{}%", icon: mdi:battery-alert }
```

`ok_text` shows only when no alert is active and every `tone: alert` entity can be read.

### `live-rooms-card`

```yaml
type: custom:live-rooms-card
comfort: [18, 24]
humidity_max: 65
rooms:
  - name: Office
    icon: mdi:desk
    temperature: sensor.office_temperature
    humidity: sensor.office_humidity
    lights: [light.desk, light.ceiling]
    navigate: "#office"
```

Tap a room to navigate. Tap the lit-lights button to turn off only the lights that are on. Use `status:` (a value) for rooms without lights and `comfort: false` for places that should not be judged.

### `live-tiles-card`

```yaml
type: custom:live-tiles-card
title: Battery
layout: tiles # or compact
lock_entity: input_boolean.settings_unlocked
items:
  - { entity: sensor.soc, name: Charge, bar: { target: input_number.target }, spark: true, wide: true }
  - { kind: toggle, entity: fan.office, name: Fan, details: true }
  - { kind: setting, entity: input_number.reserve, name: Reserve }
  - { kind: select, entity: input_select.mode, name: Mode }
  - { kind: action, name: Unlock, icon: mdi:lock-open, tap: { service: lock.unlock, data: { entity_id: lock.front }, confirm: true } }
```

`lock_entity` is a guard against accidental taps, not access control. Actions with `confirm` need a second tap within 4 seconds. Press and hold opens the entity dialog.

### Values

Every value (`items`, `sub`, `status`) accepts:

| Option | Meaning |
| --- | --- |
| `entity`, `attribute` | Source. MWh is shown as kWh. |
| `template` | Jinja template instead of a state |
| `unit`, `precision`, `map` | Display |
| `format` | `time`, `day`, `datetime` or `relative` for dates |
| `thresholds` | First match wins: `above`, `below`, `state`, `state_not`, with `tone` (`ok`, `warn`, `alert`, `info`, `off`) and optional `label` |
| `stale_after`, `stale_attribute` | Hours after which the value is marked old |

Colour names: `solar`, `battery`, `home`, `import`, `export`, `car`, `heat`, `water`, `light`, or any CSS colour.
