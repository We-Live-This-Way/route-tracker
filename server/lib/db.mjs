import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "data");
mkdirSync(dataDir, { recursive: true });

export const dbPath = join(dataDir, "routes.db");
export const db = new DatabaseSync(dbPath);

db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");
db.exec(`
CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  privacy TEXT NOT NULL DEFAULT 'approximate',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stops (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  address TEXT,
  label TEXT,
  lat REAL,
  lng REAL,
  status TEXT NOT NULL DEFAULT 'pending',
  done_at INTEGER,
  FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS locations (
  route_id TEXT PRIMARY KEY,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  heading REAL,
  accuracy REAL,
  speed REAL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS geocode_cache (
  query TEXT PRIMARY KEY,
  lat REAL,
  lng REAL,
  display_name TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS route_paths (
  route_id TEXT PRIMARY KEY,
  geojson TEXT,
  duration_seconds INTEGER,
  distance_meters INTEGER,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS unlocks (
  token TEXT PRIMARY KEY,
  route_id TEXT NOT NULL,
  stop_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
`);

const stopCols = db.prepare("PRAGMA table_info(stops)").all().map((c) => c.name);
if (!stopCols.includes("code_hash")) {
  db.exec("ALTER TABLE stops ADD COLUMN code_hash TEXT");
}
if (!stopCols.includes("short_id")) {
  db.exec("ALTER TABLE stops ADD COLUMN short_id TEXT");
}
db.exec(
  "CREATE UNIQUE INDEX IF NOT EXISTS stops_route_code_hash ON stops(route_id, code_hash) WHERE code_hash IS NOT NULL"
);
db.exec("CREATE INDEX IF NOT EXISTS stops_code_hash ON stops(code_hash) WHERE code_hash IS NOT NULL");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS stops_short_id ON stops(short_id) WHERE short_id IS NOT NULL");
backfillShortIds();

function backfillShortIds() {
  const missing = db.prepare("SELECT id FROM stops WHERE short_id IS NULL OR short_id = ''").all();
  const upd = db.prepare("UPDATE stops SET short_id = ? WHERE id = ?");
  for (const row of missing) upd.run(generateShortId(), row.id);
}

export function generateShortId() {
  const alphabet = "abcdefghijkmnopqrstuvwxyz23456789";
  for (let attempt = 0; attempt < 20; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    let id = "";
    for (const b of bytes) id += alphabet[b % alphabet.length];
    const taken = db.prepare("SELECT 1 FROM stops WHERE short_id = ?").get(id);
    if (!taken) return id;
  }
  throw new Error("Could not allocate a short link id");
}

export function getStopByShort(shortId) {
  if (!shortId) return null;
  return db.prepare("SELECT * FROM stops WHERE short_id = ?").get(String(shortId));
}

export function ensureShortId(stop) {
  if (!stop) return null;
  if (stop.short_id) return stop.short_id;
  const short = generateShortId();
  db.prepare("UPDATE stops SET short_id = ? WHERE id = ?").run(short, stop.id);
  stop.short_id = short;
  return short;
}

export function now() {
  return Date.now();
}

export function newId(prefix = "") {
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  return prefix ? `${prefix}_${id}` : id;
}

export function listRoutes() {
  return db
    .prepare(
      `SELECT r.*,
        (SELECT COUNT(*) FROM stops s WHERE s.route_id = r.id) AS stop_count,
        (SELECT COUNT(*) FROM stops s WHERE s.route_id = r.id AND s.status = 'done') AS done_count,
        (SELECT updated_at FROM locations l WHERE l.route_id = r.id) AS location_at
       FROM routes r
       ORDER BY r.updated_at DESC`
    )
    .all();
}

export function getRoute(id) {
  return db.prepare("SELECT * FROM routes WHERE id = ?").get(id);
}

export function getStops(routeId) {
  return db
    .prepare("SELECT * FROM stops WHERE route_id = ? ORDER BY position ASC, rowid ASC")
    .all(routeId);
}

export function getLocation(routeId) {
  return db.prepare("SELECT * FROM locations WHERE route_id = ?").get(routeId);
}

export function getPath(routeId) {
  return db.prepare("SELECT * FROM route_paths WHERE route_id = ?").get(routeId);
}

