# Dreame 3D Card

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz/docs/faq/custom_repositories)
[![GitHub release](https://img.shields.io/github/v/release/MichelFR/dreame-3d-card)](https://github.com/MichelFR/dreame-3d-card/releases)

A Home Assistant Lovelace card that turns the **raw lidar map of a Dreame robot vacuum** into an interactive **3D model of your home**, rendered with three.js.

Walls, doors, rooms, furniture, the charging station and the robot are generated automatically from the map data that the [Tasshack `dreame-vacuum`](https://github.com/Tasshack/dreame-vacuum) integration exposes. No floor plan or 3D model needs to be drawn by hand.

## Features

- **3D home from the robot's map**: walls with door openings, coloured floors per room and room labels.
- **Furniture**: beds, sofas, tables, wardrobes, toilets and more, as detected by the robot's AI. Each piece can be retyped, resized, recoloured, rotated, mirrored or hidden. You can also add your own pieces.
- **Live robot and station**: the robot moves on the map in real time and has activity animations (vacuuming, mopping, returning, charging, mop washing, drying, self-emptying). The cleaning path is drawn live.
- **Home Assistant integration**: rooms are matched to HA areas, so lights, temperature, humidity and door/window/motion sensors appear in the right room. Tap a room to see its lights or to start cleaning it. Furniture can be linked to entities, for example a bedside lamp that glows when its light is on.
- **Views**: orbit/zoom/pan, top view, wall modes (full, half, low), follow-the-robot camera, a lidar scan effect and a climate heat-map view.
- **Summary tile strip**: a scrollable row of tiles above the 3D view for the vacuum, lights, climate, solar, open doors/windows, media, weather, persons or any entity.
- **Visual editor**: every option, including per-room and per-furniture overrides, can be set in the dashboard's card editor.
- English and German UI.

## Requirements

- Home Assistant 2024.8 or newer.
- A Dreame robot vacuum set up with the [Tasshack `dreame-vacuum`](https://github.com/Tasshack/dreame-vacuum) custom integration (installable through HACS), with its map camera entity enabled (`camera.<vacuum>_map`).
- A browser with WebGL. three.js (`three@0.170.0`) is loaded at runtime from the jsDelivr CDN, so the browser that shows the dashboard needs internet access.

## Installation

### HACS (recommended)

1. Open **HACS** in Home Assistant.
2. Open the three-dot menu in the top right and choose **Custom repositories**.
3. Add `https://github.com/MichelFR/dreame-3d-card` with the type **Dashboard**.
4. Search for **Dreame 3D Card** in HACS, open it and click **Download**.
5. Reload your browser (clear the cache if the card does not show up).

HACS registers the dashboard resource `/hacsfiles/dreame-3d-card/dreame-3d-card.js` for you.

### Manual

1. Download `dreame-3d-card.js` from the [latest release](https://github.com/MichelFR/dreame-3d-card/releases/latest).
2. Copy it to `<config>/www/dreame-3d-card.js`.
3. Under **Settings → Dashboards → ⋮ → Resources**, add `/local/dreame-3d-card.js` as a **JavaScript module**.
4. Reload your browser.

## Usage

Add the card from the dashboard's card picker (**Dreame 3D Home**) or in YAML:

```yaml
type: custom:dreame-3d-card
map_entity: camera.my_vacuum_map
```

Everything else is optional. The vacuum entity and battery sensor are derived from the map entity's name (`camera.my_vacuum_map` → `vacuum.my_vacuum` and `sensor.my_vacuum_battery_level`).

## Configuration reference

### General

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `map_entity` | string | **required** | The map camera of the `dreame-vacuum` integration, e.g. `camera.my_vacuum_map`. |
| `vacuum_entity` | string | `vacuum.<name>` | The vacuum entity. Derived from `map_entity` if omitted. |
| `battery_entity` | string | `sensor.<name>_battery_level` | Battery sensor. Derived from `map_entity` if omitted. |
| `height` | string | `560px` | Height of the card (any CSS length). |
| `wall_height` | number | `2.5` | Wall height in metres (1–4). |
| `wall_mode` | `full` \| `half` \| `low` | `half` | Initial wall display mode. It can also be switched from the toolbar. |
| `robot_color` | `dark` \| `light` | `dark` | Colour of the robot and station model. |
| `robot_heading_offset` | number | `0` | Correction in degrees (−180…180) if the robot model faces the wrong way. |
| `rotation` | `0` \| `90` \| `180` \| `270` | same as the app | Rotation of the whole map in degrees. |
| `show_path` | boolean | `true` | Draw the live cleaning path. |
| `show_furniture` | boolean | `true` | Show furniture detected by the robot (and `custom_furniture`). |
| `show_obstacles` | boolean | `true` | Show obstacles detected by the robot. |
| `show_labels` | boolean | `true` | Show room labels. |
| `sofa_clearance` | number | `0.13` | Height in metres that sofas are raised by, so the robot can drive underneath. |

### Summary tiles

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `show_summary` | boolean | `true` | Show the tile strip above the 3D view. |
| `summary` | list | all built-in tiles | Which tiles to show, in order. See below. |
| `solar_power` | string | auto-detected | Power sensor for the solar tile (W). |
| `solar_battery` | string | auto-detected | Battery level sensor for the solar tile (%). |
| `grid_power` | string | auto-detected | Grid power sensor for the solar tile (W). |
| `weather_entity` | string | first `weather.*` | Weather entity for the weather tile. |

The built-in tile types are `vacuum`, `lights`, `climate`, `solar`, `openings`, `media`, `weather` and `persons`. Tiles without data (no solar sensor, nothing playing, …) are hidden automatically. A tile can be a plain string or an object with more options:

```yaml
summary:
  - vacuum
  - lights
  - type: solar
    name: PV
    entity: sensor.inverter_power        # overrides solar_power
    battery: sensor.inverter_battery     # overrides solar_battery
    grid: sensor.inverter_grid_power     # overrides grid_power
  - type: media
    hide_empty: false                    # show the tile even when nothing is playing
  - type: weather
    entity: weather.home
  - type: entity                         # any entity as a tile
    entity: sensor.outdoor_temperature
    name: Outside
    icon: mdi:thermometer
    sub: Garden
```

| Tile option | Applies to | Description |
| --- | --- | --- |
| `type` | all | Tile type (one of the built-in types or `entity`). |
| `name` | all | Overrides the tile title. |
| `entity` | `vacuum`, `solar`, `weather`, `entity` | Entity for the tile. Required for `entity`. |
| `battery`, `grid` | `solar` | Battery and grid sensors for this tile. |
| `hide_empty` | `media` | `false` keeps the tile visible when nothing is playing. |
| `icon`, `sub` | `entity` | Icon and subtitle. |

### Rooms (`rooms`)

Rooms come from the robot map and are matched to Home Assistant areas, first through the integration's room-to-area mapping and then by name. Lights and sensors are taken from the area. Use `rooms` to override that per room. The key is the robot's room ID or the room name as shown in the Dreame app.

```yaml
rooms:
  1:                                   # robot room id …
    area: living_room                  # HA area id
  Kitchen:                             # … or room name
    lights:
      - light.kitchen_ceiling
      - light.kitchen_counter
    temperature: sensor.kitchen_temperature
    humidity: sensor.kitchen_humidity
    binary_sensors:
      - binary_sensor.kitchen_window
      - binary_sensor.kitchen_motion
```

| Option | Description |
| --- | --- |
| `area` | HA area ID to use for this room (default: the robot's mapping, then name matching). |
| `lights` | List of light entities (default: all lights in the area). |
| `temperature` | Temperature sensor (default: the area's temperature sensor). |
| `humidity` | Humidity sensor (default: the area's humidity sensor). |
| `binary_sensors` | Door, window and motion sensors shown in the room (default: those in the area). |

### Furniture overrides (`furniture`)

Every piece of furniture the robot detected can be changed. The key is the piece's position on the map in millimetres, as `"x,y"`. The visual editor lists every piece with its key, so the easiest way to get it is to open the editor.

```yaml
furniture:
  "1250,-3400":
    kind: bed
    name: Bed
    light: light.bedside_lamp          # lamp that glows when this light is on
    entities:                          # extra entities shown when the piece is tapped
      - switch.electric_blanket
    color: [200, 190, 175]             # main colour (RGB list or "#rrggbb")
    accent: [80, 60, 45]               # legs / frame colour
    height: 0.5                        # metres
    width: 1600                        # millimetres
    depth: 2000                        # millimetres
    rotate: 90                         # extra rotation: 0, 90, 180 or 270
  "-800,2100":
    kind: lsofa
    mirror: true                       # chaise on the other side
    shape: rect
  "300,450":
    hidden: true
```

| Option | Description |
| --- | --- |
| `kind` | Furniture type: `bed`, `nightstand`, `dining`, `table`, `desk`, `coffee`, `sofa`, `lsofa` (L-shaped sofa), `fridge`, `wardrobe`, `toilet`, `tub`, `washer`, `tv`, `chair`, `generic`. |
| `name` | Name shown when the piece is tapped. |
| `light` | Light entity for this object, e.g. a bedside lamp. The piece lights up when it is on. |
| `entities` | More entities; tapping the piece shows their controls. |
| `shape` | `auto`, `rect`, `round` or `oval`. |
| `color` | Main colour as an RGB list `[r, g, b]` or `"#rrggbb"`. |
| `accent` | Accent colour (legs, frame) as an RGB list or `"#rrggbb"`. |
| `height` | Height in metres (0.1–2.5). |
| `width` | Width in millimetres. |
| `depth` | Depth in millimetres. |
| `mirror` | Mirror the piece, e.g. to move the chaise of an L-shaped sofa to the other side. |
| `rotate` | Extra rotation in degrees: `0`, `90`, `180` or `270`. |
| `hidden` | Hide this piece. |

### Custom furniture (`custom_furniture`)

Add pieces the robot did not detect. Coordinates are in map millimetres (the same system as the `furniture` keys).

```yaml
custom_furniture:
  - kind: wardrobe
    x: 2400
    y: -1800
    width: 1000
    depth: 600
    angle: 90
  - kind: lsofa
    x: -500
    y: 1200
    width: 2600
    depth: 1600
    mirror: true
```

| Option | Default | Description |
| --- | --- | --- |
| `kind` | `generic` | Furniture type (same list as above). |
| `x`, `y` | **required** | Centre position in map millimetres. |
| `width` | `800` | Width in millimetres. |
| `depth` | `600` | Depth in millimetres. |
| `angle` | `0` | Rotation in degrees. |
| `mirror` | `false` | Mirror the piece. |

### Full example

```yaml
type: custom:dreame-3d-card
map_entity: camera.my_vacuum_map
vacuum_entity: vacuum.my_vacuum
height: 620px
wall_height: 2.6
wall_mode: half
robot_color: light
rotation: 90
show_obstacles: false
sofa_clearance: 0.15
summary:
  - vacuum
  - lights
  - climate
  - openings
  - weather
weather_entity: weather.home
rooms:
  Living room:
    area: living_room
furniture:
  "1250,-3400":
    kind: bed
    light: light.bedside_lamp
custom_furniture:
  - kind: wardrobe
    x: 2400
    y: -1800
    width: 1000
    depth: 600
```

## How it works

1. The card reads the map camera entity of the `dreame-vacuum` integration and fetches the decoded **raw map data** from `/api/camera_map_data_proxy/<camera>`, authenticated with the camera's access token. It does not use the rendered map image.
2. The map data contains the room segments, walls, doors, AI-detected furniture and obstacles, the charger position and the robot's position and path. The card turns these into three.js geometry: floor tiles per room, extruded walls with door openings, and parametric furniture models.
3. Rooms are matched to Home Assistant areas, which links lights and sensors to the 3D rooms.
4. Whenever the map entity reports a new frame, the card fetches the map again and updates the robot, path and state. The robot's activity (cleaning, mopping, returning, washing, drying, emptying, charging) drives the animations.
5. three.js, OrbitControls and RoomEnvironment (`three@0.170.0`) are loaded once from jsDelivr when the card first appears.

## Development

```bash
npm install
npm run build     # minified ESM bundle in dist/dreame-3d-card.js
npm run watch     # rebuild on change
npm run lint
```

The source is in `src/dreame-3d-card.js`. To release, bump `CARD_VERSION` in the source and `version` in `package.json`, then push a tag such as `v0.7.2`. GitHub Actions builds the bundle and attaches `dreame-3d-card.js` to the release, which HACS installs.

## License

[MIT](LICENSE)
