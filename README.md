# Iridia

One set of glass cards for Home Assistant: graphs, sliders, rooms, energy flow, weather, media, pop-ups, floating windows and your house in 3D. One look, and a form for every card.

![A dashboard made with Iridia cards on a dusk background](docs/images/home.jpg)

<sub>All pictures show a demo home with made-up data.</sub>

- **Set up by hand or in the form.** Every card has a visual editor with a live preview. Every part of a card has its own on/off flag. The YAML stays short, because only what you change is written.
- **Glass that you control.** Five looks, and per card the colour, fill, blur, corners and tint.
- **Pop-ups and pop-outs.** Open any cards over the page, or lift a card off the page into a window you can move.
- **Works with everything.** Any card, from Home Assistant or from others, can sit inside a pop-up or a panel.
- **Light and dark, phone and desktop, mouse, touch and keyboard.**

| Pop-up of a room | Floating window |
| --- | --- |
| ![Pop-up with the lights, heating and blinds of a room](docs/images/room.jpg) | ![The heating dial floating over the dashboard](docs/images/window.jpg) |

| Light theme | Visual editor |
| --- | --- |
| ![The same dashboard in the light theme](docs/images/day.jpg) | ![The editor of the slider card with its switches](docs/images/editor.jpg) |

## Install

### With HACS (Marketplace)

1. Open **HACS** in Home Assistant. Recent versions call it **Marketplace**.
2. Open the menu with the three dots and choose **Custom repositories**.
3. Add `https://github.com/MiLeX84/iridia-cards` with the type **Dashboard**.
4. Search for **Iridia**, choose **Download**, and reload the page.

### By hand

