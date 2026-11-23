/*
 * dreame-3d-card — interactive 3D home built from the Dreame vacuum's raw map data
 * (Tasshack dreame-vacuum integration). Walls, doors, rooms, furniture, dock, live robot
 * and cleaning path are generated from /api/camera_map_data_proxy/<camera>.
 *
 * Minimal config:
 *   type: custom:dreame-3d-card
 *   map_entity: camera.my_vacuum_map
 */
const CARD_VERSION = "0.7.1";
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm";
const ORBIT_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/OrbitControls.js/+esm";
const ROOMENV_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js/+esm";

let _libs;
const loadLibs = () =>
  (_libs ||= Promise.all([import(THREE_URL), import(ORBIT_URL), import(ROOMENV_URL).catch(() => null)])
    .then(([T, O, E]) => ({ THREE: T, OrbitControls: O.OrbitControls, RoomEnvironment: E && E.RoomEnvironment })));

const I18N = {
  de: {
    clean_room: "Raum reinigen", confirm: "Wirklich starten?", lights: "Licht", no_lights: "Keine Lichter in diesem Bereich",
    walls: "Wände", view: "Ansicht", path: "Reinigungspfad", follow: "Roboter folgen", fit: "Zentrieren", scan: "Lidar-Scan",
    climate: "Klima-Ansicht", start: "Start", pause: "Pause", dock: "Zur Station", loading: "Lade 3D-Karte …",
    error: "Kartendaten konnten nicht geladen werden", area: "Bereich", open: "offen", motion: "Bewegung", details: "Details",
    battery: "Akku", in_room: "in",
    m_vacuum: "Saugen", m_mop: "Wischen", m_both: "Saugen & Wischen", m_washing: "Mopp-Wäsche", m_drying: "Trocknen",
    m_returning: "Rückkehr", m_charging: "Lädt", m_docked: "In Station", m_idle: "Bereit", m_emptying: "Absaugen", m_draining: "Entwässern",
    t_vacuum: "Saugroboter", t_lights: "Lichter", t_climate: "Klima", t_solar: "Solar", t_openings: "Fenster & Türen",
    t_media: "Medien", t_weather: "Wetter", t_persons: "Personen", on: "an", all_off: "Alle aus", all_closed: "Alles zu",
    playing: "spielt", home: "zu Hause", heating: "heizen", grid: "Netz",
  },
  en: {
    clean_room: "Clean room", confirm: "Really start?", lights: "Lights", no_lights: "No lights in this area",
    walls: "Walls", view: "View", path: "Cleaning path", follow: "Follow robot", fit: "Fit", scan: "Lidar scan",
    climate: "Climate view", start: "Start", pause: "Pause", dock: "Dock", loading: "Loading 3D map …",
    error: "Could not load map data", area: "Area", open: "open", motion: "Motion", details: "Details",
    battery: "Battery", in_room: "in",
    m_vacuum: "Vacuuming", m_mop: "Mopping", m_both: "Vacuum & mop", m_washing: "Washing mop", m_drying: "Drying",
    m_returning: "Returning", m_charging: "Charging", m_docked: "Docked", m_idle: "Ready", m_emptying: "Emptying", m_draining: "Draining",
    t_vacuum: "Vacuum", t_lights: "Lights", t_climate: "Climate", t_solar: "Solar", t_openings: "Doors & windows",
    t_media: "Media", t_weather: "Weather", t_persons: "People", on: "on", all_off: "All off", all_closed: "All closed",
    playing: "playing", home: "home", heating: "heating", grid: "Grid",
  },
};
const WEATHER_ICONS = {
  "clear-night": "mdi:weather-night", cloudy: "mdi:weather-cloudy", fog: "mdi:weather-fog", hail: "mdi:weather-hail",
  lightning: "mdi:weather-lightning", "lightning-rainy": "mdi:weather-lightning-rainy", partlycloudy: "mdi:weather-partly-cloudy",
  pouring: "mdi:weather-pouring", rainy: "mdi:weather-rainy", snowy: "mdi:weather-snowy", "snowy-rainy": "mdi:weather-snowy-rainy",
  sunny: "mdi:weather-sunny", windy: "mdi:weather-windy", "windy-variant": "mdi:weather-windy-variant", exceptional: "mdi:alert-circle-outline",
};
const MODE_UI = {
  vacuum: { icons: ["mdi:fan"], glow: 0x4da3ff },
  mop: { icons: ["mdi:water"], glow: 0x2ad4c8 },
  both: { icons: ["mdi:fan", "mdi:water"], glow: 0x7d8bff },
  washing: { icons: ["mdi:washing-machine"], led: 0x2f7cf6 },
  drying: { icons: ["mdi:weather-windy"], led: 0xffa53d },
  returning: { icons: ["mdi:home-import-outline"] },
  charging: { icons: ["mdi:battery-charging"], led: 0x3ddc84 },
  docked: { icons: ["mdi:home-outline"], led: 0x3ddc84 },
  idle: { icons: ["mdi:robot-vacuum"] },
};

/* What the base station is doing right now (several at once are possible). */
function stationActivities(vac) {
  const set = new Set();
  if (!vac) return { set, primary: null };
  const a = vac.attributes || {}, vs = norm(a.vacuum_state || ""), ae = norm(a.auto_empty_status || ""), dr = norm(a.station_drainage_status || "");
  if (ae && !/idle|not.?performed|none|unknown/.test(ae)) set.add("emptying");
  if (dr && /drain/.test(dr) && !/success|fail|idle/.test(dr)) set.add("draining");
  if (a.washing || /wash/.test(vs)) set.add("washing");
  if (a.drying || /dry/.test(vs)) set.add("drying");
  if (a.returning || a.returning_to_wash || a.returning_to_empty || vac.state === "returning" || /return/.test(vs)) set.add("returning");
  if (a.charging || /charg/.test(vs)) set.add("charging");
  const primary = ["emptying", "draining", "washing", "drying", "returning", "charging"].find((k) => set.has(k)) || null;
  return { set, primary, hot: /enabl|on|true/.test(norm(a.hot_water_status || "")) || norm(a.water_temperature || "") === "hot",
    dryProgress: Number(a.drying_progress) || 0, battery: a.battery ?? a.battery_level };
}

/* Derive what the robot is doing from the Tasshack vacuum entity. */
function robotMode(vac) {
  if (!vac) return "idle";
  const a = vac.attributes || {};
  const vs = norm(a.vacuum_state || "");
  if (a.washing || /wash/.test(vs)) return "washing";
  if (a.drying || /dry/.test(vs)) return "drying";
  if (a.returning || a.returning_to_wash || vac.state === "returning" || /return/.test(vs)) return "returning";
  if (vac.state === "cleaning" || (a.running && !a.paused)) {
    const sweep = /sweep|vacuum|suction/.test(vs), mop = /mop/.test(vs);
    if (sweep && mop) return "both";
    if (mop) return "mop";
    if (sweep) return "vacuum";
    const cm = norm(a.cleaning_mode || "");
    if (/after/.test(cm)) return "vacuum";
    if (/sweeping and mopping|vacuum and mop/.test(cm)) return "both";
    if (/^mop/.test(cm)) return "mop";
    return "vacuum";
  }
  if (a.charging || /charg/.test(vs)) return "charging";
  if (vac.state === "docked" || a.docked) return "docked";
  return "idle";
}

const ROOM_TINTS = ["#8fb3ff", "#9bd3a6", "#ffd27a", "#f3a6a6", "#c3a6f3", "#8fd8e0", "#f5b98a", "#b8c4d6"];
const WALL_MODES = [
  { key: "full", icon: "mdi:wall" },
  { key: "half", icon: "mdi:wall-sconce-flat-outline" },
  { key: "low", icon: "mdi:border-bottom-variant" },
];
const DOOR_TOP = 2.05;
const FLOOR_Y = 0.05;
const MM = 0.001;

const norm = (s) => (s || "").toString().trim().toLowerCase();

/* ----------------------------------------------------------- map parsing */
function parseMap(raw, attrs) {
  const aRooms = (attrs && attrs.rooms) || {};
  const rooms = [];
  const segs = raw && Array.isArray(raw.segments) ? raw.segments : [];
  const segIds = segs.length ? segs.map((s) => s[0]) : Object.keys(aRooms).map(Number);
  for (const id of segIds) {
    const seg = segs.find((s) => s[0] === id);
    const ar = aRooms[id] || aRooms[String(id)] || {};
    const wallsRaw = (raw && raw.walls && (raw.walls[id] || raw.walls[String(id)])) || [];
    let poly = [];
    for (const w of wallsRaw) {
      const p = [w[0], w[1]];
      const last = poly[poly.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) poly.push(p);
    }
    if (poly.length > 1 && poly[0][0] === poly[poly.length - 1][0] && poly[0][1] === poly[poly.length - 1][1]) poly.pop();
    poly = simplifyCollinear(poly);
    if (poly.length < 3) {
      const bb = seg && seg[20] ? seg[20] : [ar.x0, ar.y0, ar.x1, ar.y1];
      if (bb.every((v) => typeof v === "number")) poly = [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]]];
    }
    if (poly.length < 3) continue;
    rooms.push({
      id,
      name: ar.name || `Room ${id}`,
      icon: ar.icon || "mdi:floor-plan",
      type: seg ? seg[3] : ar.type,
      colorIndex: ar.color_index ?? (seg ? seg[6] : 0),
      material: ar.floor_material || ((raw && raw.floor_material && raw.floor_material[id]) ? "Wood" : "None"),
      direction: ar.floor_material_direction || (raw && raw.floor_material && raw.floor_material[id] === 2 ? "Horizontal" : "Vertical"),
      cx: ar.x ?? (seg ? seg[1] : avg(poly, 0)),
      cy: ar.y ?? (seg ? seg[2] : avg(poly, 1)),
      poly,
      walls: wallsRaw.map((w) => ({ x0: w[0], y0: w[1], x1: w[2], y1: w[3], ext: w[8] === 1, nx: w[9] || 0, ny: w[10] || 0 })),
    });
  }
  const doors = ((raw && raw.doors) || []).map((d) => ({ x0: d[0], y0: d[1], x1: d[2], y1: d[3] }));
  let furniture = [];
  if (attrs && Array.isArray(attrs.furnitures) && attrs.furnitures.length) {
    furniture = attrs.furnitures.map((f) => ({ x: f.x, y: f.y, w: f.width, h: f.height, name: f.type, angle: f.angle || 0, room: f.room_id }));
  } else if (raw && Array.isArray(raw.furnitures)) {
    furniture = raw.furnitures.map((f) => ({ x: f[0], y: f[1], w: f[2], h: f[3], typeId: f[4], mirror: f[5], angle: f[6] || 0, room: f[8] }));
  }
  if (raw && Array.isArray(raw.furnitures)) {
    furniture.forEach((f, i) => { const r = raw.furnitures[i]; if (r) { f.typeId ??= r[4]; f.mirror ??= r[5]; } });
  }
  const obstacles = attrs && attrs.obstacles ? Object.values(attrs.obstacles).map((o) => ({ x: o.x, y: o.y, name: o.type })) : [];
  const ch = (raw && raw.charger_position) || (attrs && attrs.charger_position && [attrs.charger_position.x, attrs.charger_position.y, attrs.charger_position.a]);
  const charger = ch ? { x: ch[0], y: ch[1], a: ch[2] || 0 } : null;
  const path = ((raw && raw.path) || []).map((p) => {
    const pts = [];
    for (let i = 1; i + 1 < p.length; i += 2) pts.push([p[i], p[i + 1]]);
    return { type: p[0], pts };
  });
  let grid = null;
  if (raw && raw.size && raw.data) {
    const [left, top, , , width, height, px] = raw.size;
    grid = { left, top, width, height, px: px || 50, layers: raw.data };
  }
  const signature = JSON.stringify([rooms.map((r) => [r.id, r.poly, r.name, r.material]), doors, furniture.map((f) => [f.x, f.y, f.w, f.h, f.angle]), charger, attrs && attrs.rotation, raw && raw.map_id]);
  return { rooms, doors, furniture, obstacles, charger, path, grid, rotation: attrs ? attrs.rotation || 0 : 0, signature };
}
const avg = (pts, i) => pts.reduce((s, p) => s + p[i], 0) / pts.length;
function simplifyCollinear(poly) {
  if (poly.length < 4) return poly;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[(i - 1 + poly.length) % poly.length], b = poly[i], c = poly[(i + 1) % poly.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cross !== 0) out.push(b);
  }
  return out.length >= 3 ? out : poly;
}

/* Merge room outlines into unique wall pieces and cut door openings. */
function buildWallPieces(rooms, doors) {
  const lines = new Map(); // key "H:y" or "V:x" -> [{a,b,ext,n}]
  const diag = [];
  for (const r of rooms) {
    for (const w of r.walls) {
      if (w.x0 === w.x1 && w.y0 === w.y1) continue;
      if (w.y0 === w.y1) push(`H:${w.y0}`, Math.min(w.x0, w.x1), Math.max(w.x0, w.x1), w.ext, w.ny);
      else if (w.x0 === w.x1) push(`V:${w.x0}`, Math.min(w.y0, w.y1), Math.max(w.y0, w.y1), w.ext, w.nx);
      else diag.push(w);
    }
  }
  function push(k, a, b, ext, n) { if (!lines.has(k)) lines.set(k, []); lines.get(k).push({ a, b, ext, n }); }
  const SNAP = 40;
  const doorCuts = new Map();
  for (const d of doors) {
    let key = null, a, b;
    if (Math.abs(d.y0 - d.y1) < 1) {
      key = nearestKey("H", d.y0); a = Math.min(d.x0, d.x1); b = Math.max(d.x0, d.x1);
    } else if (Math.abs(d.x0 - d.x1) < 1) {
      key = nearestKey("V", d.x0); a = Math.min(d.y0, d.y1); b = Math.max(d.y0, d.y1);
    }
    if (key) { if (!doorCuts.has(key)) doorCuts.set(key, []); doorCuts.get(key).push([a, b]); }
  }
  function nearestKey(axis, c) {
    let best = null, bd = SNAP;
    for (const k of lines.keys()) {
      if (!k.startsWith(axis)) continue;
      const v = Number(k.slice(2));
      if (Math.abs(v - c) <= bd) { bd = Math.abs(v - c); best = k; }
    }
    return best;
  }
  const pieces = [];
  const lintels = [];
  for (const [k, segsOnLine] of lines) {
    const axis = k[0], c = Number(k.slice(2));
    const cuts = doorCuts.get(k) || [];
    const bps = new Set();
    segsOnLine.forEach((s) => { bps.add(s.a); bps.add(s.b); });
    cuts.forEach(([a, b]) => { bps.add(a); bps.add(b); });
    const xs = [...bps].sort((p, q) => p - q);
    const elems = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], b = xs[i + 1], m = (a + b) / 2;
      const cov = segsOnLine.filter((s) => s.a <= m && s.b >= m);
      if (!cov.length) continue;
      const door = cuts.some(([da, db]) => da <= m && db >= m);
      const extSeg = cov.find((s) => s.ext);
      elems.push({ a, b, door, ext: !!extSeg, n: extSeg ? extSeg.n : 0 });
    }
    // merge consecutive equal elements
    const merged = [];
    for (const e of elems) {
      const last = merged[merged.length - 1];
      if (last && last.b === e.a && last.door === e.door && last.ext === e.ext && last.n === e.n) last.b = e.b;
      else merged.push({ ...e });
    }
    merged.forEach((e, i) => {
      const prev = merged[i - 1], next = merged[i + 1];
      const rec = { axis, c, a: e.a, b: e.b, ext: e.ext, n: e.n,
        extendA: !(prev && prev.b === e.a && prev.door), extendB: !(next && next.a === e.b && next.door) };
      if (e.door) lintels.push(rec); else pieces.push(rec);
    });
  }
  return { pieces, lintels, diag };
}

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/* ----------------------------------------------------------- the card */
class Dreame3DCard extends HTMLElement {
  static getStubConfig(hass) {
    const cam = Object.keys(hass.states).find((e) => e.startsWith("camera.") && e.endsWith("_map"));
    return { map_entity: cam || "camera.vacuum_map" };
  }
  static getConfigElement() { return document.createElement("dreame-3d-card-editor"); }

  setConfig(config) {
    if (!config || !config.map_entity) throw new Error("map_entity is required (camera.<vacuum>_map)");
    const base = config.map_entity.replace(/^camera\./, "").replace(/_map(_\d+)?$/, "");
    const prev = this._config;
    this._config = {
      height: "560px", wall_height: 2.5, wall_mode: "half", show_path: true, show_furniture: true,
      show_obstacles: true, show_labels: true, show_summary: true, rooms: {}, furniture: {}, custom_furniture: [],
      rotation: null, title: null, ...config,
      vacuum_entity: config.vacuum_entity || `vacuum.${base}`,
      battery_entity: config.battery_entity || `sensor.${base}_battery_level`,
    };
    const wm = Math.max(0, WALL_MODES.findIndex((m) => m.key === this._config.wall_mode));
    if (!this._state) {
      this._state = { wallMode: wm, showPath: this._config.show_path, follow: false, scan: false, climate: false, top: false, selected: null };
    } else if (prev && prev.wall_mode !== this._config.wall_mode) this._state.wallMode = wm;
    if (!this.shadowRoot) return;
    // live re-configuration (card editor preview)
    this._applyHeight();
    this._areaCache = null;
    if (prev && prev.robot_color !== this._config.robot_color) this._dev = null;
    if (prev && prev.vacuum_entity !== this._config.vacuum_entity) this._loadAreaMapping();
    if (prev && prev.map_entity !== this._config.map_entity) { this._map = null; this._viewInit = false; this._scheduleMapRefresh(true); }
    else if (this._map && this._libs && this.renderer) { this._buildStatic(); this._buildPath(); this._buildScan(); this._updateLive(); }
    this._syncToolbar();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this._lang = (hass.locale && hass.locale.language || hass.language || "en").startsWith("de") ? "de" : "en";
    if (first) this._init();
    const cam = hass.states[this._config.map_entity];
    // refetch raw map when the map entity reports a new frame (state, frame id or robot position changed)
    const camKey = cam ? `${cam.state}|${cam.attributes.frame_id}|${JSON.stringify(cam.attributes.vacuum_position)}` : "";
    if (cam && camKey !== this._lastCamState) {
      this._lastCamState = camKey;
      this._scheduleMapRefresh();
    }
    this._updateLive();
    if (!this._map) this._renderSummary();
  }

  getCardSize() { return 8; }
  getGridOptions() { return { columns: "full", rows: 8, min_rows: 4 }; }

  t(k) { return (I18N[this._lang] || I18N.en)[k] || k; }

  connectedCallback() { this._visible = true; this._startLoop(); if (this._map) this._scheduleMapRefresh(); }
  disconnectedCallback() { this._visible = false; cancelAnimationFrame(this._raf); this._raf = null; clearTimeout(this._fetchTimer); }