export function touchRoute(id) {
  db.prepare("UPDATE routes SET updated_at = ? WHERE id = ?").run(now(), id);
}

export function createRoute({ id, title, privacy = "approximate" }) {
  const t = now();
  const routeId = id || newId("rt");
  db.prepare(
    "INSERT INTO routes (id, title, privacy, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
  ).run(routeId, title || "Today's route", privacy, t, t);
  return getRoute(routeId);
}

export function updateRoute(id, fields) {
  const route = getRoute(id);
  if (!route) return null;
  const title = fields.title ?? route.title;
  const privacy = fields.privacy ?? route.privacy;
  if (!["exact", "approximate"].includes(privacy)) {
    throw new Error("privacy must be exact or approximate");
  }
  db.prepare("UPDATE routes SET title = ?, privacy = ?, updated_at = ? WHERE id = ?").run(
    title,
    privacy,
    now(),
    id
  );
  return getRoute(id);
}

export function deleteRoute(id) {
  db.prepare("DELETE FROM unlocks WHERE route_id = ?").run(id);
  db.prepare("DELETE FROM route_paths WHERE route_id = ?").run(id);
  db.prepare("DELETE FROM locations WHERE route_id = ?").run(id);
  db.prepare("DELETE FROM stops WHERE route_id = ?").run(id);
  db.prepare("DELETE FROM routes WHERE id = ?").run(id);
}