1. Download `iridia-cards.js` and `iridia-house.js` from the [latest release](https://github.com/MiLeX84/iridia-cards/releases/latest).
2. Put both in the `www` folder of your Home Assistant configuration.
3. Go to **Settings > Dashboards > Resources** (in the menu with the three dots) and add `/local/iridia-cards.js` as a **JavaScript module**. The second file loads by itself on pages with the 3D house.

Tested with Home Assistant 2026.12.

## Your first card

1. Open a dashboard and choose the pencil, then **Add card**.
2. Search for **Iridia** and pick a card. It starts with entities it finds in your home.
3. Change it in the form. **What to show** holds the flags, **Look** the colours and glass, **Taps** the actions.

The same card in YAML:

```yaml
type: custom:iridia-graph
title: Power
entities:
  - sensor.solar_power
  - entity: sensor.home_power
    name: Home
    color: deep-purple
```

Turn something off with its flag:

```yaml
type: custom:iridia-graph
title: Power
entities:
  - sensor.solar_power
range_buttons: false
legend: false
```

**[Every card and option](docs/cards.md)** is listed in one page.

## The cards

| Card | What it is for |
| --- | --- |
| [iridia-graph](#iridia-graph) | Lines, filled lines and bars over hours, days or months |
| [iridia-compare](#iridia-compare) | Rooms or other sensors under each other, on one scale |
| [iridia-slider](#iridia-slider) | Lights, blinds, fans, volume, heating and numbers |
| [iridia-tiles](#iridia-tiles) | Values and switches, with colours by value and a padlock |
| [iridia-buttons](#iridia-buttons) | Scenes, scripts, pages and pop-ups |
| [iridia-rooms](#iridia-rooms) | A tile per room, filled in from your areas |
| [iridia-glance](#iridia-glance) | Page title, key values and alerts |
| [iridia-flow](#iridia-flow) | Where the power goes right now |
| [iridia-day](#iridia-day) | The power of your day with prices, battery and the sun still to come |
| [iridia-history](#iridia-history) | Energy per day or per month: what came in and what went out |
| [iridia-years](#iridia-years) | What a meter counted each month, with a total per year, years back |
| [iridia-house](#iridia-house) | Your house in 3D with the power that flows through it |
| [iridia-rings](#iridia-rings) | Rings, gauges and bars against a target |
| [iridia-media](#iridia-media) | Artwork, buttons and volume of a player |
| [iridia-weather](#iridia-weather) | The weather now, by hour and by day |
| [iridia-wind](#iridia-wind) | A live compass with the wind of the last day, week or month behind it |
| [iridia-popup](#iridia-popup) | Cards that open over the page |
| [iridia-panel](#iridia-panel) | Cards together, as a grid, tabs, folded or to swipe |
| [iridia-view](#iridia-view) | A page layout without holes, with a background |
| [iridia-chart](#iridia-chart) | Any Apache ECharts chart, in YAML |
| [iridia-style](#iridia-style), [iridia-windy](#iridia-windy), [iridia-met-eireann](#iridia-met-eireann) | Style any card, the Windy map, Irish weather warnings |

### iridia-graph

```yaml
type: custom:iridia-graph
title: Energy per day
range: 30d
ranges: [7d, 30d, 1y]
entities:
  - entity: sensor.solar_energy
    color: amber
  - entity: sensor.home_energy
    color: deep-purple
lines:
  - value: 20
    label: Goal
```

Energy meters become bars and measurements become lines, unless you set `style`. Tap a name in the legend to hide that line.

### iridia-compare

![Nine rooms under each other, each with its own graph, its range and its value now](docs/images/compare.jpg)

Nine lines in one graph are a tangle. Here every room has a row of its own, and all rows share one scale, so you can still compare them. Each row shows the lowest and highest value and the value now. The thin dotted line is the average of all rows. Point at a graph, or drag a finger over it, and every row shows its value at that time. A tap on a row opens its history.

```yaml
type: custom:iridia-compare
title: Indoor temperature
low: 20
high: 23.5
entities:
  - entity: sensor.living_room_temperature
    name: Living room
    icon: mdi:sofa
  - entity: sensor.kitchen_temperature
    name: Kitchen
```

What lies under `low` or over `high` gets another colour, in the graph and in the number; leave them out for one colour. `sort: high` puts the highest on top. `average`, `lowest`, `icons`, `summary`, `axis` and `range_buttons` can each be `false`.

### iridia-slider

`layout` is `bars`, `columns` or `dial`.

```yaml
type: custom:iridia-slider
title: Lights
layout: columns
entities:
  - light.ceiling
  - light.desk
```

One light can have more than one slider:

```yaml
type: custom:iridia-slider
title: Desk
entities:
  - light.desk
  - entity: light.desk
    control: color_temp
    name: Warmth
  - entity: light.desk
    control: hue
    name: Colour
```

The round button turns the light or fan on or off, opens or closes a blind, or mutes a player. Hide it with `switch_button: false`. A value is sent when you let go. Set `live: true` to send it while you drag.

### iridia-tiles

```yaml
type: custom:iridia-tiles
title: Kitchen
lock: true
entities:
  - switch.coffee_machine
  - entity: sensor.co2
    rules:
      - above: 0
        color: green
      - above: 800
        color: orange
      - above: 1400
        color: red
  - entity: sensor.battery_level
    bar: true
    second: input_number.battery_reserve
    second_text: Reserve {value}
  - entity: sensor.outside_temperature
    graph: true
  - entity: input_number.battery_reserve # a slider on the tile
  - entity: fan.bedroom
    switch: true # the rest of the tile opens the details
  - template: "{{ states.light | selectattr('state', 'eq', 'on') | list | count }}"
    name: Lights on
    icon: mdi:lightbulb-group
  - entity: sensor.washing_machine
    show_when:
      - state_not: "off"
```

`layout: rows` writes the name on the left and the value on the right, one per line. Numbers and choices can be changed on the tile (`controls: false` turns that off). The second line, templates, dates and `old_after` also work in `iridia-glance`.

The last rule that fits wins, so write rules from mild to serious. A rule has `above`, `below`, `state` or `state_not`, and can set `color`, `label` (text to show instead) and `note` (second line). The padlock and `confirm` guard against accidental taps. They are not access control.

### iridia-buttons

```yaml
type: custom:iridia-buttons
columns: 2
buttons:
  - entity: scene.evening
  - name: Everything off
    icon: mdi:power
    confirm: true
    tap_action:
      action: perform-action
      perform_action: light.turn_off
      target:
        entity_id: all
```

### iridia-rooms

```yaml
type: custom:iridia-rooms
title: Rooms
```

That is all it needs. Without `rooms`, it shows every area that has a temperature or a light. The button on a tile turns that room's lights off, or all on. A tap anywhere else opens the room, with its scenes, lights, blinds, heating and a graph. To choose the rooms yourself, and to put your own cards in a pop-up:

```yaml
type: custom:iridia-rooms
scene_buttons: true # scenes on the tile too
rooms:
  - area: kitchen
    exclude:
      - switch.oven_child_lock
    cards: # any card, below what the pop-up already shows
      - type: custom:iridia-media
        entity: media_player.kitchen
      - type: entities
        entities:
          - sensor.dishwasher
  - area: bedroom
    name: Our bedroom
    alerts:
      - binary_sensor.bedroom_window
  - name: Garden
    temperature: sensor.garden_temperature
    ignore_comfort: true
    status: lawn_mower.garden
    status_text: Mower {value}
```

Scenes come from the area. Give a scene an area in its settings, or list them under `scenes`. In the visual editor, the cards of each room are at the bottom, with a button per room. `only_my_cards: true` leaves out the automatic part. Lights under `manual_lights` are left out when you turn all lights on, but all off still turns them off.

### iridia-glance

```yaml
type: custom:iridia-glance
date: true
values:
  - sensor.outside_temperature
alerts:
  - binary_sensor.back_door
  - entity: sensor.bathroom_humidity
    above: 65
    name: Bathroom humid, {value}
  - entities: # one check on many
      - sensor.remote_battery
      - sensor.doorbell_battery
    below: 20
    name: "{entity} low, {value}"
  - entity: binary_sensor.water_leak
    level: critical # also shows when it is offline
sort_alerts: level # or list, or newest
all_good: All is well
```

An alert shows only while it is true. Its `level` is `critical` (red), `warning` (orange) or `info` (blue). Without one, smoke, gas and leak sensors are critical and everything else is a warning. `sort_alerts` puts them by level, in the order of your list, or newest first. `color` changes only the colour.

For a level that rises with the value, write two alerts: one with `below: 20` and `above: 4.9` as a warning, one with `below: 5` as critical.

### iridia-flow

![Solar, battery and grid on the left, joined by ribbons of light to the home on the right](docs/images/flow.jpg)

Where the power goes right now. The sources stand on the left, the home and up to two devices on the right, and the ribbons between them are as thick as the power they carry. The light in them always runs the way the power goes: to the home, into the battery, or out to the grid. The drawing fills whatever room the card has, on a phone and on a wide screen.

```yaml
type: custom:iridia-flow
title: Energy now
solar:
  - sensor.solar_power
grid: sensor.grid_power
battery: sensor.battery_power
battery_level: sensor.battery_level
devices:
  - entity: sensor.car_charger_power
    name: Car
```

`grid` is above zero while you take power, and `battery` is above zero while it gives power. If yours is the other way round, set `invert_grid: true` or `invert_battery: true`.

Behind each value lies a small graph of the last 24 hours, and the battery fills up to its level. The home tile shows which sources feed it and how much of that is your own power. With `import_color` the grid has another colour while you take from it. `graphs: false`, `status: false` (the line below the title), `names: false` and `values: false` leave parts out. More than two devices get rows of their own below the drawing.

### iridia-day

![Power, prices and battery level under each other, and below them the energy of the last days and months](docs/images/energy.jpg)

The power of today, the last 24 hours or yesterday (the upper cards in the picture). Power from the grid is above the line and power to the grid below it, so the direction is always clear. Below the graph are your prices, cool for cheap and warm for dear, and the level of the battery. The dotted line is the sun that is still expected. Point or drag to read any moment; a day that is over shows its energy in kWh.

```yaml
type: custom:iridia-day
title: Power and battery
solar: sensor.solar_power
home: sensor.home_power
grid: sensor.grid_power
battery_level: sensor.battery_level
forecast: sensor.solar_forecast_today
prices:
  - from: "08:00"
    price: 31
  - from: "17:00"
    price: 33
  - from: "23:00"
    price: 16
```

`grid` is above zero while you take power; otherwise set `invert_grid: true`. For prices that change every day, use `price` with a sensor that has them as a list in an attribute, such as Nord Pool. `forecast` works the same way with a list of kW, such as Solcast.

### iridia-history

What came in stands above the line: solar and what you bought. What went out hangs below it: what the house used and what you sold. Choose 7 days, 30 days or 12 months; point at a bar or tap it for the numbers of that day or month. The white marks show what the panels could have made, if you have a sensor for that. The lower cards in the picture above are this one.

```yaml
type: custom:iridia-history
title: Energy history
solar: sensor.solar_energy
import: sensor.grid_import_energy
home: sensor.home_energy
export: sensor.grid_export_energy
```

Use meters that count up, in Wh, kWh or MWh. `expected` adds the white marks, and `more` adds meters that only show as a number.

### iridia-years

A table with a line for each month and a total for the year, and a button for every year that Home Assistant has saved. Each meter is a column: the energy you sold and what it earned, for example, or water, gas and their costs. The download button saves everything as a table for a spreadsheet (CSV).

```yaml
type: custom:iridia-years
title: Sold to the grid
entities:
  - entity: sensor.grid_export_energy
    name: Sold
    decimals: 1
  - entity: sensor.grid_export_energy_compensation
    name: Earned
```

It reads the long-term statistics of Home Assistant, which are kept for as long as the sensor is. For money, use a sensor that adds up the amounts at the price of the moment, such as the one the energy dashboard makes. Then old months keep their old price.

### iridia-house

![A made-up house at night, with glowing windows, solar panels, a battery and a car](docs/images/house.jpg)

A house in 3D that you describe with a few measurements. A line below the title says what goes on, such as "Solar covers the house, battery charging" (`status: false` leaves it out). Power runs along the wires in the direction it really flows, and faster when there is more of it: the grid has one colour for taking (`import_color`) and one for giving (`grid_color`), and light climbs in the battery while it charges and sinks while it gives. The panels glow with the power they make, windows glow when the lights behind them are on, and day, night, rain and snow follow your sensors. The values are written on the house: solar on the panels, the others on the walls next to the things they belong to. The same values stand in a row below the house, with the way the power goes: charging or discharging, importing or exporting, or idle. Drag to turn the house: it turns on the spot. The value of the car shows while it is plugged in or charging; `car_value: always` keeps it there. `show_car: false` leaves out the car and keeps the charger.

```yaml
type: custom:iridia-house
title: Right now
solar: sensor.solar_power
grid: sensor.grid_power
battery: sensor.battery_power
battery_level: sensor.battery_level
car: sensor.car_charger_power
weather: weather.home
length: 11
depth: 8
wall_height: 5.2
```

That is enough for a house with windows, a door and two rows of panels. Describe your own with lists. `at` is the distance in metres from the left end of a wall to the middle of the thing, seen from outside:

```yaml
type: custom:iridia-house
view: front_right
solar: sensor.solar_power
length: 9
depth: 7
roof_pitch: 42
openings:
  - kind: door
    wall: front
    at: 4.5
  - kind: window
    wall: front
    at: 2
    width: 1.8
    panes: 3
    light: light.ceiling
  - kind: glass_door
    wall: right
    at: 3.5
panels:
  - side: front
    count: 6
  - side: front
    count: 4
    lying: true
equipment:
  - kind: heat_pump
    wall: right
    at: 6
```

Nothing of this needs YAML. The form of the card starts with a few ready houses (bungalow, two storeys, town house, low roof, with a garage) that replace only the building, never your sensors, and **Back to mine** brings the old one back. **Fill in** writes out the usual windows, doors and values, so you can change each one.

What the house shows is yours to choose as well:

![A made-up house with a pool, a second battery and a water tank, each with its own values and cables](docs/images/house-own.jpg)

```yaml
type: custom:iridia-house
solar: sensor.solar_power
grid: sensor.grid_power
battery: sensor.battery_power
battery_level: sensor.battery_level
equipment:
  - kind: box
    name: Pool
    wall: front
    at: 1
    away: 3
    entity: sensor.pool_pump_power
    text: Pool
  - kind: tank
    wall: right
    at: 4.6
    level: sensor.hot_water_level
cables:
  - entity: sensor.pool_pump_power
    from: battery
    to: Pool
    color: cyan
values:
  - value: grid
    above: Buying
    below: Selling
    color_below: lime
  - entity: sensor.pool_temperature
    name: Pool
    icon: mdi:pool
    "on": front
    at: 8.2
    second: "Pump {sensor.pool_pump_power}"
status_rules:
  - when: [exporting, charging]
    text: "Selling {grid}, battery at {level}"
  - entity: sensor.electricity_price
    below: 0.1
    text: Power is cheap now
```

- `values` changes a usual value (`solar`, `home`, `battery`, `grid`, `car`) or adds one of any sensor: its words and arrows above and below zero, colours, small text, the text while idle, and its place on the house. `none` leaves a word, an arrow or a place out.
- `cables` run from any place to any other: the panels, a wall, the ground, or a thing by its kind or name. Light runs from `from` to `to` above zero and back below zero; `invert: true` swaps that.
- `equipment` can be a battery (more than one, each with its own `level`), gateway, charger, heat pump, or a plain `box` or `tank` of your size and colour.
- `status_rules` are read from the top, and the first that fits is shown. If none fits, the card writes its own line. Texts take `{solar}`, `{home}`, `{battery}`, `{grid}`, `{car}`, `{level}` and any `{sensor.name}`, or a template.

`view` picks the corner you look at. Colours come from the palette of the page; walls, roof, door and car have their own. The picture rests while it is off the screen, and `animate: false` stops all movement.

### iridia-rings

`shape` is `rings`, `gauges` or `bars`.

```yaml
type: custom:iridia-rings
title: Today
entities:
  - entity: sensor.solar_energy_today
    max: 20
  - sensor.battery_level
```

### iridia-media

```yaml
type: custom:iridia-media
entity: media_player.kitchen
artwork_background: true
source: true
```

### iridia-weather

```yaml
type: custom:iridia-weather
entity: weather.home
days: 5
```

### iridia-wind

![A compass with an arrow for the wind now, and petals for the directions of the last day, week and month](docs/images/wind.jpg)

The wind now and the wind lately in one picture. The middle has the speed, the gusts and the direction, and the arrow at the edge shows where the wind comes from and moves with it. The petals behind it show how often the wind came from each side and how strong it was. A line on top says what matters most, such as "Mostly SW (52%), gusts to 41 km/h". Tap a petal for its share of the time, average and strongest gust; tap the middle to go back.

```yaml
type: custom:iridia-wind
title: Wind
direction: sensor.wind_direction
direction_average: sensor.wind_direction_10m_avg
speed: sensor.wind_speed
gust: sensor.wind_gust
ranges: [24h, 7d, 30d]
```

Only `direction` is needed, in degrees. No helper sensors: the card reads the history that Home Assistant keeps anyway. The bright line around the edge is the way the wind turned in the last three hours (`trail_hours`), oldest part faintest. The four strengths suit the unit of your sensor; choose your own with `levels`:

```yaml
levels:
  - from: 0
    color: teal
  - from: 20
    color: amber
  - from: 50
    color: red
```

Weaker wind than `calm` counts as calm and for no direction. `directions: "8"` gives wider petals. `streaks: false`, `trail: false`, `legend: false`, `summary: false` and `range_buttons: false` leave parts out.

### iridia-popup

The card is invisible on the page. It opens when the address ends in its `hash`, so any card with a **Navigate** action can open it, and the back button closes it.

```yaml
type: custom:iridia-popup
hash: "#lights"
title: All lights
cards:
  - type: custom:iridia-slider
    entities:
      - light.ceiling
  - type: entities
    entities:
      - light.desk
```

```yaml
type: tile
entity: light.ceiling
tap_action:
  action: navigate
  navigation_path: "#lights"
```

`mode` is `auto` (a sheet on phones, a centred window on larger screens), `sheet`, `center`, `side` or `full`.

Iridia cards can also open a pop-up that is written in the button itself:

```yaml
type: custom:iridia-buttons
buttons:
  - name: Heating
    icon: mdi:radiator
    tap_action:
      action: popup
      popup:
        title: Heating
        cards:
          - type: thermostat
            entity: climate.home
```

### iridia-panel

`layout` is `grid`, `tabs`, `fold` or `swipe`. Tabs are named after the title of each card.

```yaml
type: custom:iridia-panel
title: Climate
layout: tabs
cards:
  - type: custom:iridia-rings
    title: Now
    entities:
      - sensor.living_room_humidity
  - type: custom:iridia-graph
    title: Today
    entities:
      - sensor.living_room_temperature
```

### Floating windows

Set `pop_out: true` on any Iridia card. A button in its title bar lifts it into a window that you can move, resize and keep open on other pages. The window stays after a reload, in that browser only. **Put back** returns it.

## Looks

![The five looks: glass, clear, smoked, solid and outline](docs/images/looks.jpg)

Every card takes these, in the form under **Look** or in YAML:

```yaml
type: custom:iridia-slider
entities:
  - cover.living_room
look: smoked # glass, clear, smoked, solid, outline, theme, none
accent: teal # a name or any CSS colour
opacity: 60
blur: 30
radius: 28
tint: "#102a3a"
```

`look: theme` uses the card background of your theme. `look: none` takes the surface away.

Glass needs something behind it. Set a background picture in the settings of the view, or use a scene of `iridia-view`.

To set the look for all cards at once, add variables to your theme:

```yaml
my_theme:
  iridia-accent: "#6cc3ff"
  iridia-tint: "#0c1e28"
  iridia-fill: "0.46"
  iridia-blur: 22px
  iridia-line: "0.2"
  iridia-radius: 24px
  iridia-pad: 18px
```

### iridia-view

A page layout that puts each section under the shortest column. It takes the same `sections` as Home Assistant's own Sections layout, and you edit it the same way. Set it in the YAML of the view:

```yaml
type: custom:iridia-view
title: Home
palette: hearth # optional, the colours of the whole page, see below
scene: dusk # optional: dusk, night, day, forest, ember, ocean, slate, or any CSS background
max_columns: 4
column_min_width: 340
max_width: 2400 # optional, the page is at most 1840 pixels wide without it
fill: true # optional, see below
sections: []
```

With `fill: true` the view tries every way to place the sections and keeps the one with the shortest page and the fewest holes. Sections with one Iridia card grow a little so that all columns end at the same height. A section with `max_column_span` may become wider than its `column_span` when that fits better. When a page would still have a hole, a wide section may trade places with the one or two sections after it, or become narrower; `min_column_span` sets how narrow. On one column the order never changes.

`palette` colours everything on the page at once: background, cards, pop-ups, text and the colour names. The dark ones are `hearth`, `wine`, `clay`, `retro`, `synthwave`, `cyber`, `neon`, `arctic` and `midnight`; `cream` is light. Or make your own:

```yaml
palette:
  scene: "linear-gradient(165deg, #04070c, #080b14)"
  tint: "#08131c"
  fill: 0.6 # how solid the cards are, 0 to 1
  line: 0.25 # how strong their edges are
  accent: "#6febfd"
  lights: "#faee45" # lights that are on, otherwise the accent
  text: "#eefcff"
  edge: "#6febfd"
  colors:
    solar: "#faee45"
    home: "#ff4dff"
```

An `accent`, `tint` or colour that you set on a card still wins. In `iridia-chart` use `var(--iridia-color-solar, orange)`, `var(--iridia-accent)` or `var(--primary-text-color)` to follow the palette.

## Charts and other cards

### iridia-chart

Everything [Apache ECharts](https://echarts.apache.org/examples/en/index.html) can draw, with live data. See **[Any ECharts chart](docs/charts.md)**.

### iridia-style

Puts any other card in and changes its background, border and CSS variables. See **[Style, maps and warnings](docs/more.md#iridia-style)**.

### iridia-windy

The Windy.com weather map with a scroll lock. See **[its options](docs/more.md#iridia-windy)**.

### iridia-met-eireann

Hours, days and official warnings from the Irish weather service. See **[its options](docs/more.md#iridia-met-eireann)**.

## Coming from ECharts Live Card

Iridia contains all its cards under their old names. Install Iridia, remove ECharts Live Card, and reload. Your dashboards need no change. **[Old and new names](docs/more.md#older-cards)**.

## Privacy

Iridia sends nothing about your home anywhere. Two cards talk to outside services, and only if you use them: `iridia-windy` loads the map of Windy.com for the place you set, and `iridia-met-eireann` reads warnings from met.ie and, unless you set `extra_hours: none`, extra forecast hours from Open-Meteo for your location rounded to about 1 km.

## Something is wrong

- **"Custom element doesn't exist"**: reload the page without the cache (Ctrl+F5). In the app: Settings > Companion app > Debugging > Reset frontend cache.
- **The card shows a message**: it names the option and what to do.
- **No glass effect**: the page has no background, or the device has blur turned off.
- Still stuck? [Open an issue](https://github.com/MiLeX84/iridia-cards/issues) with the YAML of the card. Take out private names first.

## Build it yourself

```bash
npm install
npm test
npm run build # dist/iridia-cards.js and dist/iridia-house.js
```

A card is one file in `src/cards` with its options as a list. The form, the checks, the short YAML and [docs/cards.md](docs/cards.md) all come from that list.

## Credits and licence

Made by [MiLeX84](https://github.com/MiLeX84), who runs the project, and [Claude](https://claude.com/claude-code) by Anthropic, who writes the code with them.

Iridia started as a fork of [ECharts Raw Card](https://github.com/rsr5/lovelace-echarts-raw-card) by Robin Ridler. The chart card is still built on that work. Charts are drawn by [Apache ECharts](https://echarts.apache.org).

[MIT licence](LICENSE). Licences of the included projects: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