  /* ---------- DOM */
  _init() {
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>${STYLE}</style>
      <ha-card>
        <div class="summary" role="list"></div>
        <div class="stage">
          <div class="sheet hidden"></div>
          <div class="canvas-host"></div>
          <div class="labels"></div>
          <div class="hud top-left">
            <div class="status">
              <ha-icon icon="mdi:robot-vacuum"></ha-icon>
              <div class="status-text"><div class="st-main"></div><div class="st-sub"></div></div>
            </div>
            <div class="vac-actions">
              <button data-act="start" title="${this.t("start")}"><ha-icon icon="mdi:play"></ha-icon></button>
              <button data-act="pause" title="${this.t("pause")}"><ha-icon icon="mdi:pause"></ha-icon></button>
              <button data-act="dock" title="${this.t("dock")}"><ha-icon icon="mdi:home-import-outline"></ha-icon></button>
            </div>
          </div>
          <div class="hud toolbar">
            <button data-tool="walls" title="${this.t("walls")}"><ha-icon></ha-icon></button>
            <button data-tool="top" title="${this.t("view")}"><ha-icon icon="mdi:axis-arrow"></ha-icon></button>
            <button data-tool="path" title="${this.t("path")}"><ha-icon icon="mdi:vector-polyline"></ha-icon></button>
            <button data-tool="climate" title="${this.t("climate")}"><ha-icon icon="mdi:thermometer"></ha-icon></button>
            <button data-tool="scan" title="${this.t("scan")}"><ha-icon icon="mdi:radar"></ha-icon></button>
            <button data-tool="follow" title="${this.t("follow")}"><ha-icon icon="mdi:crosshairs-gps"></ha-icon></button>
            <button data-tool="fit" title="${this.t("fit")}"><ha-icon icon="mdi:fit-to-screen-outline"></ha-icon></button>
          </div>
          <div class="panel hidden"></div>
          <div class="overlay">${this.t("loading")}</div>
        </div>
      </ha-card>`;
    this.$ = (s) => root.querySelector(s);
    this._applyHeight();
    root.querySelectorAll("[data-tool]").forEach((b) => b.addEventListener("click", () => this._tool(b.dataset.tool)));
    root.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => this._vacAction(b.dataset.act)));
    this._syncToolbar();
    this._setupSummaryScroll();
    this._loadAreaMapping();
    loadLibs()
      .then((libs) => { this._libs = libs; this._setupScene(); this._scheduleMapRefresh(true); })
      .catch((e) => this._showError(e));
  }
  _applyHeight() {
    const c = this.shadowRoot && this.$("ha-card");
    if (!c) return;
    c.style.height = this._config.height;
    this.$(".summary").classList.toggle("hidden", this._config.show_summary === false);
  }

  /* ---------- summary strip (horizontally scrollable tiles) */
  _setupSummaryScroll() {
    const s = this.$(".summary");
    // vertical wheel -> horizontal scroll, and drag-to-scroll with the mouse
    s.addEventListener("wheel", (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && s.scrollWidth > s.clientWidth) { s.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    let drag = null;
    s.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") drag = { x: e.clientX, l: s.scrollLeft, moved: false }; });
    window.addEventListener("pointermove", (e) => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) drag.moved = true; s.scrollLeft = drag.l - dx; });
    window.addEventListener("pointerup", () => { if (drag && drag.moved) { s._suppressClick = true; setTimeout(() => (s._suppressClick = false), 0); } drag = null; });
    this.$(".stage").addEventListener("pointerdown", (e) => { if (!e.target.closest(".sheet")) this._closeSheet(); });
  }
  _summaryTiles() {
    const cfg = this._config.summary;
    const list = Array.isArray(cfg) && cfg.length ? cfg : ["vacuum", "lights", "climate", "solar", "openings", "media", "weather", "persons"];
    return list.map((t) => (typeof t === "string" ? { type: t } : t));
  }
  _findEntity(re, test) {
    return Object.keys(this._hass.states).find((id) => re.test(id) && (!test || test(this._hass.states[id])));
  }
  _all() { return Object.entries(this._hass.states).map(([id, s]) => (s.entity_id ? s : { ...s, entity_id: id })); }
  _hiddenEntity(id) { const e = this._hass.entities && this._hass.entities[id]; return !!(e && (e.hidden || e.hidden_by || e.entity_category)); }
  _fmtPower(w) { return Math.abs(w) >= 1000 ? `${(w / 1000).toFixed(2)} kW` : `${Math.round(w)} W`; }
  _num(id) { const s = id && this._hass.states[id]; const v = s ? parseFloat(s.state) : NaN; return Number.isFinite(v) ? v : null; }
  _tileData(t) {
    const st = this._hass.states, L = (k) => this.t(k);
    const nameOf = (id) => (st[id] && st[id].attributes.friendly_name) || id;
    switch (t.type) {
      case "vacuum": {
        const vac = st[t.entity || this._config.vacuum_entity]; if (!vac) return null;
        const mode = robotMode(vac), ui = MODE_UI[mode];
        const room = this._map && this._currentRoom();
        const bat = vac.attributes.battery ?? vac.attributes.battery_level;
        const prog = vac.attributes.cleaning_progress;
        const cleaning = ["vacuum", "mop", "both"].includes(mode);
        return { icons: ui.icons, cls: `m-${mode}`, name: t.name || L("t_vacuum"), value: L("m_" + mode),
          sub: [cleaning && room ? room.name : null, bat != null ? `${Math.round(bat)} %` : null].filter(Boolean).join(" · "),
          progress: cleaning && prog != null ? prog : null, active: cleaning, tap: () => this._focusRobot() };
      }
      case "lights": {
        const on = this._all().filter((s) => s.entity_id.startsWith("light.") && s.state === "on" && !Array.isArray(s.attributes.entity_id) && !this._hiddenEntity(s.entity_id));
        const rooms = new Set();
        if (this._map) this._map.rooms.forEach((r) => { if (r._lightsOn) rooms.add(r.name); });
        return { icons: [on.length ? "mdi:lightbulb-group" : "mdi:lightbulb-group-off-outline"], cls: on.length ? "lit" : "",
          name: t.name || L("t_lights"), value: on.length ? `${on.length} ${L("on")}` : L("all_off"),
          sub: [...rooms].slice(0, 3).join(", "), active: on.length > 0, tap: () => this._openSheet("lights") };
      }
      case "climate": {
        const temps = [], hums = [];
        (this._map ? this._map.rooms : []).forEach((r) => { const c = this._roomClimate(r); if (c.temp != null) temps.push([c.temp, r.name]); if (c.hum != null) hums.push(c.hum); });
        const heating = this._all().filter((s) => s.entity_id.startsWith("climate.") && s.attributes.hvac_action === "heating").length;
        if (!temps.length && !heating) return null;
        const avg = temps.length ? temps.reduce((a, b) => a + b[0], 0) / temps.length : null;
        const hum = hums.length ? Math.round(hums.reduce((a, b) => a + b, 0) / hums.length) : null;
        const lo = temps.length ? temps.reduce((a, b) => (b[0] < a[0] ? b : a)) : null, hi = temps.length ? temps.reduce((a, b) => (b[0] > a[0] ? b : a)) : null;
        return { icons: [heating ? "mdi:radiator" : "mdi:home-thermometer-outline"], cls: heating ? "heat" : "", name: t.name || L("t_climate"),
          value: avg != null ? `${avg.toFixed(1)}°${hum != null ? ` · ${hum} %` : ""}` : "–",
          sub: heating ? `${heating} ${L("heating")}` : lo && hi && lo !== hi ? `${lo[0].toFixed(1)}–${hi[0].toFixed(1)}°` : "",
          active: this._state.climate, tap: () => { this._tool("climate"); this._renderSummary(); } };
      }
      case "solar": {
        const pid = t.entity || this._config.solar_power || this._findEntity(/^sensor\..*(solar|pv).*power$/, (s) => /W$/.test(s.attributes.unit_of_measurement || ""));
        if (!pid) return null;
        const bid = t.battery || this._config.solar_battery || this._findEntity(new RegExp(`^${escapeRe(pid.replace(/_(solar|pv).*$/, ""))}_battery$`), (s) => s.attributes.unit_of_measurement === "%");
        const gid = t.grid || this._config.grid_power || this._findEntity(new RegExp(`^${escapeRe(pid.replace(/_(solar|pv).*$/, ""))}_grid_power$`));
        const p = this._num(pid) ?? 0, b = this._num(bid), g = this._num(gid);
        const sub = [b != null ? `${L("battery")} ${Math.round(b)} %` : null, g != null ? `${L("grid")} ${this._fmtPower(g)}` : null].filter(Boolean).join(" · ");
        return { icons: [p > 5 ? "mdi:solar-power-variant" : "mdi:solar-panel"], cls: p > 5 ? "sun" : "", name: t.name || L("t_solar"),
          value: this._fmtPower(p), sub, active: p > 5, tap: () => this._moreInfo(pid) };
      }
      case "openings": {
        const open = this._all().filter((s) => s.entity_id.startsWith("binary_sensor.") && s.state === "on" && ["door", "window", "opening", "garage_door"].includes(s.attributes.device_class));
        return { icons: [open.length ? "mdi:door-open" : "mdi:door-closed-lock"], cls: open.length ? "warn" : "", name: t.name || L("t_openings"),
          value: open.length ? `${open.length} ${L("open")}` : L("all_closed"), sub: open.slice(0, 2).map((s) => nameOf(s.entity_id)).join(", "),
          active: open.length > 0, tap: () => this._openSheet("openings") };
      }
      case "media": {
        const playing = this._all().filter((s) => s.entity_id.startsWith("media_player.") && s.state === "playing" && !Array.isArray(s.attributes.entity_id));
        if (!playing.length && t.hide_empty !== false) return null;
        const first = playing[0];
        return { icons: ["mdi:play-circle-outline"], cls: "media", name: t.name || L("t_media"), value: `${playing.length} ${L("playing")}`,
          sub: first ? (first.attributes.media_title || nameOf(first.entity_id)) : "", active: true, tap: () => first && this._moreInfo(first.entity_id) };
      }
      case "weather": {
        const id = t.entity || this._config.weather_entity || this._findEntity(/^weather\./); if (!id) return null;
        const w = st[id];
        return { icons: [WEATHER_ICONS[w.state] || "mdi:weather-partly-cloudy"], name: t.name || L("t_weather"),
          value: w.attributes.temperature != null ? `${w.attributes.temperature}${w.attributes.temperature_unit || "°"}` : w.state,
          sub: this._hass.formatEntityState ? this._hass.formatEntityState(w) : w.state, tap: () => this._moreInfo(id) };
      }
      case "persons": {
        const ps = this._all().filter((s) => s.entity_id.startsWith("person.") && s.state !== "unknown");
        if (!ps.length) return null;
        const home = ps.filter((s) => s.state === "home");
        return { icons: [home.length ? "mdi:home-account" : "mdi:home-outline"], name: t.name || L("t_persons"), value: `${home.length}/${ps.length} ${L("home")}`,
          sub: home.map((s) => nameOf(s.entity_id)).join(", "), active: home.length > 0, tap: () => home[0] && this._moreInfo(home[0].entity_id) };
      }
      case "entity": {
        const s = st[t.entity]; if (!s) return null;
        return { icons: [t.icon || s.attributes.icon || "mdi:information-outline"], name: t.name || nameOf(t.entity),
          value: this._hass.formatEntityState ? this._hass.formatEntityState(s) : s.state, sub: t.sub || "", active: s.state === "on", tap: () => this._moreInfo(t.entity) };
      }
    }
    return null;
  }
  _renderSummary() {
    const host = this.$(".summary");
    if (!host || this._config.show_summary === false || !this._hass) return;
    const tiles = this._summaryTiles().map((t) => { try { return this._tileData(t); } catch (e) { return null; } }).filter(Boolean);
    this._tiles = tiles;
    const html = tiles.map((d, i) => `
      <button class="tile ${d.active ? "active" : ""} ${d.cls || ""}" data-i="${i}" role="listitem">
        <span class="t-ic">${d.icons.map((ic) => `<ha-icon icon="${ic}"></ha-icon>`).join("")}</span>
        <span class="t-tx"><span class="t-name">${escapeHtml(d.name)}</span><span class="t-val">${escapeHtml(d.value)}</span>${d.sub ? `<span class="t-sub">${escapeHtml(d.sub)}</span>` : ""}</span>
        ${d.progress != null ? `<span class="t-prog" style="--p:${Math.max(0, Math.min(100, d.progress))}%"></span>` : ""}
      </button>`).join("");
    if (host._html !== html) {
      host.innerHTML = html; host._html = html;
      host.querySelectorAll(".tile").forEach((b) => (b.onclick = () => { if (host._suppressClick) return; const d = this._tiles[+b.dataset.i]; d && d.tap && d.tap(); }));
    }
    if (this._sheet) this._renderSheet();
  }
  _openSheet(kind) { this._sheet = this._sheet === kind ? null : kind; this._renderSheet(); }
  _closeSheet() { if (this._sheet) { this._sheet = null; this._renderSheet(); } }
  _renderSheet() {
    const el = this.$(".sheet");
    if (!this._sheet) { el.classList.add("hidden"); el._sig = null; return; }
    const st = this._hass.states, L = (k) => this.t(k);
    let rows = [], title = "", action = "";
    if (this._sheet === "lights") {
      const on = this._all().filter((s) => s.entity_id.startsWith("light.") && s.state === "on" && !Array.isArray(s.attributes.entity_id) && !this._hiddenEntity(s.entity_id));
      title = `${L("t_lights")} · ${on.length} ${L("on")}`;
      rows = on.map((s) => ({ id: s.entity_id, name: s.attributes.friendly_name || s.entity_id, icon: "mdi:lightbulb-on", val: s.attributes.brightness ? `${Math.round(s.attributes.brightness / 2.55)} %` : "", toggle: true }));
      if (on.length) action = `<button class="sheet-act" data-alloff>${L("all_off")}</button>`;
    } else if (this._sheet === "openings") {
      const open = this._all().filter((s) => s.entity_id.startsWith("binary_sensor.") && s.state === "on" && ["door", "window", "opening", "garage_door"].includes(s.attributes.device_class));
      title = `${L("t_openings")} · ${open.length} ${L("open")}`;
      rows = open.map((s) => ({ id: s.entity_id, name: s.attributes.friendly_name || s.entity_id, icon: s.attributes.device_class === "window" ? "mdi:window-open-variant" : "mdi:door-open", val: "" }));
    }
    const sig = JSON.stringify([this._sheet, rows]);
    if (el._sig === sig) return;
    el._sig = sig;
    el.classList.remove("hidden");
    el.innerHTML = `<div class="sheet-head"><b>${escapeHtml(title)}</b>${action}<button class="close" data-close><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="sheet-list">${rows.length ? rows.map((r) => `<button class="sheet-row" data-id="${r.id}" ${r.toggle ? "data-toggle" : ""}><ha-icon icon="${r.icon}"></ha-icon><span>${escapeHtml(r.name)}</span><small>${r.val}</small>${r.toggle ? `<ha-icon class="pw" icon="mdi:power"></ha-icon>` : ""}</button>`).join("") : `<div class="muted">–</div>`}</div>`;
    el.querySelector("[data-close]").onclick = () => this._closeSheet();
    const all = el.querySelector("[data-alloff]");
    if (all) all.onclick = () => this._hass.callService("light", "turn_off", {}, { entity_id: rows.map((r) => r.id) });
    el.querySelectorAll(".sheet-row").forEach((b) => (b.onclick = (e) => {
      if (b.hasAttribute("data-toggle") && e.target.closest(".pw")) this._hass.callService("light", "toggle", {}, { entity_id: b.dataset.id });
      else this._moreInfo(b.dataset.id);
    }));
  }
  _showError(e) {
    console.error("dreame-3d-card", e);
    const o = this.$(".overlay"); o.textContent = `${this.t("error")}: ${e && e.message ? e.message : e}`; o.classList.remove("hidden");
  }

  /* ---------- three.js scene */
  _setupScene() {
    const { THREE, OrbitControls } = this._libs;
    const host = this.$(".canvas-host");
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
    camera.position.set(6, 12, 10);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minDistance = 0.6;
    controls.maxDistance = 40;
    controls.addEventListener("change", () => (this._dirty = true));
    controls.addEventListener("start", () => { this._camTween = null; if (this._state.follow) { this._state.follow = false; this._syncToolbar(); } });

    const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff4e5, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);

    const world = new THREE.Group(); // rotated like the Dreame app
    scene.add(world);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.ShadowMaterial({ opacity: 0.18 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.001;
    ground.receiveShadow = true;
    scene.add(ground);

    // soft reflection environment so metal / glass surfaces (robot cap, station) read correctly
    if (this._libs.RoomEnvironment) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new this._libs.RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    Object.assign(this, { renderer, scene, camera, controls, hemi, sun, world, ground });
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();

    const ro = new ResizeObserver(() => this._resize());
    ro.observe(host);
    this._resize();
    const el = renderer.domElement;
    el.addEventListener("pointerdown", (e) => { this._down = [e.clientX, e.clientY]; });
    // hover: pointer cursor + soft tint over linked objects (mouse only, one raycast per frame at most)
    el.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      this._hoverEv = e;
      if (!this._hoverRaf) this._hoverRaf = requestAnimationFrame(() => { this._hoverRaf = null; this._updateHover(this._hoverEv); });
    });
    el.addEventListener("pointerleave", () => { this._setHover(null); });
    el.addEventListener("pointerup", (e) => {
      if (!this._down) return;
      const moved = Math.hypot(e.clientX - this._down[0], e.clientY - this._down[1]);
      this._down = null;
      if (moved < 6) this._pick(e);
    });
    this._applyTheme(true);
    this._startLoop();
  }

  _resize() {
    if (!this.renderer) return;
    const host = this.$(".canvas-host");
    const w = host.clientWidth || 300, h = host.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._dirty = true;
  }

  _applyTheme(force) {
    const dark = !!(this._hass && this._hass.themes && this._hass.themes.darkMode);
    if (!force && dark === this._dark) return;
    this._dark = dark;
    if (!this.renderer) return;
    this.hemi.color.set(dark ? 0xb8c4ff : 0xffffff);
    this.hemi.groundColor.set(dark ? 0x22252b : 0x8a8f99);
    this.hemi.intensity = dark ? 0.75 : 1.6;
    this.sun.intensity = dark ? 0.9 : 2.2;
    this.ground.material.opacity = dark ? 0.35 : 0.18;
    if (this.scene.environment) this.scene.environmentIntensity = dark ? 0.35 : 0.45;
    if (this._mats) this._themeMaterials();
    this._dirty = true;
  }

  _materials() {
    const { THREE } = this._libs;
    if (this._mats) return this._mats;
    const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
    this._mats = {
      wall: M({ color: 0xf4f1ec }), wallTop: M({ color: 0x3a3d42, roughness: 0.6 }), wallExt: M({ color: 0xe9e4dc }),
      wood: M({ color: 0xb48a5e, roughness: 0.7 }), woodDark: M({ color: 0x6b4c34, roughness: 0.6 }),
      fabric: M({ color: 0x8c97a8, roughness: 1 }), fabricLight: M({ color: 0xe9edf2, roughness: 1 }),
      cushion: M({ color: 0x5f6b7d, roughness: 1 }), white: M({ color: 0xf7f7f7, roughness: 0.35 }),
      steel: M({ color: 0xc7ccd3, roughness: 0.3, metalness: 0.6 }), black: M({ color: 0x1d1f23, roughness: 0.4 }),
      robot: M({ color: 0xf2f3f5, roughness: 0.3 }), accent: M({ color: 0x3d8bfd, emissive: 0x3d8bfd, emissiveIntensity: 0.6 }),
      obstacle: M({ color: 0xff9f43, emissive: 0xff7a00, emissiveIntensity: 0.4 }),
      lamp: M({ color: 0xfff1d6, emissive: 0xffc46b, emissiveIntensity: 0 }),
    };
    this._themeMaterials();
    return this._mats;
  }
  _themeMaterials() {
    const m = this._mats, d = this._dark;
    m.wall.color.set(d ? 0x50555e : 0xf4f1ec);
    m.wallExt.color.set(d ? 0x454a52 : 0xe9e4dc);
    m.wallTop.color.set(d ? 0x16181b : 0x3a3d42);
    (this._floorMeshes || []).forEach((f) => this._paintFloor(f));
  }

  /* ---------- map loading */
  _scheduleMapRefresh(now) {
    if (!this._libs) return;
    const vac = this._hass.states[this._config.vacuum_entity];
    const active = vac && ["cleaning", "returning", "on"].includes(vac.state);
    const minGap = active ? 5000 : 60000;
    const since = Date.now() - (this._lastFetch || 0);
    clearTimeout(this._fetchTimer);
    const wait = now || !this._map ? 0 : Math.max(0, minGap - since);
    this._fetchTimer = setTimeout(() => this._refreshMap(), wait);
  }

  _fetchRaw() { return fetchRawMap(this._hass, this._config.map_entity); }

  async _refreshMap() {
    if (this._fetching) return;
    this._fetching = true;
    this._lastFetch = Date.now();
    const cam = this._hass.states[this._config.map_entity];
    if (!cam) { this._fetching = false; return this._showError(`${this._config.map_entity} not found`); }
    let raw = null;
    try { raw = await this._fetchRaw(); } catch (e) { console.warn("dreame-3d-card: raw map unavailable, using attributes", e); }
    try {
      const map = parseMap(raw, cam.attributes);
      if (!map.rooms.length) throw new Error("no rooms in map");
      const rebuild = !this._map || map.signature !== this._map.signature;
      this._map = map;
      if (rebuild) this._buildStatic();
      // drop only the live points the fetched path already covers (the integration updates its path less often than the robot position)
      if (this._livePts && this._livePts.length) {
        const segs = map.path, lastSeg = segs[segs.length - 1], end = lastSeg && lastSeg.pts[lastSeg.pts.length - 1];
        let cut = -1;
        if (end) this._livePts.forEach((p, i) => { if (Math.hypot(p[0] - end[0], p[1] - end[1]) < 150) cut = i; });
        if (cut >= 0) this._livePts = this._livePts.slice(cut + 1);
        else if (this._livePts.length > 4000) this._livePts = this._livePts.slice(-4000);
      }
      this._buildPath();
      this._buildScan();
      this.$(".overlay").classList.add("hidden");
      this._updateLive();
    } catch (e) { this._showError(e); }
    this._fetching = false;
    // keep polling: every 5 s while cleaning, every 60 s otherwise
    if (this.isConnected) this._scheduleMapRefresh();
  }

  /* ---------- static geometry */
  _clearGroup(g) {
    while (g.children.length) {
      const c = g.children.pop();
      c.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
  }

  _buildStatic() {
    const { THREE } = this._libs;
    const m = this._materials();
    const map = this._map;
    this._clearGroup(this.world);
    const rot = this._config.rotation != null ? this._config.rotation : map.rotation;
    this.world.rotation.y = (rot * Math.PI) / 180;

    // ---- floors
    this._floorMeshes = [];
    this._roomLights = {};
    map.rooms.forEach((r, i) => {
      const shape = new THREE.Shape(r.poly.map(([x, y]) => new THREE.Vector2(x * MM, y * MM)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: FLOOR_Y, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      mesh.userData = { room: r, tint: ROOM_TINTS[i % ROOM_TINTS.length] };
      this._paintFloor(mesh);
      this.world.add(mesh);
      this._floorMeshes.push(mesh);
      const pl = new THREE.PointLight(0xffc77a, 0, 7, 1.6);
      pl.position.set(r.cx * MM, 2.0, -r.cy * MM);
      this.world.add(pl);
      this._roomLights[r.id] = pl;
    });

    // ---- walls (unit height, scaled by wall mode)
    this._walls = [];
    this._lintels = [];
    const { pieces, lintels, diag } = buildWallPieces(map.rooms, map.doors);
    const wallMats = (ext) => [ext ? m.wallExt : m.wall, ext ? m.wallExt : m.wall, m.wallTop, m.wall, ext ? m.wallExt : m.wall, ext ? m.wallExt : m.wall];
    const addPiece = (p, isLintel) => {
      const t = (p.ext ? 0.16 : 0.09);
      const ea = p.extendA && !isLintel ? t / 2 : 0, eb = p.extendB && !isLintel ? t / 2 : 0;
      const a = p.a * MM - ea, b = p.b * MM + eb, len = b - a;
      if (len <= 0.01) return;
      const geo = new THREE.BoxGeometry(p.axis === "H" ? len : t, 1, p.axis === "H" ? t : len);
      geo.translate(0, 0.5, 0);
      const mesh = new THREE.Mesh(geo, wallMats(p.ext));
      mesh.castShadow = true; mesh.receiveShadow = true;
      const mid = (a + b) / 2;
      const off = p.ext ? (t / 2) * (p.n || 0) * MM * 1000 : 0; // push exterior walls outward
      if (p.axis === "H") mesh.position.set(mid, 0, -(p.c * MM + off));
      else mesh.position.set(p.c * MM + off, 0, -mid);
      mesh.userData.lintel = isLintel;
      this.world.add(mesh);
      (isLintel ? this._lintels : this._walls).push(mesh);
    };
    pieces.forEach((p) => addPiece(p, false));
    lintels.forEach((p) => addPiece(p, true));
    diag.forEach((w) => {
      const dx = (w.x1 - w.x0) * MM, dy = (w.y1 - w.y0) * MM, len = Math.hypot(dx, dy);
      const geo = new THREE.BoxGeometry(len, 1, 0.09); geo.translate(0, 0.5, 0);
      const mesh = new THREE.Mesh(geo, wallMats(w.ext));
      mesh.position.set((w.x0 + w.x1) / 2 * MM, 0, -(w.y0 + w.y1) / 2 * MM);
      mesh.rotation.y = Math.atan2(dy, dx);
      mesh.castShadow = true;
      this.world.add(mesh); this._walls.push(mesh);
    });
    // door thresholds
    map.doors.forEach((d) => {
      const len = Math.hypot(d.x1 - d.x0, d.y1 - d.y0) * MM;
      const geo = new THREE.BoxGeometry(len, 0.012, 0.1);
      const mesh = new THREE.Mesh(geo, m.woodDark);
      mesh.position.set((d.x0 + d.x1) / 2 * MM, FLOOR_Y + 0.006, -(d.y0 + d.y1) / 2 * MM);
      mesh.rotation.y = Math.atan2((d.y1 - d.y0), (d.x1 - d.x0));
      this.world.add(mesh);
    });
    this._wallH = this._targetWallH();
    this._applyWallHeight(this._wallH);

    // ---- furniture
    this._lamps = [];
    this._objects = {};
    this._hl = { hover: null, sel: null };
    if (this._config.show_furniture) {
      map.furniture.forEach((f) => this.world.add(this._makeFurniture(f)));
      // user-added pieces: custom_furniture: [{ kind, x, y, width, depth, angle, mirror, room }] (map mm)
      (this._config.custom_furniture || []).forEach((c) => {
        if (c == null || !Number.isFinite(+c.x) || !Number.isFinite(+c.y)) return;
        this.world.add(this._makeFurniture({ x: +c.x, y: +c.y, w: +c.width || 800, h: +c.depth || 600, angle: +c.angle || 0,
          mirror: c.mirror ? 1 : 0, kindOverride: c.kind || "generic", room: c.room, custom: true }));
      });
    }
    // ---- obstacles
    if (this._config.show_obstacles) map.obstacles.forEach((o) => {
      const g = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 12), m.obstacle);
      g.position.set(o.x * MM, FLOOR_Y + 0.06, -o.y * MM);
      g.castShadow = true;
      this.world.add(g);
    });
    // ---- dock
    this._dock = map.charger ? this._makeDock(map.charger) : null;
    if (this._dock) this.world.add(this._dock);
    // ---- robot
    this._robot = this._makeRobot();
    this.world.add(this._robot);
    this._robotTarget = null;
    this._robotPlaced = false;
    // ---- cleaning effects
    this._fx = this._makeFx();
    this.world.add(this._fx.group);
    // ---- path + scan containers
    this._pathGroup = new THREE.Group(); this.world.add(this._pathGroup);
    this._scanGroup = new THREE.Group(); this.world.add(this._scanGroup);

    this._buildLabels();
    if (this._state.selectedObj) this._applyHighlight();
    this._fitShadow();
    if (!this._viewInit) { this._fitView(); this._viewInit = true; }
    this._dirty = true;
  }

  _paintFloor(mesh) {
    const { THREE } = this._libs;
    const r = mesh.userData.room;
    const mat = mesh.material;
    const sel = this._state.selected === r.id;
    let color = new THREE.Color(mesh.userData.tint);
    if (this._state.climate) {
      const t = this._roomClimate(r).temp;
      color = t == null ? new THREE.Color(0x9aa0a8) : tempColor(THREE, t);
      mat.map = null;
    } else {
      const wood = /wood|holz/i.test(r.material || "");
      const kind = wood ? "wood" : [4, 6].includes(r.type) ? "tile" : "plain";
      mat.map = this._floorTexture(kind, r.direction);
      const base = new THREE.Color(wood ? 0xd9b48a : kind === "tile" ? 0xe6e8ea : 0xe4e0da);
      if (this._dark) base.multiplyScalar(0.55);
      color = base.lerp(color, wood ? 0.18 : 0.35);
    }
    mat.color.copy(color);
    mat.emissive.set(sel ? 0x3d8bfd : 0x000000);
    mat.emissiveIntensity = sel ? 0.35 : 0;
    mat.needsUpdate = true;
  }

  _floorTexture(kind, direction) {
    const { THREE } = this._libs;
    this._tex ||= {};
    const key = kind + direction;
    if (kind === "plain") return null;
    if (this._tex[key]) return this._tex[key];
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d");
    if (kind === "wood") {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, 512, 512);
      const rows = 8, h = 512 / rows;
      for (let i = 0; i < rows; i++) {
        let x = -((i * 137) % 400);
        while (x < 512) {
          const w = 260 + ((i * 53 + x) % 140);
          const l = 225 + ((i * 31 + Math.abs(x)) % 30);
          g.fillStyle = `rgb(${l},${l - 6},${l - 14})`;
          g.fillRect(x + 1, i * h + 1, w - 2, h - 2);
          g.strokeStyle = "rgba(0,0,0,0.05)";
          for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x, i * h + 6 + k * 14); g.lineTo(x + w, i * h + 9 + k * 14); g.stroke(); }
          x += w;
        }
      }
    } else {
      g.fillStyle = "#f2f2f2"; g.fillRect(0, 0, 512, 512);
      g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 3;
      for (let i = 0; i <= 512; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(kind === "wood" ? 0.5 : 1.25, kind === "wood" ? 0.5 : 1.25);
    if (kind === "wood" && /vert/i.test(direction || "")) { tex.center.set(0.5, 0.5); tex.rotation = Math.PI / 2; }
    tex.anisotropy = 4;
    return (this._tex[key] = tex);
  }

  _targetWallH() {
    const full = this._config.wall_height;
    return [full, Math.min(1.2, full), 0.12][this._state.wallMode];
  }
  _applyWallHeight(h) {
    (this._walls || []).forEach((w) => { w.scale.y = h; });
    const lh = Math.max(0.001, h - DOOR_TOP);
    (this._lintels || []).forEach((l) => { l.visible = h > DOOR_TOP + 0.02; l.scale.y = lh; l.position.y = DOOR_TOP; });
  }

  _fitShadow() {
    const { THREE } = this._libs;
    const box = new THREE.Box3().setFromObject(this.world);
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.z) * 0.75 + 1;
    const sh = this.sun.shadow.camera;
    sh.left = -r; sh.right = r; sh.top = r; sh.bottom = -r; sh.near = 0.5; sh.far = r * 4 + 20;
    sh.updateProjectionMatrix();
    this.sun.position.set(c.x - r * 0.6, r * 1.6 + 6, c.z + r * 0.9);
    this.sun.target.position.copy(c);
    this._bounds = { c, s };
  }

  _fitView(top = this._state.top) {
    if (!this._bounds) return;
    const { c, s } = this._bounds;
    const size = Math.max(s.x, s.z);
    const dist = size / (2 * Math.tan((this.camera.fov * Math.PI) / 360)) * (this.camera.aspect < 1 ? 1.35 / this.camera.aspect : 1.1);
    this.controls.target.copy(c);
    if (top) this.camera.position.set(c.x, c.y + dist, c.z + 0.01);
    else this.camera.position.set(c.x + dist * 0.12, c.y + dist * 0.85, c.z + dist * 0.6);
    this.controls.update();
    this._dirty = true;
  }

  /* ---------- furniture models (local: x = width, z = depth, back at -z) */
  _makeFurniture(f0) {
    const { THREE } = this._libs;
    const m = this._mats;
    const g = new THREE.Group();
    // per-piece overrides from config.furniture["<x>,<y>"]: { kind, mirror, rotate, hidden }
    const ov = (this._config.furniture || {})[furnitureKey(f0)] || {};
    if (ov.hidden) return g;
    const f = { ...f0, angle: (f0.angle || 0) + (Number(ov.rotate) || 0) };
    if (ov.mirror != null) f.mirror = ov.mirror ? 1 : 0;
    if (ov.kind) f.kindOverride = ov.kind;
    if (ov.width) f.w = +ov.width; if (ov.depth) f.h = +ov.depth;
    const swap = Math.round(((f.angle % 180) + 180) % 180) === 90;
    const W = (swap ? f.h : f.w) * MM, D = (swap ? f.w : f.h) * MM;
    const shape = ov.shape && ov.shape !== "auto" ? ov.shape : null;          // rect | round | oval
    const HT = (def) => (Number(ov.height) > 0 ? Number(ov.height) : def);      // object height in m
    const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y + h / 2, z); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh;
    };
    const cyl = (r, h, mat, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), mat);
      mesh.position.set(x, y + h / 2, z); mesh.castShadow = true; g.add(mesh); return mesh;
    };
    const legs = (w, d, h, inset, mat) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => cyl(0.022, h, mat, sx * (w / 2 - inset), 0, sz * (d / 2 - inset)));
    const kind = furnitureKind(f);
    switch (kind) {
      case "bed": {
        box(W, 0.28, D, m.wood);
        box(W - 0.06, 0.2, D - 0.12, m.fabricLight, 0, 0.28, 0.03);
        box(W - 0.04, 0.06, D * 0.62, m.fabric, 0, 0.47, D * 0.17);
        const n = W > 1.3 ? 2 : 1;
        for (let i = 0; i < n; i++) box(n === 2 ? W * 0.38 : W * 0.6, 0.12, 0.32, m.white, n === 2 ? (i ? 1 : -1) * W * 0.23 : 0, 0.48, -D / 2 + 0.3);
        box(W, 0.95, 0.08, m.woodDark, 0, 0, -D / 2 + 0.04);
        break;
      }
      case "nightstand": {
        box(W * 0.9, 0.5, D * 0.9, m.wood);
        box(W * 0.8, 0.005, 0.005, m.woodDark, 0, 0.32, D * 0.45);
        cyl(0.04, 0.22, m.steel, 0, 0.5, 0);
        const shadeMat = m.lamp.clone(); shadeMat.side = THREE.DoubleSide;
        const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.14, 20, 1, true), shadeMat);
        shade.position.set(0, 0.79, 0); g.add(shade);
        this._addLamp(g, shade, f, ov, 0.79);
        break;
      }
      case "dining": {
        const tw = Math.max(0.6, W - 0.5), td = Math.max(0.6, D - 0.5), th = HT(0.75) - 0.03;
        this._tableTop(g, box, cyl, legs, tw, td, th, shape, m.wood, m.woodDark);
        if (shape === "round" || shape === "oval") {
          const n = Math.max(3, Math.round((Math.PI * (tw + td) / 2) / 0.6));
          for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = this._chair(0, 0); c.position.set(Math.cos(a) * (tw / 2 + 0.12), 0, Math.sin(a) * (td / 2 + 0.12)); c.rotation.y = -a + Math.PI / 2; g.add(c); }
        } else {
          const per = Math.max(1, Math.floor(tw / 0.55));
          for (let i = 0; i < per; i++) {
            const x = -tw / 2 + (tw / per) * (i + 0.5);
            [-1, 1].forEach((s) => { const c = this._chair(s * (td / 2 + 0.12), x); g.add(c); });
          }
        }
        break;
      }
      case "table": case "desk": {
        this._tableTop(g, box, cyl, legs, W, D, HT(0.75) - 0.03, shape, m.wood, m.black);
        if (kind === "desk") { box(0.5, 0.3, 0.02, m.black, 0, HT(0.75) + 0.15, -D / 2 + 0.1); }
        break;
      }
      case "coffee": {
        this._tableTop(g, box, cyl, legs, W * 0.95, D * 0.95, HT(0.42) - 0.04, shape, m.woodDark, m.black, 0.04);
        break;
      }
      case "lsofa": case "sofa": {
        // Grey corner sofa modelled on the owner's couch: quilted seat, chaise (ottoman) without a backrest at the front,
        // block armrest, tall back with a row of headrest cushions, lumbar pillows, angled chrome legs.
        // Raised so the robot can clean underneath (config sofa_clearance in m, default 0.13).
        const T = this._libs.THREE;
        m.sofa ||= new T.MeshStandardMaterial({ color: 0x5d5e62, roughness: 1 });
        m.sofaTuft ||= new T.MeshStandardMaterial({ color: 0x66676b, roughness: 1 });
        m.sofaPillow ||= new T.MeshStandardMaterial({ color: 0x595a5e, roughness: 1 });
        const chrome = this._deviceMats().chrome;
        const LEG = Number(this._config.sofa_clearance ?? 0.13);
        const BASE = 0.2, TUFT = 0.07, SEAT = LEG + BASE, BACK_D = 0.24, BACK_H = 0.34, HEAD_H = 0.15, ARM_W = 0.24, ARM_H = 0.17;
        const side = f.mirror ? -1 : 1;                               // chaise side (local x sign)
        const isL = kind === "lsofa" && D > 1.25;
        const sd = isL ? Math.min(1.0, D * 0.55) : D;                  // depth of the main seat
        const cw = isL ? Math.min(1.1, W * 0.38) : 0;                  // chaise width
        const zBack = -D / 2, zFront = zBack + sd;
        const rb = (w, h, d, r, mat, x, y, z, bev) => { const mm = this._roundedBox(w, h, d, r, mat, bev); mm.position.set(x, y, z); g.add(mm); return mm; };
        // seat bases
        const mainX0 = isL ? (side > 0 ? -W / 2 : -W / 2 + cw) : -W / 2, mainX1 = isL ? (side > 0 ? W / 2 - cw : W / 2) : W / 2;
        rb(mainX1 - mainX0, BASE, sd, 0.09, m.sofa, (mainX0 + mainX1) / 2, LEG, zBack + sd / 2, 0.045);
        const chX0 = side > 0 ? W / 2 - cw : -W / 2, chX1 = chX0 + cw;
        if (isL) rb(cw, BASE, D, 0.09, m.sofa, (chX0 + chX1) / 2, LEG, 0, 0.045);
        // quilted cushion grid on top of the seats
        const tufts = (x0, x1, z0, z1) => {
          const nx = Math.max(1, Math.round((x1 - x0) / 0.48)), nz = Math.max(1, Math.round((z1 - z0) / 0.4));
          const cwid = (x1 - x0) / nx, cdep = (z1 - z0) / nz;
          for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++)
            rb(cwid - 0.01, TUFT + 0.015, cdep - 0.01, 0.08, m.sofaTuft, x0 + cwid * (i + 0.5), SEAT - 0.012, z0 + cdep * (k + 0.5), 0.034);
        };
        const armX = side > 0 ? -W / 2 : W / 2;                         // armrest on the end opposite the chaise
        const seatX0 = side > 0 ? mainX0 + ARM_W : mainX0, seatX1 = side > 0 ? mainX1 : mainX1 - ARM_W;
        tufts(seatX0, seatX1, zBack + BACK_D, zFront);
        if (isL) tufts(chX0, chX1, zBack + BACK_D, D / 2);
        // block armrest (full seat depth) and a short back-corner block on the chaise side
        rb(ARM_W, BASE + TUFT + ARM_H, sd, 0.1, m.sofa, armX - Math.sign(armX) * ARM_W / 2, LEG, zBack + sd / 2, 0.07);
        const cornerX = side > 0 ? W / 2 - ARM_W / 2 : -W / 2 + ARM_W / 2;
        rb(ARM_W, BASE + TUFT + ARM_H * 0.8, Math.min(0.7, sd * 0.7), 0.1, m.sofa, cornerX, LEG, zBack + Math.min(0.7, sd * 0.7) / 2, 0.07);
        // backrest along the whole back and the row of headrest cushions
        const bx0 = side > 0 ? -W / 2 + ARM_W : -W / 2 + ARM_W, bx1 = W / 2 - ARM_W;
        rb(bx1 - bx0, BASE + TUFT + BACK_H, BACK_D, 0.1, m.sofa, (bx0 + bx1) / 2, LEG, zBack + BACK_D / 2, 0.08);
        const nHead = Math.max(2, Math.round((bx1 - bx0) / 0.36)), hw = (bx1 - bx0) / nHead;
        for (let i = 0; i < nHead; i++) rb(hw - 0.008, HEAD_H, BACK_D * 0.85, 0.09, m.sofaTuft, bx0 + hw * (i + 0.5), SEAT + TUFT + BACK_H - 0.035, zBack + BACK_D * 0.45, 0.06);
        // lumbar pillows leaning against the back
        const nP = Math.max(1, Math.round((seatX1 - seatX0 + (isL ? cw : 0)) / 0.9));
        const px0 = Math.min(seatX0, isL ? chX0 : seatX0), px1 = Math.max(seatX1, isL ? chX1 : seatX1);
        for (let i = 0; i < nP; i++) {
          const pl = new T.Mesh(new T.CapsuleGeometry(0.075, 0.32, 6, 16), m.sofaPillow);
          pl.rotation.z = Math.PI / 2; pl.rotation.x = -0.35; pl.castShadow = true;
          pl.position.set(px0 + ((px1 - px0) / nP) * (i + 0.5), SEAT + TUFT + 0.1, zBack + BACK_D + 0.08);
          g.add(pl);
        }
        // angled chrome legs (splayed outwards) at the corners of every seat block
        const legAt = (x, z, sx, sz) => {
          const l = new T.Mesh(new T.CylinderGeometry(0.012, 0.007, LEG / Math.cos(0.32), 10), chrome);
          l.position.set(x + sx * 0.02, LEG / 2, z + sz * 0.02); l.rotation.z = -sx * 0.32; l.rotation.x = sz * 0.32; l.castShadow = true; g.add(l);
        };
        const corners = (x0, x1, z0, z1) => [[x0 + 0.08, z0 + 0.08, -1, -1], [x1 - 0.08, z0 + 0.08, 1, -1], [x0 + 0.08, z1 - 0.08, -1, 1], [x1 - 0.08, z1 - 0.08, 1, 1]].forEach(([x, z, a, b]) => legAt(x, z, a, b));
        corners(mainX0, mainX1, zBack, zFront);
        if (isL) corners(chX0, chX1, zFront - 0.1, D / 2);
        break;
      }
      case "fridge": {
        // black side-by-side fridge with water/ice dispenser in the left door
        const T = this._libs.THREE;
        m.fridge ||= new T.MeshStandardMaterial({ color: 0x17181b, roughness: 0.32, metalness: 0.45 });
        m.display ||= new T.MeshStandardMaterial({ color: 0xcfe9ff, emissive: 0x9fd4ff, emissiveIntensity: 0.9 });
        const fw = W * 0.97, fd = D * 0.95, fh = 1.78, fz = fd / 2;
        box(fw, fh, fd, m.fridge);
        box(0.006, fh - 0.03, 0.004, m.black, -fw * 0.02, 0.015, fz + 0.001);           // door gap
        box(fw - 0.01, 0.004, 0.004, m.black, 0, fh - 0.012, fz + 0.001);                // top edge
        const dx = -fw * 0.27;
        box(0.23, 0.32, 0.012, m.gloss || m.black, dx, 1.0, fz + 0.004);                // dispenser niche
        box(0.2, 0.05, 0.003, m.black, dx, 1.26, fz + 0.011);                             // control strip
        [-0.06, 0, 0.06].forEach((o) => box(0.022, 0.012, 0.002, m.display, dx + o, 1.278, fz + 0.0125));
        box(0.03, 0.11, 0.03, m.steel, dx + 0.03, 1.08, fz + 0.004);                       // lever
        box(0.07, 0.03, 0.03, m.steel, dx - 0.04, 1.15, fz + 0.004);                       // spout
        box(0.2, 0.012, 0.05, m.black, dx, 1.0, fz + 0.02);                               // drip tray
        break;
      }
      case "wardrobe": { box(W, 2.0, D, m.white); box(0.005, 1.9, 0.005, m.steel, 0, 0.05, D / 2); break; }
      case "toilet": { box(W * 0.6, 0.4, D * 0.45, m.white, 0, 0, -D * 0.25); cyl(Math.min(W, D) * 0.28, 0.4, m.white, 0, 0, D * 0.1); break; }
      case "tub": { box(W, 0.55, D, m.white); box(W - 0.12, 0.02, D - 0.12, m.steel, 0, 0.54, 0); break; }
      case "washer": { box(W, 0.85, D, m.white); const door = cyl(0.17, 0.02, m.steel, 0, 0.35, D / 2); door.rotation.x = Math.PI / 2; break; }
      case "tv": { box(W, 0.45, D, m.woodDark); box(W * 0.8, 0.6, 0.04, m.black, 0, 0.5, 0); break; }
      case "chair": { g.add(this._chair(0, 0)); break; }
      default: box(W, 0.6, D, m.fabric);
    }
    // colour overrides: color = main surfaces, accent = legs / frame
    const toHex = (c) => (Array.isArray(c) ? (c[0] << 16) | (c[1] << 8) | c[2] : typeof c === "string" ? parseInt(c.replace("#", ""), 16) : null);
    const main = toHex(ov.color), acc = toHex(ov.accent);
    if (main != null || acc != null) {
      const MAIN = [m.wood, m.woodDark, m.fabric, m.fabricLight, m.cushion, m.white, m.sofa, m.sofaTuft, m.sofaPillow, m.fridge].filter(Boolean);
      const ACC = [m.black, m.steel, m.woodDark].filter(Boolean);
      const cache = new Map();
      g.traverse((o) => {
        if (!o.isMesh) return;
        const isAcc = acc != null && ACC.includes(o.material) && (main == null || o.material !== m.woodDark || o.userData.leg);
        const isMain = main != null && MAIN.includes(o.material) && !isAcc;
        const col = isAcc ? acc : isMain ? main : null;
        if (col == null) return;
        const key = o.material.uuid + col;
        if (!cache.has(key)) { const c = o.material.clone(); c.color.setHex(col); if (c.map) c.map = null; cache.set(key, c); }
        o.material = cache.get(key);
      });
    }
    // linked entities (light / any) make the object tappable
    const ents = [ov.light, ...(Array.isArray(ov.entities) ? ov.entities : ov.entities ? [ov.entities] : [])].filter(Boolean);
    if (ents.length) {
      const key = f.custom ? `custom:${f.x},${f.y}` : furnitureKey(f0);
      (this._objects ||= {})[key] = { key, name: ov.name || f.name || this._kindLabel(kind), kind, entities: [...new Set(ents)], room: f.room, group: g, W, D };
      g.traverse((o) => { if (o.isMesh) o.userData.objKey = key; });
    }
    if (ov.light && kind !== "nightstand") {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), m.lamp.clone());
      bulb.position.set(0, 1.0, 0); g.add(bulb);
      this._addLamp(g, bulb, f, ov, 1.0);
    }
    g.position.set(f.x * MM, FLOOR_Y, -f.y * MM);
    g.rotation.y = ((f.angle || 0) * Math.PI) / 180;
    return g;
  }
  /* Table top in rect / round / oval with legs (round: 3 splayed legs, oval: 4 inset legs). */
  _tableTop(g, box, cyl, legs, w, d, h, shape, topMat, legMat, thick = 0.035) {
    const { THREE } = this._libs;
    if (shape === "round" || shape === "oval") {
      const r = shape === "round" ? Math.min(w, d) / 2 : w / 2;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, thick, 64), topMat);
      top.scale.z = shape === "round" ? 1 : d / w; top.position.y = h + thick / 2; top.castShadow = top.receiveShadow = true; g.add(top);
      const n = shape === "round" ? 3 : 4;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (n === 4 ? Math.PI / 4 : Math.PI / 2);
        const l = cyl(0.018, h, legMat, Math.cos(a) * r * 0.62, 0, Math.sin(a) * r * 0.62 * top.scale.z); l.userData.leg = true;
      }
    } else {
      box(w, thick, d, topMat, 0, h, 0);
      legs(w, d, h, 0.06, legMat);
      g.children.slice(-4).forEach((o) => (o.userData.leg = true));
    }
  }
  _kindLabel(kind) {
    const de = this._lang === "de";
    const L = { bed: de ? "Bett" : "Bed", nightstand: de ? "Nachttisch" : "Nightstand", dining: de ? "Esstisch" : "Dining table", table: de ? "Tisch" : "Table",
      desk: de ? "Schreibtisch" : "Desk", coffee: de ? "Couchtisch" : "Coffee table", sofa: "Sofa", lsofa: de ? "Ecksofa" : "Corner sofa", fridge: de ? "Kühlschrank" : "Fridge",
      wardrobe: de ? "Schrank" : "Wardrobe", toilet: "WC", tub: de ? "Badewanne" : "Bathtub", washer: de ? "Waschmaschine" : "Washer", tv: "TV", chair: de ? "Stuhl" : "Chair" };
    return L[kind] || (de ? "Objekt" : "Object");
  }
  /* A lamp on a furniture piece. With config.furniture["<key>"].light it follows that light entity (on/off, brightness,
     colour) and tapping it toggles the light; otherwise it follows the room's lights. */
  _addLamp(g, mesh, f, ov, y) {
    const { THREE } = this._libs;
    const lamp = { mesh, room: f.room, light: ov.light || null, pl: null };
    mesh.userData.isLamp = true;
    if (lamp.light) {
      const pl = new THREE.PointLight(0xffc77a, 0, 2.6, 1.8);
      pl.position.set(0, y + 0.05, 0); g.add(pl); lamp.pl = pl;
      mesh.userData.lightEntity = lamp.light;
      g.traverse((o) => { if (o.isMesh) o.userData.lightEntity = lamp.light; });
    }
    this._lamps.push(lamp);
  }
  _chair(z, x) {
    const { THREE } = this._libs; const m = this._mats; const g = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), m.fabricLight); seat.position.y = 0.45; seat.castShadow = true; g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.03), m.fabricLight); back.position.set(0, 0.68, z > 0 ? 0.2 : -0.2); back.castShadow = true; g.add(back);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45, 8), m.black); l.position.set(a * 0.18, 0.225, b * 0.18); g.add(l); });
    g.position.set(x, 0, z);
    return g;
  }

  /* Device look modelled on the owner's Dreame X60 Pro Ultra Complete:
     matte black robot with ribbed side band, chrome LDS cap with blue light ring,
     dark ribbed-glass station with a brass edge strip. robot_color: "light" gives a white variant. */
  _deviceMats() {
    const { THREE } = this._libs;
    if (this._dev) return this._dev;
    const light = this._config.robot_color === "light";
    const S = (o) => new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1, ...o });
    const stripes = (w, base, line, rep, rot) => {
      const c = document.createElement("canvas"); c.width = w; c.height = 4;
      const g = c.getContext("2d"); g.fillStyle = base; g.fillRect(0, 0, w, 4); g.fillStyle = line; g.fillRect(0, 0, 1, 4);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      t.repeat.set(rep, 1); if (rot) { t.rotation = rot; }
      return t;
    };
    const body = light ? 0xeef0f2 : 0x1c1d20;
    return (this._dev = {
      shell: S({ color: body, roughness: 0.55, metalness: 0.12 }),
      band: S({ color: 0xffffff, map: stripes(6, light ? "#dfe2e6" : "#1a1b1e", light ? "#c4c8ce" : "#34363b", 140), roughness: 0.6, metalness: 0.2 }),
      chrome: S({ color: 0xd0d3d8, roughness: 0.22, metalness: 1 }),
      glass: S({ color: 0xffffff, map: stripes(5, light ? "#e9ebee" : "#2a2d32", light ? "#d5d8dc" : "#3d4147", 200), roughness: 0.2, metalness: 0.5 }),
      glassSide: S({ color: 0xffffff, map: stripes(5, light ? "#e2e4e7" : "#232529", light ? "#cfd2d6" : "#33363b", 200), roughness: 0.25, metalness: 0.45 }),
      brass: S({ color: 0xc19a5b, roughness: 0.3, metalness: 1 }),
      inner: S({ color: 0x0b0c0e, roughness: 0.7, metalness: 0.1 }),
      gloss: S({ color: 0x0c0d0f, roughness: 0.08, metalness: 0.2 }),
      rubber: S({ color: 0x141517, roughness: 0.9, metalness: 0 }),
      bristle: S({ color: 0xa9aeb5, roughness: 0.6, metalness: 0.3 }),
      mop: S({ color: 0x2a2c30, roughness: 1, metalness: 0 }),
      mopRim: S({ color: 0xe3e6ea, roughness: 1, metalness: 0 }),
      logo: S({ color: 0xc19a5b, roughness: 0.35, metalness: 0.9 }),
      led: new THREE.MeshStandardMaterial({ color: 0xbfc6cf, emissive: 0xbfc6cf, emissiveIntensity: 0.6 }),
      ring: new THREE.MeshStandardMaterial({ color: 0x2f9bff, emissive: 0x2f9bff, emissiveIntensity: 1.6 }),
      cam: new THREE.MeshStandardMaterial({ color: 0x2f7cf6, emissive: 0x2f7cf6, emissiveIntensity: 0.9 }),
    });
  }
  _roundedBox(w, h, d, r, mat, bevel) {
    const { THREE } = this._libs;
    const soft = bevel != null;
    const bv = soft ? Math.max(0.001, Math.min(bevel, h / 2 - 0.001, w / 2 - 0.004, d / 2 - 0.004)) : Math.min(0.006, r * 0.5);
    const x = w / 2 - bv, z = d / 2 - bv, rr = Math.max(0.001, Math.min(r, x, z) - 0.001);
    const s = new THREE.Shape();
    s.moveTo(-x + rr, -z); s.lineTo(x - rr, -z); s.quadraticCurveTo(x, -z, x, -z + rr);
    s.lineTo(x, z - rr); s.quadraticCurveTo(x, z, x - rr, z); s.lineTo(-x + rr, z);
    s.quadraticCurveTo(-x, z, -x, z - rr); s.lineTo(-x, -z + rr); s.quadraticCurveTo(-x, -z, -x + rr, -z);
    const geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0005, h - 2 * bv), bevelEnabled: true, bevelSize: bv, bevelThickness: bv, bevelSegments: soft ? 5 : 2, curveSegments: soft ? 10 : 4 });
    if (soft) smoothNormals(geo);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, bv, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }

  /* Base station. Local frame: +x = opening (charger angle direction), +z = right when facing out.
     The robot docks rear-first with its centre on the charger point. */
  _makeDock(c) {
    const { THREE } = this._libs; const d = this._deviceMats(); const g = new THREE.Group();
    const W = 0.46, BACK = -0.33, FRONT = 0.13, H = 0.58, CAV = 0.135, D = FRONT - BACK, MID = (FRONT + BACK) / 2, PLATE = 0.014;
    const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); g.add(mesh); return mesh; };
    const bx = (w, h, dd, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), mat); m.castShadow = true; m.receiveShadow = true; return m; };
    // wide base plate / ramp the robot drives onto, with grip ribs
    add(this._roundedBox(D + 0.24, PLATE, W + 0.02, 0.025, d.rubber), MID + 0.12, 0, 0);
    for (let i = 0; i < 9; i++) add(bx(0.006, 0.003, W - 0.08, d.inner), FRONT + 0.02 + i * 0.022, PLATE, 0);
    const lip = add(bx(0.05, 0.01, W, d.rubber), FRONT + 0.25, 0.004, 0); lip.rotation.z = 0.18;
    // docking cavity: dark interior, side cheeks, round wash plate
    add(bx(0.03, CAV, W - 0.04, d.inner), BACK + 0.015, PLATE + CAV / 2, 0);
    [-1, 1].forEach((s) => add(this._roundedBox(D, CAV, 0.02, 0.006, d.glassSide), MID, PLATE, s * (W / 2 - 0.01)));
    const plate = add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.004, 48), d.inner), BACK + 0.19, PLATE + 0.002, 0);
    const plateRing = add(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.003, 6, 48), d.gloss), BACK + 0.19, PLATE + 0.004, 0); plateRing.rotation.x = Math.PI / 2;
    // tower in dark ribbed glass, crisp edges
    const TH = H - CAV - PLATE;
    add(this._roundedBox(D, TH, W, 0.008, d.glassSide), MID, PLATE + CAV, 0);
    // front panels (upper and lower) with a fine groove between them
    const front = (y0, h) => add(bx(0.004, h, W - 0.012, d.glass), FRONT + 0.002, y0 + h / 2, 0);
    const split = PLATE + CAV + TH * 0.4;
    front(PLATE + CAV + 0.004, split - (PLATE + CAV) - 0.006);
    front(split + 0.002, H - split - 0.008);
    add(bx(0.006, 0.003, W - 0.01, d.inner), FRONT + 0.003, split, 0);
    // brass edge strip on the front corner that is on the right when you look at the station
    add(bx(0.008, TH - 0.006, 0.006, d.brass), FRONT - 0.002, PLATE + CAV + TH / 2, -(W / 2 - 0.002));
    // small chevron status light at the bottom of the front panel
    const led = d.led.clone();
    [-1, 1].forEach((s) => { const v = add(bx(0.003, 0.0025, 0.016, led), FRONT + 0.005, PLATE + CAV + 0.022, s * 0.0065); v.rotation.x = s * 0.6; });
    // bubbles shown while the mop pads are washed
    const bubbles = new THREE.Group(); g.add(bubbles);
    const bMat = new THREE.MeshStandardMaterial({ color: 0xe8f6ff, roughness: 0.1, transparent: true, opacity: 0.7, depthWrite: false });
    const bGeo = new THREE.SphereGeometry(0.009, 10, 8);
    for (let i = 0; i < 18; i++) { const b = new THREE.Mesh(bGeo, bMat); b.visible = false; b.userData = { t: Math.random() }; bubbles.add(b); }
    // ---- station activity effects (all hidden until needed)
    const PX = BACK + 0.19, PY = PLATE + 0.004;
    const canvasTex = (w, h, draw) => { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; draw(cv.getContext("2d"), w, h); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const soft = canvasTex(64, 64, (x, w) => { const gr = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = gr; x.fillRect(0, 0, w, w); });
    // washing: water swirl on the wash plate
    const swirlTex = canvasTex(256, 256, (x, w) => {
      x.translate(w / 2, w / 2); x.lineCap = "round";
      for (let arm = 0; arm < 4; arm++) { x.beginPath(); for (let t = 0; t < 1; t += 0.01) { const r = t * w * 0.48, a = arm * Math.PI / 2 + t * 5.5; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.strokeStyle = "rgba(140,200,255,0.9)"; x.lineWidth = 7; x.stroke(); }
    });
    const swirl = new THREE.Mesh(new THREE.CircleGeometry(0.14, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: swirlTex, transparent: true, opacity: 0, depthWrite: false }));
    swirl.position.set(PX, PY + 0.004, 0); swirl.visible = false; g.add(swirl);
    // puffs (steam / warm air / dust) and droplets as sprites
    const mkSprites = (n, color) => Array.from({ length: n }, (_, i) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color, transparent: true, opacity: 0, depthWrite: false }));
      sp.visible = false; sp.userData.t = i / n; sp.userData.seed = Math.random(); g.add(sp); return sp;
    });
    const steam = mkSprites(10, 0xf4f8ff), heat = mkSprites(8, 0xffa04a), dust = mkSprites(26, 0x8f7f6c), drops = mkSprites(10, 0x5fb3ff);
    // drying: warm light in the bay + progress arc on the front panel
    const warm = new THREE.PointLight(0xff9a3c, 0, 0.9, 2); warm.position.set(PX, PLATE + 0.07, 0); g.add(warm);
    const arcMat = new THREE.MeshBasicMaterial({ color: 0xffa53d, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
    const arcBg = new THREE.Mesh(new THREE.RingGeometry(0.034, 0.04, 48), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    arcBg.rotation.y = Math.PI / 2; arcBg.position.set(FRONT + 0.008, PLATE + CAV + TH * 0.66, 0); arcBg.visible = false; g.add(arcBg);
    const arc = new THREE.Mesh(new THREE.RingGeometry(0.034, 0.04, 48, 1, Math.PI / 2, 0.001), arcMat);
    arc.rotation.y = Math.PI / 2; arc.position.copy(arcBg.position).x += 0.001; arc.visible = false; g.add(arc);
    // charging: pulse ring on the base plate
    const pulse = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.19, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0, depthWrite: false }));
    pulse.position.set(PX, PLATE + 0.003, 0); pulse.visible = false; g.add(pulse);
    // robot coming home: guide chevrons sliding up the ramp
    const chevMat = new THREE.MeshBasicMaterial({ color: 0x4da3ff, transparent: true, opacity: 0, depthWrite: false });
    const chevrons = [0, 1, 2].map((i) => {
      const cg = new THREE.Group();
      [-1, 1].forEach((sd) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.002, 0.07), chevMat.clone()); b.position.z = sd * 0.026; b.rotation.y = -sd * 0.75; cg.add(b); });
      cg.position.set(FRONT + 0.2, PLATE + 0.004, 0); cg.userData.t = i / 3; cg.visible = false; g.add(cg); return cg;
    });
    g.position.set(c.x * MM, FLOOR_Y, -c.y * MM);
    g.rotation.y = (c.a * Math.PI) / 180;
    Object.assign(g.userData, { led, bubbles, BACK, FRONT, PX, PY, PLATE, CAV, H, swirl, steam, heat, dust, drops, warm, arc, arcBg, arcMat, pulse, chevrons,
      base: g.position.clone(), arcP: -1 });
    return g;
  }

  /* X60-style robot. Local frame: +x = front (heading), +z = right side. */
  _makeRobot() {
    const { THREE } = this._libs; const d = this._deviceMats(); const g = new THREE.Group();
    const R = 0.175, Hb = 0.08;
    // matte body: chamfered bottom, softly rounded top edge, flat top
    const prof = [[0, 0.006], [R - 0.012, 0.006], [R - 0.003, 0.016], [R - 0.002, 0.026], [R - 0.002, Hb - 0.01], [R - 0.008, Hb - 0.002], [R - 0.018, Hb], [0, Hb]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), d.shell);
    body.castShadow = true; body.receiveShadow = true; g.add(body);
    // ribbed side band all around (the bumper ring in the photo)
    const band = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.001, R + 0.001, 0.042, 96, 1, true), d.band);
    band.position.y = 0.047; g.add(band);
    // seam groove near the top edge
    const seam = new THREE.Mesh(new THREE.TorusGeometry(R - 0.022, 0.0012, 6, 72), d.inner); seam.rotation.x = Math.PI / 2; seam.position.y = Hb + 0.0005; g.add(seam);
    // front camera window in the band
    const camWin = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.02, 0.075), d.gloss); camWin.position.set(R + 0.002, 0.048, 0); g.add(camWin);
    const camDot = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), d.cam); camDot.position.set(R + 0.005, 0.048, 0); g.add(camDot);
    // chrome LDS cap with glowing blue ring, towards the front (retractable on the X60)
    const LX = 0.07;
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.0035, 10, 64), d.ring); ringMesh.rotation.x = Math.PI / 2; ringMesh.position.set(LX, Hb + 0.002, 0); g.add(ringMesh);
    const well = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.003, 48), d.inner); well.position.set(LX, Hb + 0.0005, 0); g.add(well);
    const lds = new THREE.Group(); lds.position.set(LX, Hb, 0); g.add(lds);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.042, 0.012, 48), d.chrome); cap.position.y = 0.006; cap.castShadow = true; lds.add(cap);
    const capMark = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.0008, 0.002), d.inner); capMark.position.set(0.012, 0.0125, 0); lds.add(capMark);
    // small gold logo bar near the rear edge
    const logo = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0008, 0.04), d.logo); logo.position.set(-R + 0.035, Hb + 0.0004, 0); g.add(logo);
    // side brush on an extendable arm at the front-right
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.016), d.rubber); arm.position.set(0.12, 0.012, 0.135); arm.rotation.y = -0.6; g.add(arm);
    const brush = new THREE.Group(); brush.position.set(0.135, 0.008, 0.15); g.add(brush);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 16), d.rubber); brush.add(hub);
    for (let i = 0; i < 3; i++) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.002, 0.005), d.bristle); a.position.x = 0.0425; const pivot = new THREE.Group(); pivot.rotation.y = (i * 2 * Math.PI) / 3; pivot.add(a); brush.add(pivot); }
    // twin mop pads (dark with white rim); the right one can swing out (MopExtend)
    const mops = [-1, 1].map((s) => {
      const p = new THREE.Group(); p.position.set(-0.085, 0.004, s * 0.078); g.add(p);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.008, 36), d.mop); p.add(pad);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.004, 6, 36), d.mopRim); rim.rotation.x = Math.PI / 2; rim.position.y = 0.003; p.add(rim);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.0015, 0.006), d.mopRim); spoke.position.y = 0.0045; p.add(spoke);
      p.userData.baseZ = s * 0.078;
      return p;
    });
    // cleaning glow on the floor
    const glow = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.26, 48), new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.0, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.003; g.add(glow);
    // "x-ray" silhouette: only drawn where furniture or walls hide the robot
    const ghostMat = new THREE.MeshBasicMaterial({ color: 0x0a1526, transparent: true, opacity: 0.55, depthWrite: false, depthFunc: THREE.GreaterDepth });
    const ghostEdge = new THREE.MeshBasicMaterial({ color: 0x4da3ff, transparent: true, opacity: 0.9, depthWrite: false, depthFunc: THREE.GreaterDepth });
    const ghost = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.04, R * 1.04, 0.1, 48), ghostMat);
    ghost.position.y = 0.012 + 0.05; ghost.renderOrder = 999; g.add(ghost);
    const ghostRing = new THREE.Mesh(new THREE.TorusGeometry(R * 1.05, 0.006, 8, 64), ghostEdge);
    ghostRing.rotation.x = Math.PI / 2; ghostRing.position.y = 0.112; ghostRing.renderOrder = 1000; g.add(ghostRing);
    const ghostDot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.004, 24), ghostEdge);
    ghostDot.position.set(R * 0.62, 0.112, 0); ghostDot.renderOrder = 1000; g.add(ghostDot); // heading marker
    Object.assign(g.userData, { ring: glow, lds, brush, mops, led: ringMesh, ghost: [ghost, ghostRing, ghostDot] });
    g.position.y = FLOOR_Y;
    g.visible = false;
    return g;
  }

  /* ---------- cleaning effects: dust (vacuum), wet trail + ripples (mop), bubbles (wash) */
  _makeFx() {
    const { THREE } = this._libs;
    const group = new THREE.Group();
    // dust specks swirling into the suction inlet
    const N = 30;
    const dust = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0055, 6, 4), new THREE.MeshStandardMaterial({ color: 0x9b8a74, roughness: 1 }), N);
    dust.visible = false; dust.frustumCulled = false; group.add(dust);
    const parts = Array.from({ length: N }, () => this._spawnDust({}));
    // wet trail decals
    const trailGeo = new THREE.CircleGeometry(0.13, 28); trailGeo.rotateX(-Math.PI / 2);
    const trail = Array.from({ length: 80 }, () => {
      const m = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false; m.renderOrder = 1; m.userData.life = 0; group.add(m); return m;
    });
    // water ripples
    const ripGeo = new THREE.RingGeometry(0.85, 1, 40); ripGeo.rotateX(-Math.PI / 2);
    const ripples = Array.from({ length: 10 }, () => {
      const m = new THREE.Mesh(ripGeo, new THREE.MeshBasicMaterial({ color: 0xbfeaff, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false; m.renderOrder = 2; m.userData.life = 0; group.add(m); return m;
    });
    return { group, dust, parts, trail, ripples, trailIdx: 0, ripIdx: 0, lastDrop: null, ripT: 0, mtx: new THREE.Matrix4(), side: 1 };
  }
  _spawnDust(p) {
    p.ang = (Math.random() - 0.5) * Math.PI * 1.3;
    p.rad = 0.14 + Math.random() * 0.22;
    p.spd = 0.6 + Math.random() * 0.8;
    p.h = 0.004 + Math.random() * 0.01;
    return p;
  }
  // robot-local (x forward, z right) -> world-group coordinates
  _robotToWorld(lx, lz) {
    const r = this._robot, a = r.rotation.y, c = Math.cos(a), s = Math.sin(a);
    return [r.position.x + lx * c + lz * s, r.position.z - lx * s + lz * c];
  }
  _tickFx(dt, now, sweeping, mopping, mode) {
    const fx = this._fx; if (!fx || !this._robot.visible) return false;
    let anim = false;
    // --- dust
    fx.dust.visible = sweeping;
    if (sweeping) {
      fx.parts.forEach((p, i) => {
        p.ang += dt * 4 * p.spd * (p.ang > 0 ? -1 : 1) * 0.35 + dt * 2.2;
        p.rad -= dt * 0.22 * p.spd;
        if (p.rad < 0.03) this._spawnDust(p);
        const lx = 0.13 + Math.cos(p.ang) * p.rad, lz = Math.sin(p.ang) * p.rad * 1.2;
        const [x, z] = this._robotToWorld(lx, lz);
        const sc = Math.min(1, p.rad / 0.08);
        fx.mtx.makeScale(sc, sc, sc).setPosition(x, FLOOR_Y + p.h + Math.sin(now / 120 + i) * 0.002, z);
        fx.dust.setMatrixAt(i, fx.mtx);
      });
      fx.dust.instanceMatrix.needsUpdate = true;
      anim = true;
    }
    // --- wet trail: drop a decal behind the pads every few centimetres
    if (mopping) {
      const [rx, rz] = this._robotToWorld(-0.08, 0);
      if (!fx.lastDrop || Math.hypot(rx - fx.lastDrop[0], rz - fx.lastDrop[1]) > 0.045) {
        const m = fx.trail[fx.trailIdx++ % fx.trail.length];
        m.position.set(rx, FLOOR_Y + 0.0015 + (fx.trailIdx % 7) * 0.00005, rz);
        m.rotation.y = this._robot.rotation.y;
        m.scale.set(0.55, 1, 1.25);
        m.userData.life = 1; m.visible = true;
        fx.lastDrop = [rx, rz];
      }
      fx.ripT -= dt;
      if (fx.ripT <= 0) {
        fx.ripT = 0.42; fx.side *= -1;
        const [x, z] = this._robotToWorld(-0.085, fx.side * 0.078);
        const r = fx.ripples[fx.ripIdx++ % fx.ripples.length];
        r.position.set(x, FLOOR_Y + 0.003, z); r.userData.life = 1; r.visible = true;
      }
    } else fx.lastDrop = null;
    fx.trail.forEach((m) => {
      if (!m.visible) return;
      m.userData.life -= dt / 9;
      if (m.userData.life <= 0) { m.visible = false; return; }
      m.material.opacity = 0.26 * Math.pow(m.userData.life, 1.4);
      anim = true;
    });
    fx.ripples.forEach((m) => {
      if (!m.visible) return;
      m.userData.life -= dt / 1.3;
      if (m.userData.life <= 0) { m.visible = false; return; }
      const k = 1 - m.userData.life, s = 0.04 + k * 0.2;
      m.scale.set(s, 1, s);
      m.material.opacity = 0.55 * m.userData.life;
      anim = true;
    });
    // --- station: one animation per activity, they can run at the same time (e.g. washing + charging)
    if (this._dock) {
      const du = this._dock.userData, acts = this._stationActs || { set: new Set() }, has = (k) => acts.set.has(k);
      const primary = acts.primary;
      const ledCol = { washing: 0x2f7cf6, drying: 0xffa53d, emptying: 0xb06bff, draining: 0x34c6e8, returning: 0x4da3ff, charging: 0x3ddc84 }[primary] || 0x9aa0a8;
      du.led.color.set(ledCol); du.led.emissive.set(ledCol);
      du.led.emissiveIntensity = primary === "charging" ? 0.5 + 0.5 * Math.sin(now / 700) : primary === "returning" ? (Math.sin(now / 160) > 0 ? 1.4 : 0.2) : primary ? 0.7 + 0.6 * Math.sin(now / 250) : 0.25;
      if (primary) anim = true;
      const puff = (list, on, f) => list.forEach((sp, i) => {
        if (!on) { sp.visible = false; return; }
        sp.visible = true; sp.userData.t = (sp.userData.t + dt * f.speed * (0.8 + sp.userData.seed * 0.4)) % 1;
        f.place(sp, sp.userData.t, sp.userData.seed, i);
      });
      // washing: swirl + bubbles, and steam when hot water is on
      const washing = has("washing");
      du.swirl.visible = washing; du.swirl.material.opacity += ((washing ? 0.75 : 0) - du.swirl.material.opacity) * Math.min(1, dt * 4);
      if (washing) du.swirl.rotation.y -= dt * 5;
      du.bubbles.children.forEach((bb) => {
        if (!washing) { bb.visible = false; return; }
        bb.visible = true;
        bb.userData.t += dt / (1.2 + (bb.id % 5) * 0.15);
        if (bb.userData.t > 1) { bb.userData.t = 0; bb.userData.x = du.BACK + 0.06 + Math.random() * 0.22; bb.userData.z = (Math.random() - 0.5) * 0.3; }
        const t = bb.userData.t;
        bb.position.set(bb.userData.x ?? -0.15, 0.025 + t * 0.12, (bb.userData.z ?? 0) + Math.sin(t * 9 + bb.id) * 0.008);
        bb.scale.setScalar(0.6 + t * 0.8);
      });
      puff(du.steam, washing && acts.hot, { speed: 0.45, place: (sp, t, sd) => {
        sp.position.set(du.FRONT + 0.03 + t * 0.05, du.PLATE + du.CAV * 0.9 + t * 0.35, (sd - 0.5) * 0.26 + Math.sin(t * 6 + sd * 9) * 0.02);
        sp.scale.setScalar(0.06 + t * 0.16); sp.material.opacity = 0.32 * Math.sin(t * Math.PI);
      } });
      // drying: warm glow in the bay, shimmering warm air, progress arc
      const drying = has("drying");
      du.warm.intensity += ((drying ? 0.9 + 0.3 * Math.sin(now / 400) : 0) - du.warm.intensity) * Math.min(1, dt * 3);
      puff(du.heat, drying, { speed: 0.3, place: (sp, t, sd) => {
        sp.position.set(du.FRONT + 0.02 + t * 0.03, du.PLATE + 0.03 + t * 0.12, (sd - 0.5) * 0.3 + Math.sin(now / 300 + sd * 7) * 0.015);
        sp.scale.set(0.05 + t * 0.06, 0.09 + t * 0.12, 1); sp.material.opacity = 0.28 * Math.sin(t * Math.PI);
      } });
      const prog = drying && acts.dryProgress > 0 ? acts.dryProgress : null;
      du.arc.visible = du.arcBg.visible = prog != null;
      if (prog != null && Math.round(prog) !== du.arcP) {
        du.arcP = Math.round(prog);
        du.arc.geometry.dispose();
        du.arc.geometry = new this._libs.THREE.RingGeometry(0.034, 0.04, 48, 1, Math.PI / 2, -Math.max(0.001, (prog / 100) * Math.PI * 2));
      }
      // auto-empty: dust spirals up into the tower, station hums
      const emptying = has("emptying");
      puff(du.dust, emptying, { speed: 0.9, place: (sp, t, sd, i) => {
        // out of the bay towards the front, then a tightening spiral up the front of the tower into the top
        const out = Math.min(1, t * 4), up = Math.max(0, (t - 0.2) / 0.8);
        const ang = sd * Math.PI * 2 + t * 10, r = 0.07 * (1 - up) + 0.012;
        sp.position.set(du.PX + (du.FRONT + 0.07 - du.PX) * out + Math.cos(ang) * r * up, du.PLATE + 0.04 + up * (du.H - 0.02), Math.sin(ang) * (0.12 * (1 - out) + r * up));
        sp.scale.setScalar(0.022 + (1 - t) * 0.02); sp.material.opacity = 0.85 * Math.min(1, (1 - t) * 3) * Math.min(1, t * 6);
      } });
      if (emptying) this._dock.position.set(du.base.x + Math.sin(now / 23) * 0.0012, du.base.y, du.base.z + Math.cos(now / 29) * 0.0012);
      else if (this._dock.position.distanceToSquared(du.base) > 0) this._dock.position.copy(du.base);
      // draining: droplets falling down behind the station
      puff(du.drops, has("draining"), { speed: 1.1, place: (sp, t, sd) => {
        sp.position.set(du.BACK - 0.02, du.H * 0.7 * (1 - t), (sd - 0.5) * 0.3);
        sp.scale.set(0.014, 0.03, 1); sp.material.opacity = 0.9 * (1 - t * 0.6);
      } });
      // charging: expanding green ring on the base
      const charging = has("charging");
      du.pulse.visible = charging;
      if (charging) { const k = (now / 1600) % 1; du.pulse.scale.setScalar(0.8 + k * 0.7); du.pulse.material.opacity = 0.55 * (1 - k); }
      // robot on its way home: chevrons slide up the ramp into the bay
      const returning = has("returning");
      du.chevrons.forEach((cg) => {
        cg.visible = returning; if (!returning) return;
        cg.userData.t = (cg.userData.t + dt * 0.6) % 1;
        cg.position.x = du.FRONT + 0.24 - cg.userData.t * 0.24;
        cg.children.forEach((b) => (b.material.opacity = Math.sin(cg.userData.t * Math.PI) * 0.95));
      });
      if (washing || drying || emptying || charging || returning || has("draining")) anim = true;
    }
    // robot status LED follows the mode
    const ui = MODE_UI[mode] || {};
    this._robot.userData.led.material.emissive.set(ui.glow || 0x2f9bff);
    return anim;
  }

  /* ---------- dynamic layers */
  _buildPath() {
    if (!this._pathGroup) return;
    const { THREE } = this._libs;
    this._clearGroup(this._pathGroup);
    this._pathGroup.visible = this._state.showPath;
    const pos = [];
    const W = 0.022;
    const segs = this._map.path.slice();
    // live tail: robot positions received since the last raw-map fetch, joined to the fetched path end
    if (this._livePts && this._livePts.length) {
      const last = segs.length ? segs[segs.length - 1].pts.slice(-1) : [];
      segs.push({ type: 1, pts: [...last, ...this._livePts] });
    }
    for (const seg of segs) {
      const p = seg.pts;
      for (let i = 0; i + 1 < p.length; i++) {
        const ax = p[i][0] * MM, az = -p[i][1] * MM, bx = p[i + 1][0] * MM, bz = -p[i + 1][1] * MM;
        const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
        if (l < 1e-4 || l > 1.5) continue;
        const nx = (-dz / l) * W, nz = (dx / l) * W, y = FLOOR_Y + 0.004;
        pos.push(ax + nx, y, az + nz, ax - nx, y, az - nz, bx + nx, y, bz + nz, bx + nx, y, bz + nz, ax - nx, y, az - nz, bx - nx, y, bz - nz);
      }
    }
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x2f7cf6, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    this._pathGroup.add(mesh);
    this._dirty = true;
  }

  _buildScan() {
    if (!this._scanGroup) return;
    const { THREE } = this._libs;
    this._clearGroup(this._scanGroup);
    this._scanGroup.visible = this._state.scan;
    const gr = this._map.grid;
    if (!gr || !this._state.scan) return;
    const px = gr.px * MM;
    const cells = (key) => {
      const runs = gr.layers[key] || [], out = [];
      for (let i = 0; i + 2 < runs.length; i += 3) for (let k = 0; k < runs[i + 2]; k++) out.push([runs[i] + k, runs[i + 1]]);
      return out;
    };
    const place = (list, h, color, opacity) => {
      if (!list.length) return;
      const geo = new THREE.BoxGeometry(px * 0.92, h, px * 0.92);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      const mtx = new THREE.Matrix4();
      list.forEach(([cx, cy], i) => {
        mtx.makeTranslation((gr.left + (cx + 0.5) * gr.px) * MM, FLOOR_Y + 0.01 + h / 2, -(gr.top + (cy + 0.5) * gr.px) * MM);
        inst.setMatrixAt(i, mtx);
      });
      this._scanGroup.add(inst);
    };
    // layer keys: 1..99 room floor pixels, 101..199 room edge (lidar wall contour), 254/255 furniture footprint
    const pick = (lo, hi) => Object.keys(gr.layers).filter((k) => Number(k) >= lo && Number(k) <= hi).flatMap((k) => cells(k));
    place(pick(101, 199), 0.3, 0xff3b6b, 0.9);
    place(pick(254, 255), 0.06, 0xffa63d, 0.8);
    place(pick(1, 99), 0.004, 0x18c37e, 0.45);
    this._dirty = true;
  }

  /* ---------- HA state -> scene */
  /* Robot segment -> HA area mapping as configured on the vacuum entity
     (entity registry options.vacuum.area_mapping: { area_id: ["<map>_<segment>"] }). */
  async _loadAreaMapping() {
    try {
      const e = await this._hass.callWS({ type: "config/entity_registry/get", entity_id: this._config.vacuum_entity });
      const am = (e && e.options && e.options.vacuum && e.options.vacuum.area_mapping) || {};
      const seg = {};
      for (const [area, list] of Object.entries(am)) for (const s of list || []) seg[String(s)] = area;
      this._segArea = seg;
    } catch (err) {
      console.debug("dreame-3d-card: no vacuum area mapping available", err);
      this._segArea = {};
    }
    this._areaCache = null;
    this._updateLive();
  }
  _mappedArea(room) {
    const seg = this._segArea || {};
    const cam = this._hass.states[this._config.map_entity];
    const idx = cam && cam.attributes.map_index != null ? cam.attributes.map_index : 1;
    if (seg[`${idx}_${room.id}`]) return seg[`${idx}_${room.id}`];
    const any = Object.keys(seg).filter((k) => k.endsWith(`_${room.id}`));
    return any.length === 1 ? seg[any[0]] : null;
  }
  _areaFor(room) {
    const ov = this._roomOverride(room);
    const areas = (this._hass && this._hass.areas) || {};
    if (ov.area && areas[ov.area]) return areas[ov.area];
    const mapped = this._mappedArea(room);
    if (mapped && areas[mapped]) return areas[mapped];
    const n = norm(room.name);
    return Object.values(areas).find((a) => norm(a.name) === n || norm(a.area_id) === n || (a.aliases || []).some((x) => norm(x) === n)) || null;
  }
  _roomOverride(room) {
    const r = this._config.rooms || {};
    return r[room.id] || r[String(room.id)] || r[room.name] || {};
  }
  _areaEntities(area) {
    if (!area || !this._hass.entities) return [];
    this._areaCache ||= new Map();
    const key = area.area_id + ":" + Object.keys(this._hass.entities).length;
    if (this._areaCache.has(key)) return this._areaCache.get(key);
    const devs = this._hass.devices || {};
    const list = Object.values(this._hass.entities)
      .filter((e) => !e.hidden && !e.hidden_by && !e.entity_category && (e.area_id ? e.area_id === area.area_id : devs[e.device_id] && devs[e.device_id].area_id === area.area_id))
      .map((e) => e.entity_id);
    this._areaCache.set(key, list);
    return list;
  }
  _roomLightsList(room) {
    const ov = this._roomOverride(room);
    if (ov.lights) return ov.lights;
    return this._areaEntities(this._areaFor(room)).filter((e) => e.startsWith("light."));
  }
  _roomClimate(room) {
    const ov = this._roomOverride(room), area = this._areaFor(room), st = this._hass.states;
    const pick = (explicit, areaKey, dc) => {
      const id = explicit || (area && area[areaKey]) || this._areaEntities(area).find((e) => e.startsWith("sensor.") && st[e] && st[e].attributes.device_class === dc);
      const s = id && st[id];
      const v = s ? parseFloat(s.state) : NaN;
      return Number.isFinite(v) ? { v, unit: s.attributes.unit_of_measurement || "", id } : null;
    };
    const t = pick(ov.temperature, "temperature_entity_id", "temperature");
    const h = pick(ov.humidity, "humidity_entity_id", "humidity");
    return { temp: t ? t.v : null, tUnit: t ? t.unit : "", tId: t && t.id, hum: h ? h.v : null, hId: h && h.id };
  }
  _roomBinary(room) {
    const st = this._hass.states;
    const ents = (this._roomOverride(room).binary_sensors) || this._areaEntities(this._areaFor(room)).filter((e) => e.startsWith("binary_sensor."));
    let motion = false, open = 0;
    ents.forEach((e) => {
      const s = st[e]; if (!s || s.state !== "on") return;
      const dc = s.attributes.device_class;
      if (["motion", "occupancy", "presence"].includes(dc)) motion = true;
      if (["door", "window", "opening", "garage_door"].includes(dc)) open++;
    });
    return { motion, open };
  }

  _updateLive() {
    if (!this._map || !this._hass || !this._libs) return;
    this._applyTheme();
    const st = this._hass.states;
    // robot
    const cam = st[this._config.map_entity];
    const vp = cam && cam.attributes.vacuum_position;
    const vac = st[this._config.vacuum_entity];
    if (vp && this._robot) {
      this._robot.visible = true;
      const off = Number(this._config.robot_heading_offset) || 0;
      this._robotTarget = { x: vp.x * MM, z: -vp.y * MM, a: (((vp.a || 0) + off) * Math.PI) / 180 };
      if (!this._robotPlaced) { this._robot.position.x = this._robotTarget.x; this._robot.position.z = this._robotTarget.z; this._robot.rotation.y = this._robotTarget.a; this._robotPlaced = true; }
    }
    this._mode = robotMode(vac);
    this._stationActs = stationActivities(vac);
    this._cleaning = ["vacuum", "mop", "both"].includes(this._mode);
    if (vp && this._cleaning) {
      this._livePts ||= [];
      const lp = this._livePts[this._livePts.length - 1];
      if (!lp || Math.hypot(lp[0] - vp.x, lp[1] - vp.y) > 20) {
        this._livePts.push([vp.x, vp.y]);
        clearTimeout(this._tailT);
        this._tailT = setTimeout(() => this._buildPath(), 250);
      }
    }
    const ui = MODE_UI[this._mode];
    if (this._robot && ui.glow) this._robot.userData.ring.material.color.set(ui.glow);
    // rooms: lights + floors
    this._map.rooms.forEach((r) => {
      const lights = this._roomLightsList(r).map((id) => st[id]).filter(Boolean);
      const on = lights.filter((l) => l.state === "on");
      let k = 0;
      on.forEach((l) => { k += lightLevel(l); });
      const pl = this._roomLights[r.id];
      if (pl) {
        pl.intensity = on.length ? (this._dark ? 4 : 2.5) * Math.min(1.5, 0.4 + k * 0.6) : 0;
        const mix = [0, 0, 0]; let wsum = 0;
        on.forEach((l) => { const c = lightRGB(l), w = lightLevel(l) + 0.05; mix[0] += c[0] * w; mix[1] += c[1] * w; mix[2] += c[2] * w; wsum += w; });
        pl.color.setRGB(...(wsum ? mix.map((v) => v / wsum) : [1, 0.78, 0.48]), this._libs.THREE.SRGBColorSpace);
      }
      r._lightsOn = on.length; r._lightsTotal = lights.length;
    });
    const mappedRooms = new Set((this._lamps || []).filter((l) => l.light).map((l) => l.room));
    (this._lamps || []).forEach((l) => {
      const mat = l.mesh.material;
      if (l.light) {
        const s = st[l.light], on = s && s.state === "on";
        const k = on ? lightLevel(s) : 0;
        const rgb = on ? lightRGB(s) : [1, 0.77, 0.42];
        const SRGB = this._libs.THREE.SRGBColorSpace;
        mat.emissive.setRGB(...rgb, SRGB); mat.emissiveIntensity = on ? 0.5 + k * 0.9 : 0;
        if (on) mat.color.setRGB(...rgb.map((v) => 0.55 + v * 0.45), SRGB); else mat.color.set(0xfff1d6);
        if (l.pl) { l.pl.color.setRGB(...rgb, SRGB); l.pl.intensity = on ? (this._dark ? 2.6 : 1.6) * (0.25 + k) : 0; }
      } else {
        // unmapped lamp: glow with the room, unless other lamps in that room are mapped to real lights
        const r = this._map.rooms.find((x) => x.id === l.room);
        mat.emissive.set(0xffc46b);
        mat.emissiveIntensity = !mappedRooms.has(l.room) && r && r._lightsOn ? 1.4 : 0;
      }
    });
    if (this._state.climate) this._floorMeshes.forEach((f) => this._paintFloor(f));
    this._updateLabels();
    this._updateStationLabel();
    this._updateStatus(vac);
    this._renderSummary();
    if (this._state.selected != null || this._state.selectedObj) this._renderPanel();
    this._dirty = true;
  }

  _currentRoom() {
    const vac = this._hass.states[this._config.vacuum_entity];
    const seg = vac && vac.attributes.current_segment;
    if (seg && vac.state === "cleaning") { const r = this._map.rooms.find((x) => x.id === seg); if (r) return r; }
    if (!this._robotTarget) return null;
    const x = this._robotTarget.x / MM, y = -this._robotTarget.z / MM;
    return this._map.rooms.find((r) => pointInPoly(x, y, r.poly)) || null;
  }

  _updateStatus(vac) {
    const main = this.$(".st-main"), sub = this.$(".st-sub");
    const dup = this._config.show_summary !== false && this._summaryTiles().some((t) => t.type === "vacuum");
    this.$(".status").style.display = dup ? "none" : "";
    if (!vac) { main.textContent = this._config.vacuum_entity; sub.textContent = ""; return; }
    const stateTxt = this._hass.formatEntityState ? this._hass.formatEntityState(vac) : vac.state;
    const room = this._currentRoom();
    main.textContent = `${stateTxt}${room ? ` · ${this.t("in_room")} ${room.name}` : ""}`;
    const bat = this._hass.states[this._config.battery_entity];
    const lvl = bat && !isNaN(parseFloat(bat.state)) ? bat.state : (vac.attributes.battery ?? vac.attributes.battery_level);
    const mode = this._mode || "idle", ui = MODE_UI[mode];
    const bt = lvl != null && lvl !== "unknown" ? `${this.t("battery")} ${Math.round(lvl)} %` : "";
    const html = `<span class="mode m-${mode}">${ui.icons.map((i) => `<ha-icon icon="${i}"></ha-icon>`).join("")}${this.t("m_" + mode)}</span>${bt ? `<span>${bt}</span>` : ""}`;
    if (sub._html !== html) { sub.innerHTML = html; sub._html = html; }
    this.$(".status > ha-icon").classList.toggle("active", this._cleaning);
  }

  /* ---------- labels overlay */
  _buildLabels() {
    const host = this.$(".labels");
    host.innerHTML = "";
    this._labelEls = {};
    if (!this._config.show_labels) return;
    this._map.rooms.forEach((r) => {
      const el = document.createElement("div");
      el.className = "label";
      el.innerHTML = `<div class="l-name"><ha-icon icon="${r.icon}"></ha-icon><span></span></div><div class="l-info"></div>`;
      el.querySelector("span").textContent = r.name;
      el.addEventListener("click", (e) => { e.stopPropagation(); this._select(r.id); });
      const pin = document.createElement("div");
      pin.className = "pin";
      host.appendChild(pin);
      el._pin = pin;
      host.appendChild(el);
      this._labelEls[r.id] = el;
    });
    if (this._dock) {
      const el = document.createElement("div");
      el.className = "label station-label";
      el.innerHTML = `<div class="l-name"><ha-icon icon="mdi:home-lightning-bolt-outline"></ha-icon><span></span></div><div class="l-info"></div>`;
      el.addEventListener("click", (e) => { e.stopPropagation(); this._moreInfo(this._config.vacuum_entity); });
      const pin = document.createElement("div"); pin.className = "pin"; host.appendChild(pin); el._pin = pin;
      host.appendChild(el);
      this._stationEl = el;
    } else this._stationEl = null;
  }
  _updateStationLabel() {
    const el = this._stationEl; if (!el) return;
    const acts = this._stationActs || { set: new Set() };
    const order = ["emptying", "draining", "washing", "drying", "returning", "charging"].filter((k) => acts.set.has(k));
    el._hide = !order.length;
    if (el._hide) return;
    const ICON = { emptying: "mdi:delete-sweep-outline", draining: "mdi:water-pump", washing: "mdi:washing-machine", drying: "mdi:weather-windy", returning: "mdi:home-import-outline", charging: "mdi:battery-charging" };
    const p = order[0];
    const name = this.t("m_" + p) + (p === "drying" && acts.dryProgress ? ` ${Math.round(acts.dryProgress)} %` : "");
    const extra = order.slice(1).map((k) => `<span class="st-${k}"><ha-icon icon="${ICON[k]}"></ha-icon>${k === "charging" && acts.battery != null ? `${Math.round(acts.battery)} %` : this.t("m_" + k)}</span>`).join("");
    const html = `${p}|${name}|${extra}`;
    if (el._html === html) return;
    el._html = html;
    el.className = `label station-label st-${p}`;
    el.querySelector(".l-name ha-icon").setAttribute("icon", ICON[p]);
    el.querySelector(".l-name span").textContent = name;
    el.querySelector(".l-info").innerHTML = extra + (p === "charging" && acts.battery != null ? `<span>${Math.round(acts.battery)} %</span>` : "");
  }
  _updateLabels() {
    if (!this._labelEls) return;
    this._map.rooms.forEach((r) => {
      const el = this._labelEls[r.id]; if (!el) return;
      const c = this._roomClimate(r), b = this._roomBinary(r);
      const parts = [];
      if (c.temp != null) parts.push(`<span><ha-icon icon="mdi:thermometer"></ha-icon>${c.temp.toFixed(1)}°</span>`);
      if (c.hum != null) parts.push(`<span><ha-icon icon="mdi:water-percent"></ha-icon>${Math.round(c.hum)}%</span>`);
      if (r._lightsTotal) parts.push(`<span class="${r._lightsOn ? "on" : ""}"><ha-icon icon="mdi:${r._lightsOn ? "lightbulb-on" : "lightbulb-outline"}"></ha-icon>${r._lightsOn}/${r._lightsTotal}</span>`);
      if (b.open) parts.push(`<span class="warn"><ha-icon icon="mdi:door-open"></ha-icon>${b.open}</span>`);
      const html = parts.join("");
      if (el._html !== html) { el.querySelector(".l-info").innerHTML = html; el._html = html; }
      el.classList.toggle("motion", b.motion);
      el.classList.toggle("selected", this._state.selected === r.id);
      el.classList.toggle("lit", !!r._lightsOn);
    });
  }
  _positionLabels() {
    if (!this._labelEls || !this._libs) return;
    const { THREE } = this._libs;
    const v = new THREE.Vector3();
    const host = this.$(".canvas-host");
    const w = host.clientWidth, h = host.clientHeight;
    const y = Math.min(this._wallH || 1, 1.3) + 0.15;
    // project anchors
    const items = [];
    this._map.rooms.forEach((r) => {
      const el = this._labelEls[r.id]; if (!el) return;
      v.set(r.cx * MM, y, -r.cy * MM);
      this.world.localToWorld(v);
      v.project(this.camera);
      const ax = ((v.x + 1) / 2) * w, ay = ((1 - v.y) / 2) * h;
      // hide when the room centre is behind the camera or outside the visible card area
      if (v.z > 1 || ax < -8 || ax > w + 8 || ay < -8 || ay > h + 8) { el.style.display = "none"; el._pin.style.display = "none"; return; }
      el.style.display = "";
      items.push({ el, ax, ay, x: ax, y: ay, w: el.offsetWidth, h: el.offsetHeight, sel: this._state.selected === r.id });
    });
    if (this._stationEl && this._dock) {
      const el = this._stationEl;
      if (el._hide) { el.style.display = "none"; el._pin.style.display = "none"; }
      else {
        v.set(0, this._dock.userData.H + 0.12, 0); this._dock.localToWorld(v); v.project(this.camera);
        const ax = ((v.x + 1) / 2) * w, ay = ((1 - v.y) / 2) * h;
        if (v.z > 1 || ax < -8 || ax > w + 8 || ay < -8 || ay > h + 8) { el.style.display = "none"; el._pin.style.display = "none"; }
        else { el.style.display = ""; items.push({ el, ax, ay, x: ax, y: ay, w: el.offsetWidth, h: el.offsetHeight, sel: true }); }
      }
    }
    // resolve overlaps: push overlapping labels apart (mostly vertically, a little sideways)
    const GAP = 6;
    for (let pass = 0; pass < 12; pass++) {
      let moved = false;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const ox = (a.w + b.w) / 2 + GAP - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + GAP - Math.abs(a.y - b.y);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const dir = a.y < b.y || (a.y === b.y && a.ay <= b.ay) ? -1 : 1;
        // the selected label keeps its place, the other one moves fully
        const wa = a.sel ? 0 : b.sel ? 1 : 0.5, wb = 1 - wa;
        if (oy <= ox * 1.6) { a.y += dir * oy * wa; b.y -= dir * oy * wb; }
        else { const dx = a.x < b.x ? -1 : 1; a.x += dx * ox * wa; b.x -= dx * ox * wb; }
      }
      if (!moved) break;
    }
    // keep inside the card and draw leader lines to the true room centre
    items.forEach((it) => {
      it.x = Math.min(w - it.w / 2 - 4, Math.max(it.w / 2 + 4, it.x));
      it.y = Math.min(h - it.h / 2 - 4, Math.max(it.h / 2 + 4, it.y));
      it.el.style.transform = `translate(-50%,-50%) translate(${it.x}px, ${it.y}px)`;
      const dx = it.x - it.ax, dy = it.y - it.ay, len = Math.hypot(dx, dy);
      const pin = it.el._pin;
      if (len > it.h * 0.6) {
        pin.style.display = "";
        pin.style.width = `${len}px`;
        pin.style.transform = `translate(${it.ax}px, ${it.ay}px) rotate(${Math.atan2(dy, dx)}rad)`;
      } else pin.style.display = "none";
    });
  }

  /* ---------- interaction */
  _pick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const objMeshes = [];
    this.world.traverse((o) => { if (o.isMesh && o.userData.objKey && o.visible) objMeshes.push(o); });
    const objHit = objMeshes.length && this._raycaster.intersectObjects(objMeshes, false)[0];
    const floorHit = this._raycaster.intersectObjects(this._floorMeshes || [], false)[0];
    if (objHit && (!floorHit || objHit.distance <= floorHit.distance + 0.01)) { this._selectObject(objHit.object.userData.objKey); return; }
    this._select(floorHit ? floorHit.object.userData.room.id : null);
  }
  _objectAt(e) {
    if (!this._objects || !Object.keys(this._objects).length) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const objMeshes = [];
    Object.values(this._objects).forEach((o) => o.group.traverse((m) => { if (m.isMesh && m.visible && !m.userData.hlRing) objMeshes.push(m); }));
    const hit = this._raycaster.intersectObjects(objMeshes, false)[0];
    if (!hit) return null;
    const floorHit = this._raycaster.intersectObjects(this._floorMeshes || [], false)[0];
    return !floorHit || hit.distance <= floorHit.distance + 0.01 ? hit.object.userData.objKey : null;
  }
  _updateHover(e) { this._setHover(this._objectAt(e)); }
  _setHover(key) {
    if (!this._hl || this._hl.hover === key) return;
    this._hl.hover = key;
    this.renderer.domElement.style.cursor = key ? "pointer" : "";
    this._applyHighlight();
  }
  /* Tint linked objects: hover = soft blue, selected = pulsing blue glow + outline ring on the floor. */
  _applyHighlight() {
    const { THREE } = this._libs;
    const want = {};
    if (this._hl && this._hl.hover) want[this._hl.hover] = 1;
    if (this._state.selectedObj) want[this._state.selectedObj] = 2;
    this._hlMats = [];
    Object.values(this._objects || {}).forEach((o) => {
      const lvl = want[o.key] || 0;
      if (o._lvl === lvl) { if (lvl === 2) o.group.traverse((m) => { if (m.userData.hlMat) this._hlMats.push(m.userData.hlMat); }); return; }
      o._lvl = lvl;
      o.group.traverse((m) => {
        if (!m.isMesh || m.userData.isLamp || m.userData.hlRing) return;
        if (lvl === 0) { if (m.userData.origMat) { m.material = m.userData.origMat; m.userData.origMat = null; m.userData.hlMat = null; } return; }
        if (!m.userData.origMat) m.userData.origMat = m.material;
        const c = m.userData.origMat.clone();
        if (c.emissive) { c.emissive.set(0x3d8bfd); c.emissiveIntensity = lvl === 2 ? 0.45 : 0.22; }
        m.material = c; m.userData.hlMat = lvl === 2 ? c : null;
        if (lvl === 2) this._hlMats.push(c);
      });
      // floor outline ring for the selected object
      if (o.ring) { o.group.remove(o.ring); o.ring.geometry.dispose(); o.ring = null; }
      if (lvl === 2) {
        const r = 0.5, ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.035, 64).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0x4da3ff, transparent: true, opacity: 0.9, depthWrite: false }));
        const sx = (o.W / 2 + 0.12) / r, sz = (o.D / 2 + 0.12) / r;
        ring.scale.set(sx, 1, sz); ring.position.y = 0.004; ring.userData.hlRing = true; ring.renderOrder = 3;
        o.group.add(ring); o.ring = ring;
      }
    });
    this._dirty = true;
  }
  _selectObject(key) {
    this._state.selected = null;
    this._state.selectedObj = this._state.selectedObj === key ? null : key;
    this._applyHighlight();
    (this._floorMeshes || []).forEach((f) => this._paintFloor(f));
    this._updateLabels();
    const panel = this.$(".panel"); panel._sig = null;
    this._renderPanel();
    this._dirty = true;
  }
  _renderObjPanel(panel) {
    const o = this._objects && this._objects[this._state.selectedObj];
    if (!o) { this._state.selectedObj = null; panel.classList.add("hidden"); return; }
    const st = this._hass.states, de = this._lang === "de";
    const room = this._map.rooms.find((r) => r.id === o.room);
    const ents = o.entities.filter((id) => st[id]);
    const sig = JSON.stringify(["obj", o.key, ents.map((id) => [id, st[id].state, st[id].attributes.brightness, st[id].attributes.color_temp_kelvin, st[id].attributes.rgb_color])]);
    panel.classList.remove("hidden");
    if (panel._sig === sig && !panel._dragging) return;
    if (panel._dragging) return;
    panel._sig = sig;
    const DOM = { light: "mdi:lightbulb", switch: "mdi:toggle-switch", fan: "mdi:fan", cover: "mdi:window-shutter", media_player: "mdi:speaker", climate: "mdi:thermostat", sensor: "mdi:eye", binary_sensor: "mdi:radiobox-marked", input_boolean: "mdi:toggle-switch-outline" };
    const TOGGLE = ["light", "switch", "fan", "input_boolean", "automation", "cover", "media_player", "humidifier", "siren"];
    const fmt = (s) => (this._hass.formatEntityState ? this._hass.formatEntityState(s) : s.state);
    const rows = ents.map((id) => {
      const s = st[id], dom = id.split(".")[0], on = s.state === "on" || s.state === "open" || s.state === "playing";
      const icon = s.attributes.icon || (dom === "light" && on ? "mdi:lightbulb-on" : DOM[dom] || "mdi:information-outline");
      const bri = dom === "light" && on && s.attributes.brightness != null ? Math.round(s.attributes.brightness / 2.55) : null;
      const ct = dom === "light" && on && s.attributes.color_temp_kelvin ? s.attributes.color_temp_kelvin : null;
      const ctMin = s.attributes.min_color_temp_kelvin || 2000, ctMax = s.attributes.max_color_temp_kelvin || 6500;
      const col = dom === "light" && on ? `rgb(${lightRGB(s).map((v) => Math.round(v * 255)).join(",")})` : "";
      return `<div class="ent ${on ? "on" : ""}" data-id="${id}">
        <div class="ent-row"><span class="ent-ic" style="${col ? `background:${col};color:#000` : ""}"><ha-icon icon="${icon}"></ha-icon></span>
          <button class="ent-tx" data-more="${id}"><span>${escapeHtml(s.attributes.friendly_name || id)}</span><small>${escapeHtml(fmt(s))}${bri != null ? ` · ${bri} %` : ""}${ct ? ` · ${ct} K` : ""}</small></button>
          ${TOGGLE.includes(dom) ? `<button class="ent-tg ${on ? "on" : ""}" data-tg="${id}"><ha-icon icon="mdi:power"></ha-icon></button>` : ""}</div>
        ${bri != null ? `<label class="sl"><ha-icon icon="mdi:brightness-6"></ha-icon><input type="range" min="1" max="100" value="${bri}" data-bri="${id}"></label>` : ""}
        ${ct ? `<label class="sl ct"><ha-icon icon="mdi:thermometer"></ha-icon><input type="range" min="${ctMin}" max="${ctMax}" step="50" value="${ct}" data-ct="${id}"></label>` : ""}
      </div>`;
    }).join("");
    panel.innerHTML = `<div class="p-head"><ha-icon icon="mdi:sofa-single-outline"></ha-icon>
        <div class="p-title"><div>${escapeHtml(o.name)}</div><small>${room ? escapeHtml(room.name) : ""}</small></div>
        <button class="close"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="p-ents">${rows || `<div class="muted">–</div>`}</div>`;
    panel.querySelector(".close").onclick = () => this._selectObject(null);
    panel.querySelectorAll("[data-more]").forEach((b) => (b.onclick = () => this._moreInfo(b.dataset.more)));
    panel.querySelectorAll("[data-tg]").forEach((b) => (b.onclick = () => {
      const id = b.dataset.tg, dom = id.split(".")[0];
      if (dom === "cover") this._hass.callService("cover", "toggle", {}, { entity_id: id });
      else if (dom === "media_player") this._hass.callService("media_player", "media_play_pause", {}, { entity_id: id });
      else this._hass.callService("homeassistant", "toggle", {}, { entity_id: id });
    }));
    const slide = (sel, fn) => panel.querySelectorAll(sel).forEach((inp) => {
      inp.addEventListener("pointerdown", () => (panel._dragging = true));
      inp.addEventListener("change", () => { panel._dragging = false; fn(inp); });
    });
    slide("[data-bri]", (i) => this._hass.callService("light", "turn_on", { brightness_pct: +i.value }, { entity_id: i.dataset.bri }));
    slide("[data-ct]", (i) => this._hass.callService("light", "turn_on", { color_temp_kelvin: +i.value }, { entity_id: i.dataset.ct }));
  }
  _select(id) {
    if (this._state.selectedObj) { this._state.selectedObj = null; this._applyHighlight(); }
    this._state.selectedObj = null;
    this._state.selected = this._state.selected === id ? null : id;
    this._confirmClean = false;
    (this._floorMeshes || []).forEach((f) => this._paintFloor(f));
    this._updateLabels();
    this._renderPanel();
    this._dirty = true;
  }
  _renderPanel() {
    const panel = this.$(".panel");
    if (this._state.selectedObj) return this._renderObjPanel(panel);
    const r = this._map && this._map.rooms.find((x) => x.id === this._state.selected);
    if (!r) { panel.classList.add("hidden"); return; }
    panel.classList.remove("hidden");
    const st = this._hass.states;
    const c = this._roomClimate(r), b = this._roomBinary(r), area = this._areaFor(r);
    const lights = this._roomLightsList(r).filter((id) => st[id]);
    const sig = JSON.stringify([r.id, c, b, lights.map((l) => [l, st[l].state, st[l].attributes.brightness]), this._confirmClean, area && area.area_id]);
    if (panel._sig === sig) return;
    panel._sig = sig;
    const name = (id) => (st[id].attributes.friendly_name || id).replace(area ? new RegExp(`^${escapeRe(area.name)}\\s*`, "i") : /^$/, "");
    panel.innerHTML = `
      <div class="p-head">
        <ha-icon icon="${r.icon}"></ha-icon>
        <div class="p-title"><div>${escapeHtml(r.name)}</div><small>${area ? `${this.t("area")}: ${escapeHtml(area.name)}` : ""}</small></div>
        <button class="close"><ha-icon icon="mdi:close"></ha-icon></button>
      </div>
      <div class="p-chips">
        ${c.temp != null ? `<button class="chip" data-more="${c.tId}"><ha-icon icon="mdi:thermometer"></ha-icon>${c.temp.toFixed(1)} ${c.tUnit}</button>` : ""}
        ${c.hum != null ? `<button class="chip" data-more="${c.hId}"><ha-icon icon="mdi:water-percent"></ha-icon>${Math.round(c.hum)} %</button>` : ""}
        ${b.motion ? `<span class="chip warn"><ha-icon icon="mdi:motion-sensor"></ha-icon>${this.t("motion")}</span>` : ""}
        ${b.open ? `<span class="chip warn"><ha-icon icon="mdi:door-open"></ha-icon>${b.open} ${this.t("open")}</span>` : ""}
      </div>
      <div class="p-lights">
        ${lights.length ? lights.map((id) => `
          <button class="light ${st[id].state === "on" ? "on" : ""}" data-toggle="${id}">
            <ha-icon icon="${st[id].state === "on" ? "mdi:lightbulb-on" : "mdi:lightbulb-outline"}"></ha-icon>
            <span>${escapeHtml(name(id))}</span>
            ${st[id].state === "on" && st[id].attributes.brightness ? `<small>${Math.round(st[id].attributes.brightness / 2.55)}%</small>` : ""}
          </button>`).join("") : `<div class="muted">${this.t("no_lights")}</div>`}
      </div>
      <button class="clean ${this._confirmClean ? "confirm" : ""}"><ha-icon icon="mdi:robot-vacuum"></ha-icon>${this._confirmClean ? this.t("confirm") : this.t("clean_room")}</button>`;
    panel.querySelector(".close").onclick = () => this._select(null);
    panel.querySelectorAll("[data-toggle]").forEach((btn) => (btn.onclick = () => this._hass.callService("homeassistant", "toggle", { entity_id: btn.dataset.toggle })));
    panel.querySelectorAll("[data-more]").forEach((btn) => (btn.onclick = () => this._moreInfo(btn.dataset.more)));
    panel.querySelector(".clean").onclick = () => {
      if (!this._confirmClean) { this._confirmClean = true; panel._sig = null; this._renderPanel(); clearTimeout(this._confirmT); this._confirmT = setTimeout(() => { this._confirmClean = false; panel._sig = null; this._renderPanel(); }, 4000); return; }
      this._confirmClean = false;
      this._hass.callService("dreame_vacuum", "vacuum_clean_segment", { segments: [r.id] }, { entity_id: this._config.vacuum_entity });
      panel._sig = null; this._renderPanel();
    };
  }
  _moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
  }
  _focusRobot() {
    if (!this._robot || !this._robot.visible || !this._libs) return;
    const T = this._libs.THREE;
    const wp = this._robot.getWorldPosition(new T.Vector3());
    // keep the current viewing direction, come in close and a bit from above
    const dir = this.camera.position.clone().sub(this.controls.target); dir.y = 0;
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize().multiplyScalar(1.25);
    const off = new T.Vector3(dir.x, 1.05, dir.z);
    this._state.follow = false;
    this._camTween = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), off, k: 0, dur: 1.3 };
    if (this._state.wallMode === 0) { this._state.wallMode = 1; }
    this._syncToolbar();
    this._dirty = true;
  }
  _vacAction(act) {
    const svc = { start: "start", pause: "pause", dock: "return_to_base" }[act];
    this._hass.callService("vacuum", svc, {}, { entity_id: this._config.vacuum_entity });
  }
  _tool(tool) {
    const s = this._state;
    switch (tool) {
      case "walls": s.wallMode = (s.wallMode + 1) % WALL_MODES.length; break;
      case "top": s.top = !s.top; this._fitView(); break;
      case "path": s.showPath = !s.showPath; if (this._pathGroup) this._pathGroup.visible = s.showPath; break;
      case "scan": s.scan = !s.scan; if (this._map) this._buildScan(); break;
      case "climate": s.climate = !s.climate; (this._floorMeshes || []).forEach((f) => this._paintFloor(f)); break;
      case "follow": if (s.follow) s.follow = false; else { this._focusRobot(); return; } break;
      case "fit": s.follow = false; this._fitView(); break;
    }
    this._syncToolbar();
    this._dirty = true;
  }
  _syncToolbar() {
    const s = this._state, q = (t) => this.$(`[data-tool="${t}"]`);
    q("walls").querySelector("ha-icon").setAttribute("icon", WALL_MODES[s.wallMode].icon);
    q("top").querySelector("ha-icon").setAttribute("icon", s.top ? "mdi:floor-plan" : "mdi:axis-arrow");
    q("path").classList.toggle("on", s.showPath);
    q("scan").classList.toggle("on", s.scan);
    q("climate").classList.toggle("on", s.climate);
    q("follow").classList.toggle("on", s.follow);
  }

  /* ---------- loop */
  _startLoop() {
    if (this._raf || !this.renderer || !this._visible) return;
    let last = performance.now();
    const tick = (now) => {
      this._raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      // smooth camera flight towards the robot, then hand over to follow mode
      if (this._camTween && this._robot) {
        const tw = this._camTween, T = this._libs.THREE;
        tw.k = Math.min(1, tw.k + dt / tw.dur);
        const e = tw.k < 0.5 ? 4 * tw.k ** 3 : 1 - (-2 * tw.k + 2) ** 3 / 2;
        const wp = this._robot.getWorldPosition(new T.Vector3());
        const t1 = wp, p1 = wp.clone().add(tw.off);
        this.controls.target.lerpVectors(tw.t0, t1, e);
        this.camera.position.lerpVectors(tw.p0, p1, e);
        if (tw.k >= 1) { this._camTween = null; this._state.follow = true; this._syncToolbar(); }
      }
      let anim = this.controls.update() || !!this._camTween;
      if (this._state.selectedObj && this._hlMats && this._hlMats.length) {
        const k = 0.5 + 0.5 * Math.sin(now / 320);
        this._hlMats.forEach((mt) => { if (mt.emissive) mt.emissiveIntensity = 0.25 + 0.35 * k; });
        const o = this._objects && this._objects[this._state.selectedObj];
        if (o && o.ring) { o.ring.material.opacity = 0.55 + 0.4 * k; const sc = 1 + 0.03 * k; o.ring.scale.x = ((o.W / 2 + 0.12) / 0.5) * sc; o.ring.scale.z = ((o.D / 2 + 0.12) / 0.5) * sc; }
        anim = true;
      }
      // wall height animation
      const target = this._targetWallH();
      if (this._wallH != null && Math.abs(this._wallH - target) > 0.002) { this._wallH += (target - this._wallH) * Math.min(1, dt * 8); this._applyWallHeight(this._wallH); anim = true; }
      // robot motion
      if (this._robot && this._robotTarget) {
        const p = this._robot.position, t = this._robotTarget, k = Math.min(1, dt * 3);
        const dx = t.x - p.x, dz = t.z - p.z;
        let da = t.a - this._robot.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(dx) + Math.abs(dz) + Math.abs(da) > 0.001) { p.x += dx * k; p.z += dz * k; this._robot.rotation.y += da * k; anim = true; }
        const ring = this._robot.userData.ring;
        const ud = this._robot.userData;
        const mode = this._mode || "idle";
        const sweeping = mode === "vacuum" || mode === "both", mopping = mode === "mop" || mode === "both";
        if (this._cleaning) {
          ring.material.opacity = 0.3 + 0.22 * Math.sin(now / 300);
          ud.lds.rotation.y += dt * 9;
          anim = true;
        } else if (ring.material.opacity) { ring.material.opacity = 0; anim = true; }
        if (sweeping) ud.brush.rotation.y -= dt * 16;
        if (mopping || mode === "washing") ud.mops.forEach((mp, i) => (mp.rotation.y += dt * (i ? 11 : -11)));
        { const r = ud.mops[1], ext = mopping ? Math.max(0, Math.sin(now / 1100)) * 0.05 : 0; if (Math.abs(r.position.z - (r.userData.baseZ + ext)) > 0.0005) { r.position.z += (r.userData.baseZ + ext - r.position.z) * Math.min(1, dt * 5); anim = true; } }
        // mop pads lift into the body while only vacuuming / driving
        const mopY = mopping || mode === "washing" || mode === "drying" ? 0.004 : 0.022;
        ud.mops.forEach((mp) => { if (Math.abs(mp.position.y - mopY) > 0.0005) { mp.position.y += (mopY - mp.position.y) * Math.min(1, dt * 4); anim = true; } });
        if (this._tickFx(dt, now, sweeping, mopping, mode)) anim = true;
        if (this._state.follow) {
          const wp = this._robot.getWorldPosition(new this._libs.THREE.Vector3());
          const d = wp.sub(this.controls.target).multiplyScalar(Math.min(1, dt * 2.5));
          if (d.lengthSq() > 1e-7) { this.controls.target.add(d); this.camera.position.add(d); anim = true; }
        }
      }
      if (anim || this._dirty) {
        this._dirty = false;
        this.renderer.render(this.scene, this.camera);
        this._positionLabels();
      }
    };
    this._raf = requestAnimationFrame(tick);
  }
}

/* Real light colour as linear-ish RGB 0..1: rgb_color, else hs/xy derived rgb, else colour temperature, else warm white. */
function lightRGB(s) {
  const a = (s && s.attributes) || {};
  const mode = a.color_mode;
  const kelvin = a.color_temp_kelvin || (a.color_temp ? 1e6 / a.color_temp : null);
  if ((mode === "color_temp" || !a.rgb_color) && kelvin) return kelvinToRGB(kelvin);
  if (Array.isArray(a.rgb_color)) return a.rgb_color.map((v) => v / 255);
  return kelvinToRGB(2700);
}
const lightLevel = (s) => (s && s.attributes && s.attributes.brightness != null ? Math.max(0.03, s.attributes.brightness / 255) : 1);
function kelvinToRGB(k) {
  const t = Math.max(1000, Math.min(40000, k)) / 100;
  let r, g, b;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); b = 255; }
  return [r, g, b].map((v) => Math.max(0, Math.min(255, v)) / 255);
}
/* Average normals of vertices that share a position, so soft-bevelled extrusions shade smoothly. */
function smoothNormals(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, acc = new Map();
  const key = (i) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i); let a = acc.get(k); if (!a) acc.set(k, (a = [0, 0, 0]));
    a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i);
  }
  for (let i = 0; i < pos.count; i++) {
    const a = acc.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1;
    nor.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
  nor.needsUpdate = true;
}
const furnitureKey = (f) => `${Math.round(f.x)},${Math.round(f.y)}`;
const FURNITURE_KINDS = ["bed", "nightstand", "dining", "table", "desk", "coffee", "sofa", "lsofa", "fridge", "wardrobe", "toilet", "tub", "washer", "tv", "chair", "generic"];
function furnitureKind(f) {
  if (f.kindOverride) return f.kindOverride;
  const n = norm(f.name);
  const rules = [
    [/nacht|bedside|night/, "nightstand"], [/bett|bed/, "bed"], [/ess|dining/, "dining"], [/couchtisch|coffee|tea table|beistell/, "coffee"],
    [/l-f|l-sh|l sofa|ecksofa|corner/, "lsofa"], [/sofa|couch/, "sofa"], [/kühl|fridge|refrig/, "fridge"], [/toilet|wc/, "toilet"],
    [/wanne|bathtub|tub/, "tub"], [/wasch|washing|dryer|trockner/, "washer"], [/schreib|desk/, "desk"], [/tv|fernseh/, "tv"],
    [/schrank|wardrobe|cabinet|closet|kommode/, "wardrobe"], [/stuhl|chair/, "chair"], [/tisch|table/, "table"],
  ];
  for (const [re, k] of rules) if (re.test(n)) return k;
  return { 1: "bed", 2: "bed", 6: "dining", 7: "nightstand", 8: "coffee", 9: "toilet", 14: "fridge", 23: "sofa", 24: "lsofa" }[f.typeId] || "generic";
}
function tempColor(THREE, t) {
  const stops = [[16, 0x3d7bfd], [19, 0x41c7c7], [21, 0x7bd36b], [23, 0xffc045], [26, 0xff5a4e]];
  if (t <= stops[0][0]) return new THREE.Color(stops[0][1]);
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
    return new THREE.Color(c0).lerp(new THREE.Color(c1), (t - t0) / (t1 - t0));
  }
  return new THREE.Color(stops[stops.length - 1][1]);
}
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const STYLE = `
:host { display:block; }
ha-card { overflow:hidden; position:relative; height:100%; display:flex; flex-direction:column; background: var(--ha-card-background, var(--card-background-color)); }
.summary { flex:0 0 auto; display:flex; gap:10px; padding:12px 12px 10px; overflow-x:auto; overflow-y:hidden; scroll-snap-type:x proximity; scrollbar-width:none;
  -webkit-overflow-scrolling:touch; overscroll-behavior-x:contain; mask-image: linear-gradient(90deg, transparent 0, #000 12px, #000 calc(100% - 24px), transparent 100%); }
.summary::-webkit-scrollbar { display:none; }
.summary.hidden, .summary:empty { display:none; }
.tile { position:relative; flex:0 0 auto; min-width:150px; max-width:240px; display:flex; align-items:center; gap:10px; padding:10px 14px 10px 10px; border:none; cursor:pointer;
  border-radius:16px; scroll-snap-align:start; text-align:left; font:inherit; color: var(--primary-text-color); overflow:hidden;
  background: var(--secondary-background-color, #f2f3f5); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary-text-color) 6%, transparent); transition: transform .15s, background .2s; user-select:none; }
.tile:hover { transform: translateY(-1px); }
.tile:active { transform: scale(.98); }
.t-ic { flex:0 0 auto; width:38px; height:38px; border-radius:12px; display:grid; grid-auto-flow:column; place-items:center; gap:0; padding:0 4px; box-sizing:border-box; min-width:38px; width:auto;
  background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); color: var(--secondary-text-color); }
.t-ic ha-icon { --mdc-icon-size: 21px; }
.t-tx { display:flex; flex-direction:column; min-width:0; }
.t-name { font-size:11px; color: var(--secondary-text-color); white-space:nowrap; }
.t-val { font-size:15px; font-weight:600; white-space:nowrap; }
.t-sub { font-size:11px; color: var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:170px; }
.t-prog { position:absolute; left:0; bottom:0; height:3px; width:var(--p); background: currentColor; opacity:.55; border-radius:0 3px 3px 0; }
.tile.active .t-ic { color:#fff; }
.tile.active.m-vacuum .t-ic, .tile.active.m-both .t-ic { background:#4da3ff; } .tile.active.m-mop .t-ic { background:#21b8ad; }
.tile.m-vacuum.active, .tile.m-both.active { color: var(--primary-text-color); } .tile.m-vacuum .t-prog, .tile.m-both .t-prog { background:#4da3ff; } .tile.m-mop .t-prog { background:#21b8ad; }
.tile.lit .t-ic { background:#f5b740; } .tile.heat .t-ic, .tile.active:not([class*="m-"]):not(.lit):not(.sun):not(.warn):not(.media) .t-ic { background: var(--primary-color); }
.tile.sun .t-ic { background:#f0a21a; } .tile.warn .t-ic { background: var(--error-color, #db4437); } .tile.media .t-ic { background:#9b6bff; }
.tile.m-vacuum ha-icon[icon="mdi:fan"], .tile.m-both ha-icon[icon="mdi:fan"] { animation: spin 1s linear infinite; }
.tile.m-mop ha-icon[icon="mdi:water"], .tile.m-both ha-icon[icon="mdi:water"] { animation: drip 1.1s ease-in-out infinite; }
.tile.sun ha-icon { animation: breathe 3s ease-in-out infinite; }
.sheet { position:absolute; top:10px; left:50%; transform:translateX(-50%); z-index:4; width:min(360px, calc(100% - 24px)); max-height:60%; display:flex; flex-direction:column; border-radius:18px; padding:10px 12px;
  box-sizing:border-box; background: color-mix(in srgb, var(--card-background-color,#fff) 94%, transparent); backdrop-filter: blur(10px); box-shadow:0 8px 28px rgba(0,0,0,.25); color: var(--primary-text-color);
  transition: opacity .2s, transform .2s; }
.sheet.hidden { opacity:0; pointer-events:none; transform:translate(-50%, -8px); }
.sheet-head { display:flex; align-items:center; gap:8px; padding-bottom:6px; } .sheet-head b { flex:1; font-size:14px; }
.sheet-act { border:none; border-radius:10px; padding:6px 10px; cursor:pointer; font:inherit; font-size:12px; font-weight:600; background: var(--primary-color); color: var(--text-primary-color,#fff); }
.sheet-list { overflow:auto; display:flex; flex-direction:column; gap:4px; }
.sheet-row { display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; border-radius:12px; cursor:pointer; text-align:left; font:inherit; font-size:13px; color:inherit; background: var(--secondary-background-color,#eee); }
.sheet-row span { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; } .sheet-row small { opacity:.7; }
.sheet-row > ha-icon:first-child { color:#e9a23b; } .sheet-row .pw { padding:4px; border-radius:8px; background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
.stage { position:relative; width:100%; flex:1 1 auto; min-height:280px; background: radial-gradient(ellipse at 50% 35%, color-mix(in srgb, var(--primary-color) 7%, var(--card-background-color, #fff)) 0%, var(--card-background-color, #fff) 70%); }
.canvas-host { position:absolute; inset:0; }
.canvas-host canvas { width:100% !important; height:100% !important; display:block; touch-action:none; cursor:grab; }
.canvas-host canvas:active { cursor:grabbing; }
.labels { position:absolute; inset:0; pointer-events:none; overflow:hidden; }
.label { position:absolute; left:0; top:0; pointer-events:auto; cursor:pointer; padding:4px 10px; border-radius:14px; white-space:nowrap;
  background: color-mix(in srgb, var(--card-background-color, #fff) 82%, transparent); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  box-shadow: 0 2px 8px rgba(0,0,0,.15); color: var(--primary-text-color); font-size: 12px; line-height: 1.3; transition: box-shadow .2s, background .2s; }
.pin { position:absolute; left:0; top:0; height:1.5px; transform-origin:0 50%; pointer-events:none;
  background: color-mix(in srgb, var(--primary-text-color, #222) 45%, transparent); }
.pin::before { content:""; position:absolute; left:-3px; top:-2.25px; width:6px; height:6px; border-radius:50%; background: inherit; }
.station-label { border-left: 3px solid #9aa0a8; }
.station-label.st-washing { border-left-color:#2f7cf6; } .station-label.st-drying { border-left-color:#ffa53d; } .station-label.st-emptying { border-left-color:#b06bff; }
.station-label.st-draining { border-left-color:#34c6e8; } .station-label.st-returning { border-left-color:#4da3ff; } .station-label.st-charging { border-left-color:#3ddc84; }
.station-label.st-washing .l-name ha-icon { animation: wobble .9s ease-in-out infinite; } .station-label.st-drying .l-name ha-icon { animation: spin 1.2s linear infinite; }
.station-label.st-emptying .l-name ha-icon { animation: wobble .4s ease-in-out infinite; } .station-label.st-charging .l-name ha-icon, .station-label .st-charging ha-icon { animation: breathe 2s ease-in-out infinite; color:#3ddc84; }
.label.lit { box-shadow: 0 0 0 2px rgba(255,190,90,.7), 0 2px 10px rgba(255,170,60,.35); }
.label.selected { background: var(--primary-color); color: var(--text-primary-color, #fff); }
.label.motion::after { content:""; position:absolute; top:-3px; right:-3px; width:9px; height:9px; border-radius:50%; background:#ff5a4e; animation: pulse 1.2s infinite; }
@keyframes pulse { 0%{box-shadow:0 0 0 0 rgba(255,90,78,.6)} 100%{box-shadow:0 0 0 10px rgba(255,90,78,0)} }
.l-name { display:flex; align-items:center; gap:4px; font-weight:600; }
.l-info { display:flex; gap:8px; opacity:.85; }
.l-info:empty { display:none; }
.l-info span { display:inline-flex; align-items:center; gap:1px; }
.l-info .on { color:#e9a23b; } .l-info .warn { color: var(--error-color, #db4437); }
ha-icon { --mdc-icon-size: 16px; }
.l-info ha-icon { --mdc-icon-size: 13px; }
.hud { position:absolute; display:flex; gap:6px; z-index:2; }
.top-left { top:12px; left:12px; flex-direction:column; align-items:flex-start; }
.status { display:flex; align-items:center; gap:8px; padding:8px 12px; border-radius:14px; background: color-mix(in srgb, var(--card-background-color,#fff) 85%, transparent); backdrop-filter: blur(8px); box-shadow:0 2px 8px rgba(0,0,0,.12); color: var(--primary-text-color); }
.status > ha-icon { --mdc-icon-size: 22px; color: var(--secondary-text-color); }
.status > ha-icon.active { color: #3ddc84; animation: spin 2.5s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.st-main { font-weight:600; font-size:13px; } .st-sub { font-size:11px; color: var(--secondary-text-color); display:flex; gap:8px; align-items:center; margin-top:2px; }
.mode { display:inline-flex; align-items:center; gap:3px; padding:1px 7px 1px 4px; border-radius:9px; font-weight:600; background: var(--secondary-background-color, #eee); }
.mode ha-icon { --mdc-icon-size: 13px; }
.m-vacuum, .m-both { color:#4da3ff; } .m-mop { color:#21b8ad; } .m-washing { color:#2f7cf6; } .m-drying { color:#f0942a; } .m-charging, .m-docked { color:#2fbf71; }
.m-vacuum ha-icon[icon="mdi:fan"], .m-both ha-icon[icon="mdi:fan"], .m-drying ha-icon { animation: spin 1s linear infinite; }
.m-mop ha-icon[icon="mdi:water"], .m-both ha-icon[icon="mdi:water"] { animation: drip 1.1s ease-in-out infinite; }
.m-washing ha-icon { animation: wobble .9s ease-in-out infinite; }
.m-charging ha-icon { animation: breathe 2s ease-in-out infinite; }
@keyframes drip { 0%,100% { transform: translateY(-1px) scale(1); } 50% { transform: translateY(2px) scale(.85,1.1); } }
@keyframes wobble { 0%,100% { transform: rotate(-8deg); } 50% { transform: rotate(8deg); } }
@keyframes breathe { 0%,100% { opacity:.45; } 50% { opacity:1; } }
.vac-actions, .toolbar { display:flex; gap:6px; }
.toolbar { top:12px; right:12px; flex-direction:column; }
.hud button { width:36px; height:36px; border-radius:12px; border:none; cursor:pointer; display:grid; place-items:center; color: var(--primary-text-color);
  background: color-mix(in srgb, var(--card-background-color,#fff) 85%, transparent); backdrop-filter: blur(8px); box-shadow:0 2px 8px rgba(0,0,0,.12); }
.hud button:hover { background: color-mix(in srgb, var(--primary-color) 18%, var(--card-background-color,#fff)); }
.hud button.on { background: var(--primary-color); color: var(--text-primary-color,#fff); }
.hud button ha-icon { --mdc-icon-size: 20px; }
.panel { position:absolute; left:12px; bottom:12px; width:min(320px, calc(100% - 24px)); z-index:3; padding:12px; border-radius:18px; box-sizing:border-box;
  background: color-mix(in srgb, var(--card-background-color,#fff) 92%, transparent); backdrop-filter: blur(10px); box-shadow:0 6px 24px rgba(0,0,0,.2); color: var(--primary-text-color);
  transition: transform .25s ease, opacity .25s ease; }
.panel.hidden { transform: translateY(20px); opacity:0; pointer-events:none; }
.p-head { display:flex; align-items:center; gap:10px; }
.p-head > ha-icon { --mdc-icon-size: 26px; color: var(--primary-color); }
.p-title { flex:1; font-weight:600; font-size:16px; } .p-title small { display:block; font-weight:400; font-size:11px; color: var(--secondary-text-color); }
.panel button { font: inherit; color: inherit; }
.close { border:none; background:transparent; cursor:pointer; padding:4px; border-radius:8px; }
.p-chips { display:flex; flex-wrap:wrap; gap:6px; margin:10px 0 6px; } .p-chips:empty { display:none; }
.chip { display:inline-flex; align-items:center; gap:4px; padding:4px 10px; border-radius:12px; border:none; font-size:12px; cursor:pointer; background: var(--secondary-background-color, #eee); }
.chip.warn { color: var(--error-color, #db4437); cursor:default; }
.p-lights { display:grid; grid-template-columns: repeat(auto-fill, minmax(130px,1fr)); gap:6px; margin:8px 0 10px; max-height: 180px; overflow:auto; }
.p-ents { display:flex; flex-direction:column; gap:8px; margin:10px 0 2px; max-height:260px; overflow:auto; }
.ent { padding:8px; border-radius:14px; background: var(--secondary-background-color, #eee); }
.ent-row { display:flex; align-items:center; gap:8px; }
.ent-ic { width:34px; height:34px; border-radius:11px; display:grid; place-items:center; flex:0 0 auto; background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
.ent.on .ent-ic { background:#f5b740; color:#000; }
.ent-tx { flex:1; min-width:0; display:flex; flex-direction:column; align-items:flex-start; border:none; background:none; cursor:pointer; padding:0; text-align:left; }
.ent-tx span { font-size:13px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; } .ent-tx small { font-size:11px; color: var(--secondary-text-color); }
.ent-tg { width:34px; height:34px; border-radius:11px; border:none; cursor:pointer; display:grid; place-items:center; background: color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
.ent-tg.on { background: var(--primary-color); color: var(--text-primary-color, #fff) !important; }
.sl { display:flex; align-items:center; gap:6px; margin-top:6px; } .sl ha-icon { --mdc-icon-size:16px; color: var(--secondary-text-color); }
.sl input { flex:1; accent-color: var(--primary-color); } .sl.ct input { accent-color:#f0a040; }
.light { display:flex; align-items:center; gap:6px; padding:8px 10px; border-radius:12px; border:none; cursor:pointer; text-align:left; font-size:12px; background: var(--secondary-background-color, #eee); }
.light span { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; } .light small { opacity:.7; }
.light.on { background: rgba(255, 193, 7, .22); } .light.on ha-icon { color:#e9a23b; }
.muted { font-size:12px; color: var(--secondary-text-color); grid-column: 1/-1; }
.clean { width:100%; display:flex; align-items:center; justify-content:center; gap:8px; padding:10px; border:none; border-radius:12px; cursor:pointer; font-weight:600;
  background: var(--primary-color); color: var(--text-primary-color,#fff) !important; }
.clean.confirm { background: var(--warning-color, #ff9800); }
.overlay { position:absolute; inset:0; display:grid; place-items:center; color: var(--secondary-text-color); font-size:14px; pointer-events:none; text-align:center; padding:20px; }
.overlay.hidden { display:none; }
@media (max-width: 500px) { .vac-actions button, .toolbar button { width:32px; height:32px; } .label { font-size:11px; padding:3px 8px; } }
`;

/* Raw map data from the Tasshack integration (gzipped JSON). */
async function fetchRawMap(hass, ent) {
  const tryFetch = async (url, withAuth) => {
    // the browser caches this endpoint aggressively -> always bypass the HTTP cache
    const r = withAuth ? await hass.fetchWithAuth(url, { cache: "no-store" }) : await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = new Uint8Array(await r.arrayBuffer());
    let text;
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
      text = await new Response(stream).text();
    } else text = new TextDecoder().decode(buf);
    return JSON.parse(text);
  };
  try {
    return await tryFetch(`/api/camera_map_data_proxy/${ent}?v=${Date.now()}`, true);
  } catch (e) {
    const tok = hass.states[ent] && hass.states[ent].attributes.access_token;
    if (!tok) throw e;
    return await tryFetch(`/api/camera_map_data_proxy/${ent}?token=${tok}&v=${Date.now()}`, false);
  }
}

/* ----------------------------------------------------------- visual editor */
const ED = {
  de: { general: "Allgemein", summary: "Kacheln oben", rooms: "Räume", furniture: "Möbel", custom: "Eigene Möbel", add: "Möbel hinzufügen", remove: "Entfernen",
    map_entity: "Karten-Kamera", vacuum_entity: "Saugroboter", height: "Höhe (CSS, z. B. 560px)", wall_height: "Wandhöhe", wall_mode: "Start-Wandmodus",
    robot_color: "Roboterfarbe", robot_heading_offset: "Roboter-Drehkorrektur (°)", rotation: "Kartendrehung (°, leer = wie App)",
    show_path: "Reinigungspfad", show_furniture: "Möbel", show_obstacles: "Hindernisse", show_labels: "Raumlabels", show_summary: "Kachelleiste anzeigen",
    summary_tiles: "Kacheln (Reihenfolge = Auswahl)", solar_power: "Solarleistung", solar_battery: "Speicher-Ladestand", grid_power: "Netzleistung", weather_entity: "Wetter",
    area: "HA-Bereich (leer = Roboter-Zuordnung)", lights: "Lichter (leer = aus Bereich)", temperature: "Temperatursensor", humidity: "Feuchtesensor", binary_sensors: "Tür/Fenster/Bewegung",
    kind: "Typ", mirror: "Gespiegelt (Ottomane andere Seite)", rotate: "Zusätzlich drehen", hidden: "Ausblenden", light: "Licht dieses Objekts (z. B. Nachttischlampe)", entities: "Weitere Entitäten (Antippen zeigt Steuerung)", shape: "Form", color: "Farbe", accent: "Akzentfarbe (Beine/Rahmen)", name: "Name", x: "X (mm)", y: "Y (mm)", width: "Breite (mm)", depth: "Tiefe (mm)", angle: "Winkel (°)",
    loading: "Lade Kartendaten …", hint: "Leere Felder nutzen die automatischen Werte aus Roboter-Karte und HA-Bereichen." },
  en: { general: "General", summary: "Top tiles", rooms: "Rooms", furniture: "Furniture", custom: "Custom furniture", add: "Add furniture", remove: "Remove",
    map_entity: "Map camera", vacuum_entity: "Vacuum", height: "Height (CSS, e.g. 560px)", wall_height: "Wall height", wall_mode: "Initial wall mode",
    robot_color: "Robot colour", robot_heading_offset: "Robot heading offset (°)", rotation: "Map rotation (°, empty = like app)",
    show_path: "Cleaning path", show_furniture: "Furniture", show_obstacles: "Obstacles", show_labels: "Room labels", show_summary: "Show tile strip",
    summary_tiles: "Tiles (order = selection)", solar_power: "Solar power", solar_battery: "Battery level", grid_power: "Grid power", weather_entity: "Weather",
    area: "HA area (empty = robot mapping)", lights: "Lights (empty = from area)", temperature: "Temperature sensor", humidity: "Humidity sensor", binary_sensors: "Door/window/motion",
    kind: "Type", mirror: "Mirrored (ottoman other side)", rotate: "Extra rotation", hidden: "Hide", light: "Light of this object (e.g. bedside lamp)", entities: "More entities (tap shows controls)", shape: "Shape", color: "Colour", accent: "Accent colour (legs/frame)", name: "Name", x: "X (mm)", y: "Y (mm)", width: "Width (mm)", depth: "Depth (mm)", angle: "Angle (°)",
    loading: "Loading map data …", hint: "Empty fields use the automatic values from the robot map and HA areas." },
};
const TILE_TYPES = ["vacuum", "lights", "climate", "solar", "openings", "media", "weather", "persons"];
const sel = (options) => ({ select: { mode: "dropdown", options: options.map((o) => (typeof o === "string" ? { value: o, label: o } : o)) } });

class Dreame3DCardEditor extends HTMLElement {
  setConfig(config) { this._config = { ...config }; this._update(); }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first || !this._map) this._loadMap();
    this.shadowRoot && this.shadowRoot.querySelectorAll("ha-form").forEach((f) => (f.hass = hass));
    if (first) this._update();
  }
  get L() { return ED[(this._hass && (this._hass.locale && this._hass.locale.language || this._hass.language) || "en").startsWith("de") ? "de" : "en"]; }

  async _loadMap() {
    if (this._loadingMap || !this._hass || !this._config || !this._config.map_entity) return;
    const cam = this._hass.states[this._config.map_entity]; if (!cam) return;
    this._loadingMap = true;
    let raw = null;
    try { raw = await fetchRawMap(this._hass, this._config.map_entity); } catch (e) { /* attributes only */ }
    this._map = parseMap(raw, cam.attributes);
    this._loadingMap = false;
    this._structure = null;
    this._update();
  }

  _emit() {
    const clean = (o) => {
      if (Array.isArray(o)) return o.map(clean);
      if (o && typeof o === "object") {
        const r = {};
        for (const [k, v] of Object.entries(o)) {
          const c = clean(v);
          if (c === undefined || c === "" || c === null || (Array.isArray(c) && !c.length && k !== "custom_furniture") || (typeof c === "object" && !Array.isArray(c) && !Object.keys(c).length)) continue;
          r[k] = c;
        }
        return r;
      }
      return o;
    };
    const config = clean(this._config);
    if (Array.isArray(config.custom_furniture) && !config.custom_furniture.length) delete config.custom_furniture;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }

  _schemas() {
    const L = this.L;
    const general = [
      { name: "map_entity", selector: { entity: { domain: "camera" } } },
      { name: "vacuum_entity", selector: { entity: { domain: "vacuum" } } },
      { type: "grid", name: "", schema: [
        { name: "height", selector: { text: {} } },
        { name: "wall_height", selector: { number: { min: 1, max: 4, step: 0.05, mode: "box", unit_of_measurement: "m" } } },
        { name: "wall_mode", selector: sel([{ value: "full", label: "Full" }, { value: "half", label: "Half" }, { value: "low", label: "Low" }]) },
        { name: "robot_color", selector: sel([{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]) },
        { name: "robot_heading_offset", selector: { number: { min: -180, max: 180, step: 90, mode: "box" } } },
        { name: "rotation", selector: { number: { min: 0, max: 270, step: 90, mode: "box" } } },
      ] },
      { type: "grid", name: "", schema: ["show_path", "show_furniture", "show_obstacles", "show_labels"].map((n) => ({ name: n, selector: { boolean: {} } })) },
    ];
    const summary = [
      { name: "show_summary", selector: { boolean: {} } },
      { name: "summary", selector: { select: { multiple: true, mode: "list", options: TILE_TYPES.map((t) => ({ value: t, label: this._tileLabel(t) })) } } },
      { type: "grid", name: "", schema: [
        { name: "solar_power", selector: { entity: { domain: "sensor", device_class: "power" } } },
        { name: "solar_battery", selector: { entity: { domain: "sensor", device_class: "battery" } } },
        { name: "grid_power", selector: { entity: { domain: "sensor", device_class: "power" } } },
        { name: "weather_entity", selector: { entity: { domain: "weather" } } },
      ] },
    ];
    const room = [
      { name: "area", selector: { area: {} } },
      { name: "lights", selector: { entity: { domain: "light", multiple: true } } },
      { type: "grid", name: "", schema: [
        { name: "temperature", selector: { entity: { domain: "sensor", device_class: "temperature" } } },
        { name: "humidity", selector: { entity: { domain: "sensor", device_class: "humidity" } } },
      ] },
      { name: "binary_sensors", selector: { entity: { domain: "binary_sensor", multiple: true } } },
    ];
    const kinds = sel(FURNITURE_KINDS);
    const furn = [{ type: "grid", name: "", schema: [
      { name: "kind", selector: kinds },
      { name: "rotate", selector: sel([{ value: "0", label: "0°" }, { value: "90", label: "90°" }, { value: "180", label: "180°" }, { value: "270", label: "270°" }]) },
      { name: "mirror", selector: { boolean: {} } },
      { name: "hidden", selector: { boolean: {} } },
    ] }, { type: "grid", name: "", schema: [
      { name: "shape", selector: sel([{ value: "auto", label: "Auto" }, { value: "rect", label: "▭" }, { value: "round", label: "◯" }, { value: "oval", label: "⬭" }]) },
      { name: "height", selector: { number: { min: 0.1, max: 2.5, step: 0.01, mode: "box", unit_of_measurement: "m" } } },
      { name: "width", selector: { number: { min: 100, max: 5000, step: 10, mode: "box", unit_of_measurement: "mm" } } },
      { name: "depth", selector: { number: { min: 100, max: 5000, step: 10, mode: "box", unit_of_measurement: "mm" } } },
      { name: "color", selector: { color_rgb: {} } },
      { name: "accent", selector: { color_rgb: {} } },
    ] }, { name: "name", selector: { text: {} } },
    { name: "light", selector: { entity: { domain: "light" } } }, { name: "entities", selector: { entity: { multiple: true } } }];
    const custom = [{ type: "grid", name: "", schema: [
      { name: "kind", selector: kinds },
      { name: "mirror", selector: { boolean: {} } },
      ...["x", "y", "width", "depth"].map((n) => ({ name: n, selector: { number: { mode: "box", step: 10 } } })),
      { name: "angle", selector: { number: { min: 0, max: 359, step: 15, mode: "box" } } },
    ] }];
    return { general, summary, room, furn, custom };
  }
  _tileLabel(t) { return (I18N[this.L === ED.de ? "de" : "en"] || I18N.en)["t_" + t] || t; }

  _update() {
    if (!this._config || !this._hass) return;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    const m = this._map;
    const structure = JSON.stringify([!!m, m && m.rooms.map((r) => r.id), m && m.furniture.map(furnitureKey), (this._config.custom_furniture || []).length]);
    if (structure !== this._structure) { this._structure = structure; this._render(); }
    else this._syncData();
  }

  _syncData() {
    const c = this._config;
    this.shadowRoot.querySelectorAll("ha-form").forEach((f) => {
      const k = f.dataset.kind, id = f.dataset.id;
      f.data = this._dataFor(k, id, c);
    });
  }
  _dataFor(kind, id, c) {
    if (kind === "general") return { wall_mode: "half", robot_color: "dark", show_path: true, show_furniture: true, show_obstacles: true, show_labels: true, height: "560px", wall_height: 2.5, ...c };
    if (kind === "summary") return { show_summary: c.show_summary !== false, summary: Array.isArray(c.summary) ? c.summary.map((t) => (typeof t === "string" ? t : t.type)) : TILE_TYPES, ...pick(c, ["solar_power", "solar_battery", "grid_power", "weather_entity"]) };
    if (kind === "room") return { ...((c.rooms || {})[id] || {}) };
    if (kind === "furn") { const o = { ...((c.furniture || {})[id] || {}) }; if (o.rotate != null) o.rotate = String(o.rotate); if (!o.kind) { const f = this._map.furniture.find((x) => furnitureKey(x) === id); if (f) o.kind = furnitureKind(f); } return o; }
    if (kind === "custom") return { ...((c.custom_furniture || [])[+id] || {}) };
    return {};
  }

  _render() {
    const L = this.L, S = this._schemas(), m = this._map;
    const root = this.shadowRoot;
    root.innerHTML = `<style>
      .sec { border:1px solid var(--divider-color, #ddd); border-radius:12px; margin:0 0 12px; overflow:hidden; }
      .sec > summary { cursor:pointer; padding:12px 14px; font-weight:600; list-style:none; display:flex; align-items:center; gap:8px; }
      .sec > summary::-webkit-details-marker { display:none; }
      .sec > summary::before { content:"▸"; transition: transform .2s; } .sec[open] > summary::before { transform: rotate(90deg); }
      .body { padding:0 14px 14px; display:flex; flex-direction:column; gap:12px; }
      .item { border:1px solid var(--divider-color, #e3e3e3); border-radius:10px; padding:10px; }
      .item h4 { margin:0 0 8px; font-size:13px; display:flex; align-items:center; gap:6px; } .item h4 small { color: var(--secondary-text-color); font-weight:400; }
      .hint { font-size:12px; color: var(--secondary-text-color); }
      button.act { align-self:flex-start; border:none; border-radius:10px; padding:8px 12px; cursor:pointer; font:inherit; background: var(--primary-color); color: var(--text-primary-color, #fff); }
      button.rm { margin-left:auto; border:none; background:transparent; color: var(--error-color, #db4437); cursor:pointer; font:inherit; font-size:12px; }
    </style>
    <details class="sec" open><summary>${L.general}</summary><div class="body" data-slot="general"></div></details>
    <details class="sec"><summary>${L.summary}</summary><div class="body" data-slot="summary"></div></details>
    <details class="sec"><summary>${L.rooms}</summary><div class="body" data-slot="rooms">${m ? `<div class="hint">${L.hint}</div>` : `<div class="hint">${L.loading}</div>`}</div></details>
    <details class="sec"><summary>${L.furniture}</summary><div class="body" data-slot="furn">${m ? "" : `<div class="hint">${L.loading}</div>`}</div></details>
    <details class="sec"><summary>${L.custom}</summary><div class="body" data-slot="custom"></div></details>`;
    const mk = (kind, id, schema, host, title) => {
      const wrap = document.createElement("div");
      if (title) { wrap.className = "item"; wrap.innerHTML = `<h4>${title}</h4>`; }
      const f = document.createElement("ha-form");
      f.hass = this._hass; f.schema = schema; f.dataset.kind = kind; f.dataset.id = id;
      f.data = this._dataFor(kind, id, this._config);
      f.computeLabel = (s) => L[s.name] || s.name;
      f.addEventListener("value-changed", (e) => this._changed(kind, id, e.detail.value));
      wrap.appendChild(f); host.appendChild(wrap);
      return wrap;
    };
    const slot = (n) => root.querySelector(`[data-slot="${n}"]`);
    mk("general", "", S.general, slot("general"));
    mk("summary", "", S.summary, slot("summary"));
    if (m) {
      m.rooms.forEach((r) => mk("room", String(r.id), S.room, slot("rooms"), `<ha-icon icon="${r.icon}"></ha-icon>${escapeHtml(r.name)} <small>#${r.id}</small>`));
      m.furniture.forEach((f) => { const k = furnitureKey(f); mk("furn", k, S.furn, slot("furn"), `${escapeHtml(f.name || furnitureKind(f))} <small>${(f.w / 10) | 0}×${(f.h / 10) | 0} cm · ${k}</small>`); });
    }
    (this._config.custom_furniture || []).forEach((c, i) => {
      const w = mk("custom", String(i), S.custom, slot("custom"), `#${i + 1} <button class="rm" data-rm="${i}">${L.remove}</button>`);
      w.querySelector("[data-rm]").onclick = () => { const list = [...(this._config.custom_furniture || [])]; list.splice(i, 1); this._config = { ...this._config, custom_furniture: list }; this._structure = null; this._emit(); this._update(); };
    });
    const add = document.createElement("button");
    add.className = "act"; add.textContent = `+ ${L.add}`;
    add.onclick = () => {
      const r = m && m.rooms[0];
      const list = [...(this._config.custom_furniture || []), { kind: "wardrobe", x: Math.round(r ? r.cx : 0), y: Math.round(r ? r.cy : 0), width: 1000, depth: 600, angle: 0 }];
      this._config = { ...this._config, custom_furniture: list }; this._structure = null; this._emit(); this._update();
    };
    slot("custom").appendChild(add);
  }

  _changed(kind, id, value) {
    const c = { ...this._config };
    if (kind === "general") Object.assign(c, value);
    else if (kind === "summary") {
      const { show_summary, summary, ...rest } = value;
      c.show_summary = show_summary;
      c.summary = summary && summary.length && summary.join() !== TILE_TYPES.join() ? summary : undefined;
      for (const k of ["solar_power", "solar_battery", "grid_power", "weather_entity"]) c[k] = rest[k];
    } else if (kind === "room") c.rooms = { ...(c.rooms || {}), [id]: value };
    else if (kind === "furn") {
      const f = this._map.furniture.find((x) => furnitureKey(x) === id);
      const v = { ...value };
      if (f && v.kind === furnitureKind(f)) delete v.kind; // keep auto type
      if (v.rotate === "0") delete v.rotate; else if (v.rotate != null) v.rotate = Number(v.rotate);
      if (!v.mirror) delete v.mirror; if (!v.hidden) delete v.hidden; if (v.shape === "auto") delete v.shape;
      c.furniture = { ...(c.furniture || {}), [id]: v };
    } else if (kind === "custom") { const list = [...(c.custom_furniture || [])]; list[+id] = value; c.custom_furniture = list; }
    this._config = c;
    this._emit();
  }
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] != null).map((k) => [k, o[k]]));
customElements.get("dreame-3d-card-editor") || customElements.define("dreame-3d-card-editor", Dreame3DCardEditor);

customElements.get("dreame-3d-card") || customElements.define("dreame-3d-card", Dreame3DCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "dreame-3d-card"))
  window.customCards.push({ type: "dreame-3d-card", name: "Dreame 3D Home", description: "Interactive 3D home generated from the Dreame vacuum map", preview: false });
console.info(`%c DREAME-3D-CARD %c ${CARD_VERSION} `, "background:#3d8bfd;color:#fff;border-radius:3px 0 0 3px", "background:#222;color:#fff;border-radius:0 3px 3px 0");
