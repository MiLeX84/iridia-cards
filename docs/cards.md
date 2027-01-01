# Every card and option

Made from the code by `npm run docs`. Everything here is also in the visual editor.
A list of entities may hold plain ids (`- light.lamp`) or an entry with options (`- entity: light.lamp`).

## On every card

| Option | What it does | Value | Default |
|---|---|---|---|
| `title` | Title. | text |  |
| `icon` | Icon. | icon |  |
| `header` | Title bar. | `true` or `false` | `true` |
| `show_icon` | Icon in the title bar. | `true` or `false` | `true` |
| `pop_out` | Pop-out button. Lifts the card into a window that floats. | `true` or `false` | `false` |
| `animate` | Movement. | `true` or `false` | `true` |
| `look` | Look. How the card's surface looks. | `auto`, `glass`, `clear`, `smoked`, `solid`, `outline`, `theme`, `none` | `auto` |
| `accent` | Accent colour. Any colour name or CSS colour. | colour |  |
| `opacity` | Fill. 0 is clear, 100 is solid. | number (%) |  |
| `blur` | Blur. | number (px) |  |
| `radius` | Corner radius. | number (px) |  |
| `padding` | Inner space. | number (px) |  |
| `tint` | Glass tint. A CSS colour that tints the surface. | text |  |
| `shadow` | Shadow. | `true` or `false` | `true` |
| `tap_action` | Tap on the title bar. Also: popup. See the documentation. | action |  |
| `hold_action` | Hold on the title bar. | action |  |

## Colours and icons

A colour is a CSS colour or one of these names: `red`, `pink`, `purple`, `deep-purple`, `indigo`, `blue`, `light-blue`, `cyan`, `teal`, `green`, `light-green`, `lime`, `yellow`, `amber`, `orange`, `deep-orange`, `brown`, `light-grey`, `grey`, `dark-grey`, `blue-grey`, `black`, `white`, `solar`, `battery`, `home`, `import`, `export`, `car`, `heat`, `water`, `light`.

On `iridia-tiles` and in the values of `iridia-glance`, `icon` and `color` may also be a template.

## Colour rules

For every `rules` list below. The last rule that fits wins.

| Option | What it does | Value | Default |
|---|---|---|---|
| `above` | Above. | number |  |
| `below` | Below. | number |  |
| `state` | Or: exactly this state. In YAML also a list of states. | text |  |
| `state_not` | Or: any state but this. In YAML also a list of states. | text |  |
| `color` | Colour. | colour |  |
| `icon` | Icon to show instead. | icon |  |
| `label` | Text to show instead. | text |  |
| `note` | Text on the second line. | text |  |

## iridia-graph

Lines, filled lines and bars with buttons for hours, days and months.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `entities` (needed) | Entities. | list, see below |  |
| `range` | Time shown first. | `today`, `1h`, `6h`, `24h`, `3d`, `7d`, `30d`, `90d`, `1y` | `24h` |
| `ranges` | Range buttons. | any of `today`, `1h`, `6h`, `24h`, `3d`, `7d`, `30d`, `90d`, `1y` | `[24h, 7d, 30d]` |
| `style` | Drawn as. Automatic uses bars for meters and filled lines for the rest. | `auto`, `area`, `line`, `bar`, `step` | `auto` |
| `lines` | Marker lines. | list, see below |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `range_buttons` | Range buttons. | `true` or `false` | `true` |
| `legend` | Legend. Tap a name in it to hide that line. | `true` or `false` | `true` |
| `current_values` | Values in the legend. | `true` or `false` | `true` |
| `fill` | Fill under lines. | `true` or `false` | `true` |
| `smooth` | Smooth lines. | `true` or `false` | `true` |
| `grid_lines` | Grid lines. | `true` or `false` | `true` |
| `time_axis` | Time axis. | `true` or `false` | `true` |
| `value_axis` | Value axis. | `true` or `false` | `true` |
| `tooltip` | Details on touch. | `true` or `false` | `true` |
| `stacked` | Stacked. | `true` or `false` | `false` |
| `from_zero` | Start at zero. | `true` or `false` | `false` |
| `zoom` | Zoom. Pinch, or scroll the mouse wheel over the graph. | `true` or `false` | `false` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `height` | Graph height. | number (px) |  |
| `min` | Axis from. | number |  |
| `max` | Axis to. | number |  |

### Each entry of `entities`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` (needed) | Entity. | entity |  |
| `name` | Name. | text |  |
| `color` | Colour. | colour |  |
| `style` | Drawn as. | `auto`, `area`, `line`, `bar`, `step` | `auto` |
| `attribute` | Attribute. Draws an attribute instead of the state. | text |  |
| `unit` | Unit. MWh, Wh, MW and W are converted to the kWh or kW chosen here. | text |  |
| `decimals` | Decimals. | number |  |
| `scale` | Multiply by. | number |  |
| `invert` | Below zero. | `true` or `false` | `false` |
| `dashed` | Dashed. | `true` or `false` | `false` |

### Each entry of `lines`

| Option | What it does | Value | Default |
|---|---|---|---|
| `value` (needed) | Value. | number |  |
| `label` | Label. | text |  |
| `color` | Colour. | colour |  |

## iridia-compare