export function insertStop(routeId, stop) {
  const stops = getStops(routeId);
  const position = stop.position ?? stops.length + 1;
  const id = stop.id || newId("st");
  const shortId = stop.short_id || generateShortId();
  db.prepare(
    `INSERT INTO stops (id, route_id, position, address, label, lat, lng, status, done_at, code_hash, short_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    routeId,
    position,
    stop.address ?? null,
    stop.label ?? null,
    stop.lat ?? null,
    stop.lng ?? null,
    stop.status ?? "pending",
    stop.done_at ?? null,
    stop.code_hash ?? null,
    shortId
  );
  touchRoute(routeId);
  return db.prepare("SELECT * FROM stops WHERE id = ?").get(id);
}

export function updateStop(routeId, stopId, fields) {
  const stop = db.prepare("SELECT * FROM stops WHERE id = ? AND route_id = ?").get(stopId, routeId);
  if (!stop) return null;
  const status = fields.status ?? stop.status;
  const doneAt =
    status === "done" ? (fields.done_at ?? stop.done_at ?? now()) : null;
  db.prepare(
    `UPDATE stops SET
      position = COALESCE(?, position),
      address = COALESCE(?, address),
      label = COALESCE(?, label),
      lat = COALESCE(?, lat),
      lng = COALESCE(?, lng),
      status = ?,
      done_at = ?
     WHERE id = ? AND route_id = ?`
  ).run(
    fields.position ?? null,
    fields.address ?? null,
    fields.label ?? null,
    fields.lat ?? null,
    fields.lng ?? null,
    status,
    doneAt,
    stopId,
    routeId
  );
  touchRoute(routeId);
  return db.prepare("SELECT * FROM stops WHERE id = ?").get(stopId);
}

export function deleteStop(routeId, stopId) {
  db.prepare("DELETE FROM unlocks WHERE stop_id = ?").run(stopId);
  db.prepare("DELETE FROM stops WHERE id = ? AND route_id = ?").run(stopId, routeId);
  const remaining = getStops(routeId);
  const upd = db.prepare("UPDATE stops SET position = ? WHERE id = ?");
  remaining.forEach((s, i) => upd.run(i + 1, s.id));
  touchRoute(routeId);
}

export function setStopCodeHash(routeId, stopId, hash) {
  const stop = db.prepare("SELECT * FROM stops WHERE id = ? AND route_id = ?").get(stopId, routeId);
  if (!stop) return null;
  ensureShortId(stop);
  db.prepare("UPDATE stops SET code_hash = ? WHERE id = ? AND route_id = ?").run(hash, stopId, routeId);
  touchRoute(routeId);
  db.prepare("DELETE FROM unlocks WHERE stop_id = ?").run(stopId);
  return db.prepare("SELECT * FROM stops WHERE id = ?").get(stopId);
}

export function clearStopCode(routeId, stopId) {
  const stop = db.prepare("SELECT * FROM stops WHERE id = ? AND route_id = ?").get(stopId, routeId);
  if (!stop) return null;
  db.prepare("UPDATE stops SET code_hash = NULL WHERE id = ? AND route_id = ?").run(stopId, routeId);
  db.prepare("DELETE FROM unlocks WHERE stop_id = ?").run(stopId);
  touchRoute(routeId);
  return db.prepare("SELECT * FROM stops WHERE id = ?").get(stopId);
}

export function findStopByCodeHash(routeId, hash) {
  return db.prepare("SELECT * FROM stops WHERE route_id = ? AND code_hash = ?").get(routeId, hash);
}

/** Public code lookup across all routes. If two routes share a code, the most recently updated route wins. */
export function findStopByCodeHashAnyRoute(hash) {
  return db
    .prepare(
      `SELECT s.* FROM stops s JOIN routes r ON r.id = s.route_id
       WHERE s.code_hash = ? ORDER BY r.updated_at DESC LIMIT 1`
    )
    .get(hash);
}

export function createUnlock(routeId, stopId, ttlMs = 12 * 60 * 60 * 1000) {
  const token = newId("un");
  const t = now();
  db.prepare(
    "INSERT INTO unlocks (token, route_id, stop_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
  ).run(token, routeId, stopId, t, t + ttlMs);
  return token;
}

export function getUnlock(token) {
  if (!token) return null;
  const row = db.prepare("SELECT * FROM unlocks WHERE token = ?").get(token);
  if (!row) return null;
  if (row.expires_at < now()) {
    db.prepare("DELETE FROM unlocks WHERE token = ?").run(token);
    return null;
  }
  return row;
}

export function sanitizeStop(stop) {
  if (!stop) return null;
  const { code_hash, short_id, ...rest } = stop;
  return { ...rest, hasCode: Boolean(code_hash), shortId: short_id || null };
}


export function setLocation(routeId, loc) {
  const t = now();
  db.prepare(
    `INSERT INTO locations (route_id, lat, lng, heading, accuracy, speed, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(route_id) DO UPDATE SET
       lat = excluded.lat,
       lng = excluded.lng,
       heading = excluded.heading,
       accuracy = excluded.accuracy,
       speed = excluded.speed,
       updated_at = excluded.updated_at`
  ).run(
    routeId,
    loc.lat,
    loc.lng,
    loc.heading ?? null,
    loc.accuracy ?? null,
    loc.speed ?? null,
    t
  );
  touchRoute(routeId);
  return getLocation(routeId);
}

export function setPath(routeId, { geojson, durationSeconds, distanceMeters }) {
  db.prepare(
    `INSERT INTO route_paths (route_id, geojson, duration_seconds, distance_meters, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(route_id) DO UPDATE SET
       geojson = excluded.geojson,
       duration_seconds = excluded.duration_seconds,
       distance_meters = excluded.distance_meters,
       updated_at = excluded.updated_at`
  ).run(routeId, JSON.stringify(geojson), durationSeconds ?? null, distanceMeters ?? null, now());
}

export function getGeocodeCache(query) {
  return db.prepare("SELECT * FROM geocode_cache WHERE query = ?").get(query);
}

export function setGeocodeCache(query, { lat, lng, displayName }) {
  db.prepare(
    `INSERT INTO geocode_cache (query, lat, lng, display_name, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(query) DO UPDATE SET
       lat = excluded.lat,
       lng = excluded.lng,
       display_name = excluded.display_name`
  ).run(query, lat, lng, displayName ?? null, now());
}

const APPROX_DECIMALS = 3; // ~110 meters

export function roundCoord(n, decimals = APPROX_DECIMALS) {
  const f = 10 ** decimals;
  return Math.round(Number(n) * f) / f;
}

export function lockedRoute(route) {
  if (!route) return null;
  return {
    id: route.id,
    title: route.title,
    locked: true,
  };
}

export function decodePath(pathRow) {
  if (!pathRow?.geojson) return null;
  try {
    const gj = JSON.parse(pathRow.geojson);
    return (gj.coordinates || []).map(([lng, lat]) => [lat, lng]);
  } catch {
    return null;
  }
}

export function pathUpToStop(path, stop) {
  if (!stop || stop.lat == null) return path || [];
  if (!path || path.length === 0) return [[stop.lat, stop.lng]];
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < path.length; i++) {
    const d = haversineMeters(path[i][0], path[i][1], stop.lat, stop.lng);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const clipped = path.slice(0, best + 1);
  const last = clipped[clipped.length - 1];
  if (!last || last[0] !== stop.lat || last[1] !== stop.lng) {
    clipped.push([stop.lat, stop.lng]);
  }
  return clipped;
}

export function customerView(route, stop) {
  if (!route || !stop) return null;
  const stops = getStops(route.id);
  const loc = getLocation(route.id);
  const pathRow = getPath(route.id);
  const fullPath = decodePath(pathRow) || stops.filter((s) => s.lat != null).map((s) => [s.lat, s.lng]);
  const path = pathUpToStop(fullPath, stop);
  const driver = loc
    ? {
        lat: loc.lat,
        lng: loc.lng,
        heading: loc.heading,
        updatedAt: loc.updated_at,
      }
    : null;
  const earlierPending = stops.filter(
    (s) => s.position < stop.position && s.status !== "done" && s.lat != null
  );
  let meters = 0;
  let prev = driver;
  for (const s of [...earlierPending, stop]) {
    if (prev && s.lat != null) meters += haversineMeters(prev.lat, prev.lng, s.lat, s.lng);
    prev = s;
  }
  const remainingStops = stop.status === "done" ? 0 : earlierPending.length + 1;
  const eta =
    stop.status === "done"
      ? { label: "Delivered", remainingMinutes: 0 }
      : etaChip(meters, 0, remainingStops, loc?.updated_at, "until your stop");
  return {
    id: route.id,
    title: route.title,
    locked: false,
    privacy: "customer",
    updatedAt: route.updated_at,
    driver,
    stops: [
      {
        id: stop.id,
        n: stop.position,
        lat: stop.lat,
        lng: stop.lng,
        status: stop.status,
        label: stop.status === "done" ? "Your delivery · done" : "Your stop",
      },
    ],
    path,
    next: stop.status === "done" ? null : { id: stop.id, n: stop.position },
    doneCount: stop.status === "done" ? 1 : 0,
    stopCount: 1,
    eta,
  };
}

export function driverRoute(route) {
  if (!route) return null;
  return {
    ...route,
    stops: getStops(route.id).map(sanitizeStop),
    location: getLocation(route.id) || null,
    path: getPath(route.id) || null,
  };
}

function shortAddress(address) {
  if (!address) return null;
  const first = String(address).split(",")[0].trim();
  return first || null;
}

function remainingDistanceMeters(stops, driver, pathRow) {
  const pending = stops.filter((s) => s.status !== "done");
  if (!pending.length) return 0;
  if (pathRow?.distance_meters && pathRow?.duration_seconds && stops.length) {
    const frac = pending.length / stops.length;
    return pathRow.distance_meters * frac;
  }
  let meters = 0;
  let prev = driver ? { lat: driver.lat, lng: driver.lng } : null;
  for (const s of pending) {
    if (prev) meters += haversineMeters(prev.lat, prev.lng, s.lat, s.lng);
    prev = s;
  }
  return meters;
}

function etaChip(remainingMeters, doneCount, stopCount, locUpdatedAt, suffix = "remaining") {
  if (!stopCount) return { label: "No stops yet", remainingMinutes: null };
  if (doneCount >= stopCount) return { label: "Route complete", remainingMinutes: 0 };
  const remainingStops = stopCount - doneCount;
  const driveMin = remainingMeters > 0 ? remainingMeters / 1000 / 25 * 60 : remainingStops * 8;
  const stopMin = remainingStops * 4;
  const minutes = Math.max(1, Math.round(driveMin + stopMin));
  const stale =
    locUpdatedAt && Date.now() - locUpdatedAt > 5 * 60 * 1000
      ? " · location may be stale"
      : "";
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return { label: `~${h}h ${m}m ${suffix}${stale}`, remainingMinutes: minutes };
  }
  return { label: `~${minutes} min ${suffix}${stale}`, remainingMinutes: minutes };
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