Rooms or other sensors under each other, on one scale, each with its own graph.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `entities` | Rows. | list, see below |  |
| `range` | Time shown first. | `today`, `6h`, `24h`, `3d`, `7d`, `30d`, `90d`, `1y` | `24h` |
| `ranges` | Times to choose from. | any of `today`, `6h`, `24h`, `3d`, `7d`, `30d`, `90d`, `1y` | `[24h, 7d, 30d]` |
| `low` | Too low below. Values under this get the colour for low. | number |  |
| `high` | Too high above. Values over this get the colour for high. | number |  |
| `sort` | Order. | `list`, `high`, `low` | `list` |
| `decimals` | Decimals. | number |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `range_buttons` | Time buttons. | `true` or `false` | `true` |
| `summary` | Line with the highest and lowest. | `true` or `false` | `true` |
| `icons` | Icons. | `true` or `false` | `true` |
| `lowest` | Lowest and highest of each row. | `true` or `false` | `true` |
| `average` | Average of all rows, as a thin line. | `true` or `false` | `true` |
| `axis` | Times below. | `true` or `false` | `true` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `color` | Colour of the graphs. | colour | `teal` |
| `low_color` | Colour for low. | colour | `light-blue` |
| `high_color` | Colour for high. | colour | `orange` |

### Each entry of `entities`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` (needed) | Entity. | entity |  |
| `name` | Name. | text |  |
| `icon` | Icon. | icon |  |
| `color` | Colour. | colour |  |
| `tap_action` | Tap. | action |  |

## iridia-slider

Flat, upright or round sliders for lights, blinds, fans, volume, heating and numbers.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `entities` (needed) | Entities. | list, see below |  |
| `layout` | Shape. | `bars`, `columns`, `dial` | `bars` |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `names` | Names. | `true` or `false` | `true` |
| `values` | Values. | `true` or `false` | `true` |
| `icons` | Icons. | `true` or `false` | `true` |
| `switch_button` | On/off button. For blinds: open or close. For players: mute. | `true` or `false` | `true` |
| `light_color` | Colour of the light. Fills a light's slider in its own colour. | `true` or `false` | `true` |
| `glow` | Glow. | `true` or `false` | `true` |
| `ticks` | Tick marks. | `true` or `false` | `true` |
| `buttons` | Plus and minus. | `true` or `false` | `true` |
| `current` | Measured value. | `true` or `false` | `true` |
| `live` | Set while dragging. Sends the value during the drag, not only at the end. | `true` or `false` | `false` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `size` | Slider size. Height of the bars, or the width of the dial. | number (px) |  |

### Each entry of `entities`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` (needed) | Entity. | entity |  |
| `name` | Name. | text |  |
| `icon` | Icon. | icon |  |
| `color` | Colour. | colour |  |
| `control` | What it sets. | `auto`, `brightness`, `color_temp`, `hue`, `tilt`, `low`, `high` | `auto` |
| `min` | Lowest. | number |  |
| `max` | Highest. | number |  |
| `step` | Step. | number |  |
| `tap_action` | Tap on the name. | action |  |
| `hold_action` | Hold on the name. | action |  |

## iridia-tiles

Values, switches, scenes and scripts as equal tiles, with colours by value and a padlock.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `entities` (needed) | Entities. | list, see below |  |
| `layout` | Layout. | `tiles`, `rows` | `tiles` |
| `columns` | Columns. At most this many; fewer on a narrow screen. Empty: as many as fit. | number |  |
| `lock_entity` | Padlock uses this helper. The tiles are unlocked for everyone while it is on. | entity |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `icons` | Icons. | `true` or `false` | `true` |
| `names` | Names. | `true` or `false` | `true` |
| `values` | Values. | `true` or `false` | `true` |
| `last_changed` | Time of the last change. | `true` or `false` | `false` |
| `color_when_on` | Colour what is on. | `true` or `false` | `true` |
| `vertical` | Icon on top. | `true` or `false` | `false` |
| `controls` | Sliders and lists. To change a number or a choice on the tile. | `true` or `false` | `true` |
| `lock` | Padlock. Tiles that switch something work only after a tap on the padlock. | `true` or `false` | `false` |

### Each entry of `entities`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` | Entity. | entity |  |
| `name` | Name. | text |  |
| `icon` | Icon. | icon |  |
| `color` | Colour. | colour |  |
| `switch` | Switch at the side. A tap on the rest opens the details. | `true` or `false` | `false` |
| `graph` | Small graph of the last 24 hours. | `true` or `false` | `false` |
| `bar` | Bar under the value. | `true` or `false` | `false` |
| `bar_min` | Bar is empty at. | number |  |
| `bar_max` | Bar is full at. | number |  |
| `bar_target` | Mark on the bar. | entity |  |
| `wide` | Two columns wide. | `true` or `false` | `false` |
| `confirm` | Second tap to confirm. | `true` or `false` | `false` |
| `tap_action` | Tap. | action |  |
| `hold_action` | Hold. | action |  |
| `double_tap_action` | Double tap. | action |  |
| `attribute` | Attribute. Shows an attribute instead of the state. | text |  |
| `unit` | Unit. Energy and power are converted to the unit chosen here. MWh is shown as kWh unless you choose MWh. | text |  |
| `decimals` | Decimals. | number |  |
| `format` | Date or time as. | `auto`, `time`, `date`, `datetime`, `relative` | `auto` |
| `template` | Template. Its result is shown instead of the state. | text |  |
| `second` | Second line: entity. | entity |  |
| `second_text` | Second line: text. {value} is the value, {name} an attribute of that name. May be a template. | text |  |
| `second_attribute` | Second line: attribute. | text |  |
| `second_unit` | Second line: unit. | text |  |
| `second_decimals` | Second line: decimals. | number |  |
| `second_format` | Second line: date or time as. | `auto`, `time`, `date`, `datetime`, `relative` | `auto` |
| `second_rules` | Second line: colour rules. | list of [colour rules](#colour-rules) |  |
| `turn` | Icon turns with. Something in degrees or compass letters, such as the wind direction. For a weather entity: its wind. | entity |  |
| `turn_by` | Turn further by. 180 makes an arrow point to where the wind goes. | number (°) |  |
| `old_after` | Mark as old after. | number (h) |  |
| `old_by` | Attribute with the time of the reading. Empty: the last update. | text |  |
| `rules` | Colour rules. Colours by value. The last rule that fits wins. | list of [colour rules](#colour-rules) |  |
| `show_when` | Show only when. The tile shows when all of these are true. | list, see below |  |

## iridia-buttons

Buttons for scenes, scripts, pages and pop-ups.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `buttons` (needed) | Buttons. | list, see below |  |
| `shape` | Shape. | `wide`, `tall`, `round` | `wide` |
| `columns` | Columns. At most this many; fewer on a narrow screen. Empty: as many as fit. | number |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `icons` | Icons. | `true` or `false` | `true` |
| `names` | Names. | `true` or `false` | `true` |

### Each entry of `buttons`

| Option | What it does | Value | Default |
|---|---|---|---|
| `name` | Name. | text |  |
| `icon` | Icon. | icon |  |
| `color` | Colour. | colour |  |
| `entity` | Entity. Lights the button while this is on. | entity |  |
| `tap_action` | Tap. | action |  |
| `hold_action` | Hold. | action |  |
| `double_tap_action` | Double tap. | action |  |
| `confirm` | Second tap to confirm. | `true` or `false` | `false` |

## iridia-rooms

A tile per room, filled in from your areas. A tap opens the room as a pop-up.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `rooms` | Rooms. Empty: every area that has a temperature or a light. | list, see below |  |
| `columns` | Columns. At most this many; fewer on a narrow screen. Empty: as many as fit. | number |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `temperature` | Temperature. | `true` or `false` | `true` |
| `humidity` | Humidity. | `true` or `false` | `true` |
| `lights` | Lights that are on. | `true` or `false` | `true` |
| `light_button` | Light button. Turns the lights of the room off, or all on. | `true` or `false` | `true` |
| `scene_buttons` | Scene buttons on the tile. The first three scenes of the room. | `true` or `false` | `false` |
| `alerts` | Open windows and leaks. | `true` or `false` | `true` |
| `color_by_comfort` | Colour by comfort. Blue when cold, orange when warm or humid. | `true` or `false` | `true` |
| `room_popup` | Pop-up for each room. Scenes, lights, blinds, heating, a graph and your own cards. | `true` or `false` | `true` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `cold_below` | Cold below. | number | `18` |
| `warm_above` | Warm above. | number | `25` |
| `humid_above` | Humid above. | number (%) | `65` |

### Each entry of `rooms`

| Option | What it does | Value | Default |
|---|---|---|---|
| `area` | Area. Fills in everything below. | area |  |
| `name` | Name. | text |  |
| `icon` | Icon. | icon |  |
| `temperature` | Temperature. | entity |  |
| `humidity` | Humidity. | entity |  |
| `lights` | Lights. | list of entities |  |
| `manual_lights` | Lights that you only turn on by hand. All on leaves these out. All off still turns them off. | list of entities |  |
| `alerts` | Shows when on. For example a window or motion sensor. | list of entities |  |
| `scenes` | Scenes. Buttons in the pop-up. Empty: the scenes of the area. | list of entities |  |
| `exclude` | Leave out. Entities of the area that should not show. | list of entities |  |
| `temperature_note` | Text next to the temperature. | text |  |
| `cold_below` | Cold below. | number |  |
| `warm_above` | Warm above. | number |  |
| `humid_above` | Humid above. | number (%) |  |
| `ignore_comfort` | No comfort colours. For example for a garden or an attic. | `true` or `false` | `false` |
| `status` | Extra line: entity. | entity |  |
| `status_text` | Extra line: text. {value} is the value, {name} an attribute of that name. May be a template. | text |  |
| `status_icon` | Extra line: icon. | icon |  |
| `status_attribute` | Extra line: attribute. | text |  |
| `status_unit` | Extra line: unit. | text |  |
| `status_decimals` | Extra line: decimals. | number |  |
| `status_format` | Extra line: date or time as. | `auto`, `time`, `date`, `datetime`, `relative` | `auto` |
| `status_rules` | Extra line: colour rules. | list of [colour rules](#colour-rules) |  |
| `tap_action` | Tap. | action |  |
| `hold_action` | Hold. | action |  |
| `cards` | Cards in the pop-up. Any card, below what the pop-up already shows for the room. | list of cards |  |
| `only_my_cards` | Pop-up with only my cards. | `true` or `false` | `false` |
| `popup` | Pop-up options. Options of iridia-popup, such as `mode: side` or `columns: 2`. | object |  |

## iridia-glance

A page title or greeting, a few key values, and alerts that only show when they matter.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `title` | Title. Empty: a greeting for the time of day. | text |  |
| `values` | Values. | list, see below |  |
| `alerts` | Alerts. | list, see below |  |
| `sort_alerts` | Order of the alerts. | `level`, `list`, `newest` | `level` |
| `all_good` | Text without alerts. For example: All is well. | text |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `greeting` | Greeting. Used when there is no title. | `true` or `false` | `true` |
| `clock` | Clock. | `true` or `false` | `false` |
| `date` | Date. | `true` or `false` | `false` |
| `icons` | Icons. | `true` or `false` | `false` |

### Each entry of `values`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` | Entity. | entity |  |
| `name` | Name. | text |  |
| `icon` | Icon. | icon |  |
| `color` | Colour. | colour |  |
| `attribute` | Attribute. Shows an attribute instead of the state. | text |  |
| `unit` | Unit. Energy and power are converted to the unit chosen here. MWh is shown as kWh unless you choose MWh. | text |  |
| `decimals` | Decimals. | number |  |
| `format` | Date or time as. | `auto`, `time`, `date`, `datetime`, `relative` | `auto` |
| `template` | Template. Its result is shown instead of the state. | text |  |
| `second` | Second line: entity. | entity |  |
| `second_text` | Second line: text. {value} is the value, {name} an attribute of that name. May be a template. | text |  |
| `second_attribute` | Second line: attribute. | text |  |
| `second_unit` | Second line: unit. | text |  |
| `second_decimals` | Second line: decimals. | number |  |
| `second_format` | Second line: date or time as. | `auto`, `time`, `date`, `datetime`, `relative` | `auto` |
| `second_rules` | Second line: colour rules. | list of [colour rules](#colour-rules) |  |
| `turn` | Icon turns with. Something in degrees or compass letters, such as the wind direction. For a weather entity: its wind. | entity |  |
| `turn_by` | Turn further by. 180 makes an arrow point to where the wind goes. | number (°) |  |
| `old_after` | Mark as old after. | number (h) |  |
| `old_by` | Attribute with the time of the reading. Empty: the last update. | text |  |
| `rules` | Colour rules. Colours by value. The last rule that fits wins. | list of [colour rules](#colour-rules) |  |
| `tap_action` | Tap. | action |  |
| `hold_action` | Hold. | action |  |

### Each entry of `alerts`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` | Entity. | entity |  |
| `entities` | Or: the same check on more entities. | list of entities |  |
| `name` | Text. {value} is the value, {name} an attribute of that name, {entity} the name of the entity. | text |  |
| `icon` | Icon. | icon |  |
| `color` | Colour. | colour |  |
| `above` | Shows above. | number |  |
| `below` | Shows below. | number |  |
| `state` | Shows at exactly this state. In YAML also a list of states. | text |  |
| `state_not` | Shows at any state but this. In YAML also a list of states. | text |  |
| `level` | Level. Sets the order and the colour. Critical also shows when the entity is offline. Automatic: smoke, gas and leaks are critical, the rest are warnings. | `auto`, `critical`, `warning`, `info` | `auto` |
| `tap_action` | Tap. | action |  |

## iridia-flow

Where the power comes from and goes to right now: solar, grid, battery, home and devices.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `solar` | Solar power. | list of entities |  |
| `grid` | Grid power. Above zero when you take from the grid. | entity |  |
| `grid_export` | Power to the grid. Only if your meter has two sensors. | entity |  |
| `battery` | Battery power. Above zero when the battery gives power. | entity |  |
| `battery_level` | Battery level. | entity |  |
| `home` | Home power. Empty: worked out from the others. | entity |  |
| `devices` | Devices. | list, see below |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `names` | Names. | `true` or `false` | `true` |
| `values` | Values. | `true` or `false` | `true` |
| `status` | Line that says what goes on. | `true` or `false` | `true` |
| `graphs` | Small graphs. The last 24 hours, behind each value. | `true` or `false` | `true` |
| `invert_grid` | Turn grid around. When your sensor is below zero while you take power. | `true` or `false` | `false` |
| `invert_battery` | Turn battery around. When your sensor is above zero while it charges. | `true` or `false` | `false` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `tolerance` | Hide below. | number (W) | `15` |
| `solar_color` | Solar colour. | colour |  |
| `grid_color` | Grid colour. | colour |  |
| `import_color` | Colour while you take from the grid. | colour |  |
| `battery_color` | Battery colour. | colour |  |
| `home_color` | Home colour. | colour |  |
| `height` | Least height. Empty: what the tiles need. The drawing fills whatever room the card has. | number (px) |  |

### Each entry of `devices`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` (needed) | Power. | entity |  |
| `name` | Name. | text |  |
| `icon` | Icon. | icon |  |
| `color` | Colour. | colour |  |

## iridia-day

The power of your day with prices, battery and the sun that is still to come.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `solar` | Solar. | list of entities |  |
| `home` | House. | entity |  |
| `grid` | Grid. One sensor, above zero while you take power. If you have two, this is the one for import. | entity |  |
| `grid_export` | Grid, export. Only if it is a sensor of its own. | entity |  |
| `invert_grid` | Grid is above zero while you give power. | `true` or `false` | `false` |
| `battery_level` | Battery level. | entity |  |
| `forecast` | Solar forecast. A sensor with a list of times and kW in an attribute, such as Solcast's. Shown for the rest of the day. | entity |  |
| `forecast_attribute` | Forecast: attribute. Empty: the first list of times that is found. | text |  |
| `prices` | Prices, the same every day. | list, see below |  |
| `price` | Prices from a sensor. A sensor with a list of times and prices in an attribute. Used when the list above is empty. | entity |  |
| `price_attribute` | Prices: attribute. Empty: the first lists of times that are found. | text |  |
| `price_unit` | Unit behind a price. | text | `c` |
| `range` | Time shown first. | `today`, `24h`, `yesterday` | `today` |
| `ranges` | Times to choose from. | any of `today`, `24h`, `yesterday` | `[today, 24h, yesterday]` |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `range_buttons` | Time buttons. | `true` or `false` | `true` |
| `summary` | Line with the price now and next. | `true` or `false` | `true` |
| `values` | Numbers. | `true` or `false` | `true` |
| `axis` | Times and kW. | `true` or `false` | `true` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `solar_color` | Solar. | colour | `amber` |
| `home_color` | House. | colour | `deep-purple` |
| `import_color` | Grid, taking. | colour | `orange` |
| `grid_color` | Grid, giving. | colour | `light-blue` |
| `battery_color` | Battery. | colour | `teal` |
| `height` | Least height of the graph. | number (px) | `170` |

### Each entry of `prices`

| Option | What it does | Value | Default |
|---|---|---|---|
| `from` (needed) | From (such as 08:00). | text |  |
| `price` (needed) | Price. | number |  |
| `color` | Colour. | colour |  |

## iridia-history

What came in and what went out, per day or per month, around one line.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `solar` | Solar, made. Meters in kWh that count up, also ones that start again each day. | list of entities |  |
| `import` | Grid, bought. | entity |  |
| `home` | House, used. | entity |  |
| `export` | Grid, sold. | entity |  |
| `expected` | Solar, expected. A mark on each bar shows what the panels could have made. | entity |  |
| `more` | More numbers. Meters that only show as a number below the others. | list, see below |  |
| `range` | Time shown first. | `week`, `month`, `year` | `month` |
| `ranges` | Times to choose from. | any of `week`, `month`, `year` | `[week, month, year]` |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `range_buttons` | Time buttons. | `true` or `false` | `true` |
| `summary` | Line with the share of solar. | `true` or `false` | `true` |
| `values` | Numbers. | `true` or `false` | `true` |
| `axis` | Dates and amounts. | `true` or `false` | `true` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `solar_color` | Solar. | colour | `amber` |
| `import_color` | Bought. | colour | `orange` |
| `home_color` | House. | colour | `deep-purple` |
| `export_color` | Sold. | colour | `light-blue` |
| `height` | Least height of the bars. | number (px) | `190` |

### Each entry of `more`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` (needed) | Meter. | entity |  |
| `name` | Name. | text |  |

## iridia-years

What meters counted each month, with a total for each year, as far back as it goes.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `entities` | Meters. Each meter is a column. One for the energy and one for the money, for example. | list, see below |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `bars` | Bars. They show the first meter. | `true` or `false` | `true` |
| `years` | Years to choose from. | `true` or `false` | `true` |
| `download` | Download button. Saves all months and years as a table (CSV). | `true` or `false` | `true` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `color` | Colour. | colour | `indigo` |

### Each entry of `entities`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` (needed) | Meter. Something that counts up: energy, money, water. | entity |  |
| `name` | Name. | text |  |
| `unit` | Unit. | text |  |
| `decimals` | Decimals. | number |  |

## iridia-house

Your house in 3D, built from a few measurements, with the power that flows through it right now.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `solar` | Solar power. | list of entities |  |
| `grid` | Grid power. Above zero when you take from the grid. | entity |  |
| `grid_export` | Power to the grid. Only if your meter has two sensors. | entity |  |
| `battery` | Battery power. Above zero when the battery gives power. | entity |  |
| `battery_level` | Battery level. | entity |  |
| `home` | Home power. Empty: worked out from the others. | entity |  |
| `car` | Car charging power. | entity |  |
| `car_here` | Car is there. A plug, a tracker or a status. Empty: the car is always there. | entity |  |
| `car_status` | Car status. Text below the car's power. | entity |  |
| `heat_pump` | Heat pump. Its power or its climate. The fan turns while it runs. | entity |  |
| `weather` | Weather. | entity |  |
| `rain` | Rain sensor. The rain rate of a weather station, or something that is on when it rains. It then decides whether it rains on the house, and how much. | entity |  |
| `temperature` | Outdoor temperature. | entity |  |
| `sun` | Sun. For day and night. | entity | `sun.sun` |
| `car_value` | Value of the car. | `connected`, `always` | `connected` |

### Values, cables and texts

| Option | What it does | Value | Default |
|---|---|---|---|
| `values` | Values on and below the house. Only what you want to change or add. The usual ones show by themselves; these come after them, in this order. | list, see below |  |
| `cables` | More cables. Between any two places, with any sensor. | list, see below |  |
| `hide_cables` | Usual cables to leave out. | any of `solar`, `home`, `grid`, `car` |  |
| `status_rules` | Own texts for the line below the title. The first one that fits shows. When none fits, the card writes the line itself. | list, see below |  |

### The house

| Option | What it does | Value | Default |
|---|---|---|---|
| `length` | Length along the ridge. | number (m) | `11` |
| `depth` | Depth. | number (m) | `7.5` |
| `wall_height` | Height of the walls. | number (m) | `2.6` |
| `roof_pitch` | Slope of the roof. | number (°) | `38` |
| `view` | Seen from. | `front_right`, `front_left`, `back_right`, `back_left` | `front_right` |
| `turn` | Turned towards the side. 0 looks straight at the long wall, 90 at the gable. Empty: 44. | number (°) |  |
| `tilt` | Seen from above. Empty: 11. | number (°) |  |
| `openings` | Windows and doors. Empty: some that suit the size. | list, see below |  |
| `panels` | Rows of solar panels. From the gutter up. Empty: two rows, when there is a solar sensor. | list, see below |  |
| `equipment` | Things around the house. Without an entry, a thing shows when there is a sensor for it. Boxes and tanks are for anything else: a shed, a boiler, a pool pump, a second battery. | list, see below |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `show_car` | Car. Off: only the charger, when there is a sensor for the car. | `true` or `false` | `true` |
| `labels` | Values. | `true` or `false` | `true` |
| `status` | Line that says what goes on. Such as: Solar covers the house, battery charging. | `true` or `false` | `true` |
| `panel_glow` | Light on the solar panels. | `true` or `false` | `true` |
| `falling` | Rain and snow. When the rain sensor or else the weather entity says so. More falls when it pours. | `true` or `false` | `true` |
| `drag` | Turn by dragging. | `true` or `false` | `true` |
| `invert_grid` | Turn grid around. When your sensor is below zero while you take power. | `true` or `false` | `false` |
| `invert_battery` | Turn battery around. When your sensor is above zero while it charges. | `true` or `false` | `false` |
| `invert_car` | Turn car around. When your sensor is below zero while the car charges. | `true` or `false` | `false` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `height` | Height of the picture. Empty: fits the width. | number (px) |  |
| `tolerance` | No flow below. | number (W) | `15` |
| `solar_peak` | Solar power at full glow. The panels glow more the more they give. Empty: 400 W for each panel. | number (W) |  |
| `solar_color` | Solar power. | colour |  |
| `grid_color` | Power to the grid. | colour |  |
| `import_color` | Power from the grid. | colour |  |
| `battery_color` | Battery power. | colour |  |
| `home_color` | Home power. | colour |  |
| `car_value_color` | Car power. | colour |  |
| `wall_color` | Walls. | colour |  |
| `roof_color` | Roof. | colour |  |
| `bay_color` | Bay. | colour |  |
| `door_color` | Front door. | colour |  |
| `car_color` | Car. | colour |  |
| `car_top_color` | Roof and bonnet of the car. | colour |  |
| `charger_color` | Charger. | colour |  |

### Each entry of `openings`

| Option | What it does | Value | Default |
|---|---|---|---|
| `kind` | Kind. | `window`, `door`, `glass_door`, `bay` | `window` |
| `wall` | Wall. Left and right as seen from the front. | `front`, `back`, `left`, `right` | `front` |
| `at` | Place. From the left end of the wall to the middle, seen from outside. | number (m) |  |
| `width` | Width. | number (m) |  |
| `height` | Height. | number (m) |  |
| `sill` | Height above the ground. | number (m) |  |
| `panes` | Panes next to each other. | number |  |
| `out` | How far a bay stands out. | number (m) |  |
| `light` | Lights. The window glows when one of these is on. Empty: it glows at night. | list of entities |  |

### Each entry of `panels`

| Option | What it does | Value | Default |
|---|---|---|---|
| `side` | Side of the roof. | `front`, `back` | `front` |
| `count` | Panels in the row. | number |  |
| `lying` | Lying. Wider than high. | `true` or `false` | `false` |

### Each entry of `equipment`

| Option | What it does | Value | Default |
|---|---|---|---|
| `kind` (needed) | Kind. | `battery`, `heat_pump`, `charger`, `gateway`, `car`, `box`, `tank` |  |
| `name` | Name. For cables that begin or end here. | text |  |
| `wall` | Wall. Left and right as seen from the front. | `front`, `back`, `left`, `right` |  |
| `at` | Place. From the left end of the wall to the middle, seen from outside. | number (m) |  |
| `away` | Distance from the wall. For the car, a box and a tank. For the gateway and the charger: height above the ground. | number (m) |  |
| `entity` | Power or state. Moves the fan, the light in the battery, or the lamp on a box or a tank. Empty for the battery and the heat pump: the sensors of the card. | entity |  |
| `invert` | Turn its power around. For a battery whose sensor is above zero while it charges. | `true` or `false` | `false` |
| `level` | How full it is. In percent, as a bar on its front. For a battery, a box or a tank. | entity |  |
| `color` | Colour. For a battery: its light. | colour |  |
| `lamp_color` | Colour of its lamp, level or text. | colour |  |
| `text` | Text on its front. A few letters, on a box or a tank. | text |  |
| `width` | Width. This and the sizes below: for a box or a tank. | number (m) |  |
| `height` | Height. | number (m) |  |
| `deep` | Depth. | number (m) |  |
| `up` | Height above the ground. | number (m) |  |

### Each entry of `values`

| Option | What it does | Value | Default |
|---|---|---|---|
| `value` | Value. Changes one of the usual five, or adds one. | `solar`, `battery`, `grid`, `home`, `car`, `own` | `own` |
| `entity` | Entity. Shown instead of the usual one. | entity |  |
| `name` | Name. | text |  |
| `icon` | Icon. | icon |  |
| `color` | Colour. | colour |  |
| `color_below` | Colour below zero. For the grid: while you give power. | colour |  |
| `text` | Text instead of the number. {value} is the number. {solar}, {grid}, {battery}, {home}, {car} and {level} are the values, {sensor.name} any entity. May be a template. | text |  |
| `second` | Small text next to it. none leaves out the usual one. {solar}, {grid}, {battery}, {home}, {car} and {level} are the values, {sensor.name} any entity. May be a template. | text |  |
| `unit` | Unit. | text |  |
| `decimals` | Decimals. | number |  |
| `above` | Word above zero. Such as Importing, Discharging or Charging (car). none leaves it out. | text |  |
| `below` | Word below zero. Such as Exporting or Charging (battery). | text |  |
| `arrow_above` | Arrow above zero. | `up`, `down`, `left`, `right`, `none` |  |
| `arrow_below` | Arrow below zero. | `up`, `down`, `left`, `right`, `none` |  |
| `idle` | Text while idle. {value} keeps the number. Empty: Idle. | text |  |
| `idle_below` | Idle below. In watts for power. Empty: the limit of the card. | number |  |
| `invert` | Turn it around. Above zero counts as below zero. | `true` or `false` | `false` |
| `label` | Show below the house. | `true` or `false` | `true` |
| `on` | Show on the house. A value of your own has no usual place, so choose a wall. | `auto`, `none`, `front`, `back`, `left`, `right`, `roof_front`, `roof_back` | `auto` |
| `at` | Place. From the left end to the middle of the text. | number (m) |  |
| `up` | Height above the ground. On the roof: from the gutter up. | number (m) |  |
| `size` | Size on the house. | number (m) |  |
| `tap_action` | Tap. | action |  |
| `hold_action` | Hold. | action |  |

### Each entry of `cables`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` | Power or state. Above zero, or on: light runs from the beginning to the end. Below zero: back. | entity |  |
| `invert` | Turn it around. | `true` or `false` | `false` |
| `from` | From. Or the name of a thing around the house. | `battery`, `gateway`, `charger`, `heat_pump`, `car`, `panels`, `home`, `ground`, `wall` |  |
| `from_wall` | From: wall. | `front`, `back`, `left`, `right` |  |
| `from_at` | From: place. From the left end of the wall to the middle, seen from outside. | number (m) |  |
| `from_up` | From: height above the ground. | number (m) |  |
| `to` | To. Or the name of a thing around the house. | `battery`, `gateway`, `charger`, `heat_pump`, `car`, `panels`, `home`, `ground`, `wall` |  |
| `to_wall` | To: wall. | `front`, `back`, `left`, `right` |  |
| `to_at` | To: place. From the left end of the wall to the middle, seen from outside. | number (m) |  |
| `to_up` | To: height above the ground. | number (m) |  |
| `route` | Way. | `auto`, `ground` | `auto` |
| `color` | Colour. | colour |  |
| `color_below` | Colour below zero. | colour |  |
| `idle_below` | Idle below. In watts for power. Empty: the limit of the card. | number |  |

### Each entry of `status_rules`

| Option | What it does | Value | Default |
|---|---|---|---|
| `when` | While all of these are true. | any of `importing`, `exporting`, `grid_idle`, `charging`, `discharging`, `battery_idle`, `battery_full`, `car_charging`, `car_giving`, `car_plugged`, `solar`, `no_solar`, `heat_pump`, `night`, `day` |  |
| `entity` | And this entity. | entity |  |
| `state` | has this state. | text |  |
| `above` | is above. | number |  |
| `below` | is below. | number |  |
| `text` (needed) | Text. none shows no line. {solar}, {grid}, {battery}, {home}, {car} and {level} are the values, {sensor.name} any entity. May be a template. | text |  |
| `color` | Colour. | colour |  |

## iridia-rings

Values against a target, as rings, gauges or bars.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `entities` (needed) | Entities. | list, see below |  |
| `shape` | Shape. | `rings`, `gauges`, `bars` | `rings` |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `names` | Names. | `true` or `false` | `true` |
| `values` | Values. | `true` or `false` | `true` |
| `track` | Track. The empty part of the ring. | `true` or `false` | `true` |
| `glow` | Glow. | `true` or `false` | `false` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `size` | Ring size. | number (px) |  |

### Each entry of `entities`

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` (needed) | Entity. | entity |  |
| `name` | Name. | text |  |
| `icon` | Icon. | icon |  |
| `color` | Colour. | colour |  |
| `min` | Empty at. | number |  |
| `max` | Full at. Empty: 100. | number |  |
| `max_entity` | Or: full at the value of. | entity |  |
| `attribute` | Attribute. | text |  |
| `unit` | Unit. MWh, Wh, MW and W are converted to the kWh or kW chosen here. | text |  |
| `decimals` | Decimals. | number |  |
| `rules` | Colour rules. | list of [colour rules](#colour-rules) |  |
| `tap_action` | Tap. | action |  |

## iridia-media

What is playing, with artwork, buttons, a volume slider and sources.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` (needed) | Player. | entity |  |
| `name` | Name. | text |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `artwork` | Artwork. | `true` or `false` | `true` |
| `artwork_background` | Artwork as background. Blurred, behind the whole card. | `true` or `false` | `false` |
| `controls` | Buttons. | `true` or `false` | `true` |
| `volume` | Volume slider. | `true` or `false` | `true` |
| `progress` | Progress. | `true` or `false` | `true` |
| `source` | Source list. | `true` or `false` | `false` |
| `power` | Power button. | `true` or `false` | `false` |
| `compact` | One row. | `true` or `false` | `false` |

## iridia-weather

The weather now, the coming hours, and the coming days with a temperature bar each.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `entity` (needed) | Weather. | entity |  |
| `forecast` | Forecast. | `both`, `daily`, `hourly`, `none` | `both` |
| `days` | Days. | number | `5` |
| `hours` | Hours. | number | `24` |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `current` | Weather now. | `true` or `false` | `true` |
| `details` | Humidity, wind and pressure. | `true` or `false` | `true` |
| `rain` | Rain. | `true` or `false` | `true` |
| `wind` | Wind in the forecast. | `true` or `false` | `false` |

## iridia-wind

A live compass with the wind of the last day, week or month behind it.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `direction` | Wind direction. Needed. In degrees: where the wind comes from. | entity |  |
| `direction_average` | Averaged wind direction. Only if your station has one. The written direction and the trail use it, so they are calmer than the arrow. | entity |  |
| `speed` | Wind speed. | entity |  |
| `gust` | Gusts. | entity |  |
| `range` | Time shown first. | `today`, `6h`, `24h`, `3d`, `7d`, `30d`, `90d`, `1y` | `24h` |
| `ranges` | Times to choose from. | any of `today`, `6h`, `24h`, `3d`, `7d`, `30d`, `90d`, `1y` | `[24h, 7d, 30d]` |
| `directions` | Directions. | `16`, `8` | `16` |
| `levels` | Strengths. Empty: four that suit the unit of your sensor. | list, see below |  |
| `calm` | Calm below. Weaker wind counts as calm and for no direction. Empty: 1 km/h. | number |  |
| `decimals` | Decimals. | number | `0` |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `range_buttons` | Time buttons. | `true` or `false` | `true` |
| `summary` | Line with what it did most. | `true` or `false` | `true` |
| `legend` | Legend. | `true` or `false` | `true` |
| `trail` | Trail. How the direction moved lately, around the edge. | `true` or `false` | `true` |
| `trail_hours` | Hours in the trail. | number | `3` |
| `streaks` | Moving air. Faint streaks that go with the wind. | `true` or `false` | `true` |

### Look

| Option | What it does | Value | Default |
|---|---|---|---|
| `size` | Largest size. | number (px) | `400` |

### Each entry of `levels`

| Option | What it does | Value | Default |
|---|---|---|---|
| `from` (needed) | From. | number |  |
| `color` | Colour. | colour |  |

## iridia-popup

Cards that open over the page. Shows on the dashboard only while you edit it.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `hash` (needed) | Address. For example #lights. Any card opens it with the action Navigate and this address. | text |  |
| `title` | Title. | text |  |
| `icon` | Icon. | icon |  |
| `mode` | Opens as. | `auto`, `sheet`, `center`, `side`, `full` | `auto` |
| `columns` | Cards next to each other. | number | `1` |
| `max_columns` | Columns when too long. A pop-up that is taller than the screen spreads over this many columns if there is room. 1 turns it off. | number | `2` |
| `width` | Width. | number (px) |  |
| `close_after` | Close after. Empty: stays open. | number (s) |  |
| `cards` | Cards inside. | list of cards |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `close_outside` | A tap outside closes it. | `true` or `false` | `true` |

## iridia-panel

Puts any cards together on one surface: in a grid, as tabs, folded away or to swipe.

### Content

| Option | What it does | Value | Default |
|---|---|---|---|
| `layout` | Arranged as. Tabs are named after the title of each card. | `grid`, `tabs`, `fold`, `swipe` | `grid` |
| `columns` | Cards next to each other. | number | `1` |
| `cards` | Cards inside. | list of cards |  |

### Flags

| Option | What it does | Value | Default |
|---|---|---|---|
| `open` | Open at first. | `true` or `false` | `false` |
| `bare` | No background on the cards inside. For Iridia cards. | `true` or `false` | `true` |
