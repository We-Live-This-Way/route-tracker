import { createServer } from "node:http";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, timingSafeEqual as timingSafeEqualBuf } from "node:crypto";
import {
  listRoutes,
  getRoute,
  createRoute,
  updateRoute,
  deleteRoute,
  insertStop,
  updateStop,
  deleteStop,
  setLocation,
  setPath,
  lockedRoute,
  customerView,
  driverRoute,
  getStops,
  newId,
  findStopByCodeHash,
  findStopByCodeHashAnyRoute,
  ensureShortId,
  setStopCodeHash,
  clearStopCode,
  createUnlock,
  getUnlock,
  getStopByShort,
} from "./lib/db.mjs";
import { geocodeAddress, routePath } from "./lib/geo.mjs";
import { normalizeCode, validateParts, hashCode, ensurePepper } from "./lib/codes.mjs";
import { WORDS, pickWord } from "./lib/words.mjs";
import { parseStopCsv } from "./lib/csv.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const publicDir = join(root, "public");

loadEnv();
ensureToken();
ensurePepper();

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";
const DRIVER_TOKEN = process.env.DRIVER_TOKEN;
const DEMO_TOKEN = process.env.DEMO_TOKEN || "demo-boca";
const DEMO_ROUTE_ID = process.env.DEMO_ROUTE_ID || "boca-demo";
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || `http://${HOST}:${PORT}`).replace(/\/$/, "");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const server = createServer(async (req, res) => {
  try {
    await handle(req, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      json(res, 500, { error: err.message || "Server error" });
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Route map listening on ${PUBLIC_BASE_URL}`);
  console.log("Driver page:  " + PUBLIC_BASE_URL + "/driver");
  console.log("Sample embed: " + PUBLIC_BASE_URL + "/embed/boca-demo");
  console.log("Demo page:    " + PUBLIC_BASE_URL + "/demo.html");
  console.log("Driver token is set in .env (not printed). Demo token is the throwaway DEMO_TOKEN.");
});

async function handle(req, res) {
  const url = new URL(req.url, PUBLIC_BASE_URL);
  const path = url.pathname;
  const method = req.method.toUpperCase();

  if (method === "OPTIONS") {
    cors(res);
    res.writeHead(204);
    res.end();
    return;
  }

  if (path === "/api/health" && method === "GET") {
    return json(res, 200, { ok: true });
  }

  if (path === "/api/words" && method === "GET") {
    const auth = driverAuth(req);
    if (!auth) return json(res, 401, { error: "Driver token required" });
    return json(res, 200, { words: WORDS, word: pickWord() });
  }

  if (path === "/api/login" && method === "POST") {
    const body = await readJson(req);
    const auth = driverAuth(req, body.token);
    if (!auth) return json(res, 401, { error: "Invalid driver token" });
    res.setHeader("Set-Cookie", cookie("driver_token", auth.token, req));
    return json(res, 200, { ok: true, role: auth.role, publicBaseUrl: PUBLIC_BASE_URL, demoRouteId: auth.role === "demo" ? DEMO_ROUTE_ID : undefined });
  }

  if (path === "/api/logout" && method === "POST") {
    res.setHeader("Set-Cookie", "driver_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
    return json(res, 200, { ok: true });
  }

  if (path === "/api/public" && method === "GET") {
    // listing public routes is not exposed
    return json(res, 404, { error: "Not found" });
  }

  // Public code lookup for a homepage "Track" box: tracker code in, that customer's link out.
  // Every failure is the same generic 404, so it never reveals whether a route or stop exists.
  if (path === "/api/lookup" && method === "POST") {
    const ip = clientIp(req);
    const limited = rateLimitUnlock(ip);
    if (limited) {
      res.setHeader("Retry-After", String(limited.retryAfter));
      return json(res, 429, { error: "Too many attempts. Try again in a few minutes." });
    }
    let body = {};
    try {
      body = await readJson(req);
    } catch {
      body = {};
    }
    const normalized = normalizeCode(body.code || "");
    let stop = null;
    if (/^[A-Z]{2}\d{5}[A-Z]{3}$/.test(normalized)) {
      try {
        stop = findStopByCodeHashAnyRoute(hashCode(normalized));
      } catch {
        stop = null;
      }
    }
    if (!stop) {
      registerUnlockFailure(ip);
      return json(res, 404, { error: "Not found" });
    }
    const short = ensureShortId(stop);
    const link = PUBLIC_BASE_URL + "/t/" + encodeURIComponent(short) + "#" + normalized;
    const frameLink = PUBLIC_BASE_URL + "/frame/" + encodeURIComponent(short) + "#" + normalized;
    return json(res, 200, { short, embedUrl: link, fullUrl: frameLink });
  }

  const unlockMatch = path.match(/^\/api\/public\/([^/]+)\/unlock$/);
  if (unlockMatch && method === "POST") {
    const routeId = decodeURIComponent(unlockMatch[1]);
    const route = getRoute(routeId);
    if (!route) return json(res, 404, { error: "Route not found" });
    const limited = rateLimitUnlock(clientIp(req));
    if (limited) {
      res.setHeader("Retry-After", String(limited.retryAfter));
      return json(res, 429, { error: "Too many attempts. Try again in a few minutes." });
    }
    const body = await readJson(req);
    const normalized = normalizeCode(body.code || "");
    if (normalized.length < 6) {
      registerUnlockFailure(clientIp(req));
      return json(res, 401, { error: "Invalid code" });
    }
    let stop;
    try {
      stop = findStopByCodeHash(routeId, hashCode(normalized));
    } catch {
      registerUnlockFailure(clientIp(req));
      return json(res, 401, { error: "Invalid code" });
    }
    if (!stop) {
      registerUnlockFailure(clientIp(req));
      return json(res, 401, { error: "Invalid code" });
    }
    const token = createUnlock(routeId, stop.id);
    return json(res, 200, { token, route: customerView(route, stop) });
  }

  const publicMatch = path.match(/^\/api\/public\/([^/]+)$/);
  if (publicMatch && method === "GET") {
    const routeId = decodeURIComponent(publicMatch[1]);
    const route = getRoute(routeId);
    if (!route) return json(res, 404, { error: "Route not found" });
    cors(res);
    res.setHeader("Cache-Control", "no-store");
    const unlockToken = url.searchParams.get("token") || req.headers["x-unlock-token"] || "";
    const unlock = getUnlock(String(unlockToken));
    if (!unlock || unlock.route_id !== routeId) {
      return json(res, 200, lockedRoute(route));
    }
    const stop = getStops(routeId).find((s) => s.id === unlock.stop_id);
    if (!stop) return json(res, 200, lockedRoute(route));
    return json(res, 200, customerView(route, stop));
  }

  const trackApiUnlock = path.match(/^\/api\/t\/([^/]+)\/unlock$/);
  if (trackApiUnlock && method === "POST") {
    const shortId = decodeURIComponent(trackApiUnlock[1]);
    const stop = getStopByShort(shortId);
    if (!stop) return json(res, 404, { error: "Link not found" });
    const route = getRoute(stop.route_id);
    if (!route) return json(res, 404, { error: "Link not found" });
    const limited = rateLimitUnlock(clientIp(req));
    if (limited) {
      res.setHeader("Retry-After", String(limited.retryAfter));
      return json(res, 429, { error: "Too many attempts. Try again in a few minutes." });
    }
    const body = await readJson(req);
    const normalized = normalizeCode(body.code || "");
    if (normalized.length < 6) {
      registerUnlockFailure(clientIp(req));
      return json(res, 401, { error: "Invalid code" });
    }
    let matched;
    try {
      matched = findStopByCodeHash(stop.route_id, hashCode(normalized));
    } catch {
      registerUnlockFailure(clientIp(req));
      return json(res, 401, { error: "Invalid code" });
    }
    if (!matched || matched.id !== stop.id) {
      registerUnlockFailure(clientIp(req));
      return json(res, 401, { error: "Invalid code" });
    }
    const token = createUnlock(route.id, stop.id);
    return json(res, 200, { token, route: customerView(route, stop) });
  }

  const trackApi = path.match(/^\/api\/t\/([^/]+)$/);
  if (trackApi && method === "GET") {
    const shortId = decodeURIComponent(trackApi[1]);
    const stop = getStopByShort(shortId);
    if (!stop) return json(res, 404, { error: "Link not found" });
    const route = getRoute(stop.route_id);
    if (!route) return json(res, 404, { error: "Link not found" });
    cors(res);
    res.setHeader("Cache-Control", "no-store");
    const unlockToken = url.searchParams.get("token") || req.headers["x-unlock-token"] || "";
    const unlock = getUnlock(String(unlockToken));
    if (!unlock || unlock.stop_id !== stop.id) {
      return json(res, 200, { short: stop.short_id, title: route.title, locked: true });
    }
    return json(res, 200, customerView(route, stop));
  }

  if (path === "/api/geocode" && method === "POST") {
    const auth = driverAuth(req);
    if (!auth) return json(res, 401, { error: "Driver token required" });
    const body = await readJson(req);
    const result = await geocodeAddress(body.address || body.q);
    return json(res, 200, result);
  }

  if (path === "/api/routes" && method === "GET") {
    const auth = driverAuth(req);
    if (!auth) return json(res, 401, { error: "Driver token required" });
    const routes = auth.role === "demo" ? listRoutes().filter((r) => r.id === auth.routeId) : listRoutes();
    return json(res, 200, { routes, role: auth.role, publicBaseUrl: PUBLIC_BASE_URL, demoRouteId: auth.role === "demo" ? DEMO_ROUTE_ID : undefined });
  }

  if (path === "/api/routes" && method === "POST") {
    const auth = driverAuth(req);
    if (!auth) return json(res, 401, { error: "Driver token required" });
    if (auth.role === "demo") return json(res, 403, { error: "The demo login can only use the sample route" });
    const body = await readJson(req);
    const route = createRoute({
      title: body.title,
      privacy: body.privacy || "approximate",
    });
    return json(res, 201, driverRoute(route));
  }

  const routeMatch = path.match(/^\/api\/routes\/([^/]+)(.*)$/);
  if (routeMatch) {
    const auth = driverAuth(req);
    if (!auth) return json(res, 401, { error: "Driver token required" });
    const routeId = decodeURIComponent(routeMatch[1]);
    if (auth.role === "demo" && routeId !== auth.routeId) {
      return json(res, 403, { error: "The demo login can only use the sample route" });
    }
    const rest = routeMatch[2] || "";
    const route = getRoute(routeId);
    if (!route) return json(res, 404, { error: "Route not found" });

    if (rest === "" && method === "GET") {
      return json(res, 200, driverRoute(route));
    }
    if (rest === "" && method === "PATCH") {
      const body = await readJson(req);
      return json(res, 200, driverRoute(updateRoute(routeId, body)));
    }
    if (rest === "" && method === "DELETE") {
      if (auth.role === "demo") return json(res, 403, { error: "The demo login cannot delete the sample route" });
      deleteRoute(routeId);
      return json(res, 200, { ok: true });
    }

    if (rest === "/stops" && method === "POST") {
      const body = await readJson(req);
      const stop = await addStopFromBody(routeId, body);
      await refreshPath(routeId);
      return json(res, 201, { stop, route: driverRoute(getRoute(routeId)) });
    }

    if (rest === "/stops/bulk" && method === "POST") {
      const body = await readJson(req);
      const lines = parseAddressList(body.text || body.addresses || "");
      const added = [];
      const errors = [];
      for (const line of lines) {
        try {
          added.push(await addStopFromBody(routeId, { address: line }));
        } catch (err) {
          errors.push({ address: line, error: err.message });
        }
      }
      await refreshPath(routeId);
      return json(res, 200, { added, errors, route: driverRoute(getRoute(routeId)) });
    }

    if (rest === "/stops/import" && method === "POST") {
      const body = await readJson(req);
      let rows;
      try {
        rows = parseStopCsv(body.csv || body.text || "");
      } catch (err) {
        return json(res, 400, { error: err.message || "Could not parse CSV" });
      }
      if (!rows.length) return json(res, 400, { error: "No address rows found in the CSV" });
      const added = [];
      const errors = [];
      for (const row of rows) {
        try {
          const stop = await addStopFromBody(routeId, { address: row.address });
          let code = null;
          const hasInitials = (row.first && row.last) || (row.initials && row.initials.replace(/[^A-Za-z]/g, "").length >= 2);
          if (hasInitials && row.zip) {
            const parts = validateParts({
              first: row.first,
              last: row.last,
              initials: row.initials,
              zip: row.zip,
              word: pickWord(),
            });
            setStopCodeHash(routeId, stop.id, hashCode(parts.normalized));
            code = parts.display;
          }
          const fresh = getStops(routeId).find((s) => s.id === stop.id);
          added.push({ stop: { ...stop, shortId: fresh?.short_id, hasCode: Boolean(fresh?.code_hash) }, code });
        } catch (err) {
          errors.push({ address: row.address, error: err.message });
        }
      }
      await refreshPath(routeId);
      return json(res, 200, { added, errors, route: driverRoute(getRoute(routeId)) });
    }

    const stopMatch = rest.match(/^\/stops\/([^/]+)$/);
    if (stopMatch && method === "PATCH") {
      const body = await readJson(req);
      const stop = updateStop(routeId, decodeURIComponent(stopMatch[1]), body);
      if (!stop) return json(res, 404, { error: "Stop not found" });
      if (body.lat != null || body.lng != null || body.status) await refreshPath(routeId);
      return json(res, 200, { stop, route: driverRoute(getRoute(routeId)) });
    }
    if (stopMatch && method === "DELETE") {
      deleteStop(routeId, decodeURIComponent(stopMatch[1]));
      await refreshPath(routeId);
      return json(res, 200, { route: driverRoute(getRoute(routeId)) });
    }

    const codeMatch = rest.match(/^\/stops\/([^/]+)\/code$/);
    if (codeMatch && (method === "POST" || method === "PUT")) {
      const body = await readJson(req);
      const parts = validateParts({
        first: body.first,
        last: body.last,
        initials: body.initials,
        zip: body.zip,
        word: body.word,
      });
      const stop = setStopCodeHash(routeId, decodeURIComponent(codeMatch[1]), hashCode(parts.normalized));
      if (!stop) return json(res, 404, { error: "Stop not found" });
      return json(res, 200, {
        route: driverRoute(getRoute(routeId)),
        code: parts.display,
        hasCode: true,
        shortId: stop.short_id,
        path: "/t/" + stop.short_id,
      });
    }
    if (codeMatch && method === "DELETE") {
      const stop = clearStopCode(routeId, decodeURIComponent(codeMatch[1]));
      if (!stop) return json(res, 404, { error: "Stop not found" });
      return json(res, 200, { route: driverRoute(getRoute(routeId)), hasCode: false });
    }

    if (rest === "/location" && method === "POST") {
      const body = await readJson(req);
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return json(res, 400, { error: "lat and lng are required" });
      }
      const loc = setLocation(routeId, {
        lat,
        lng,
        heading: numOrNull(body.heading),
        accuracy: numOrNull(body.accuracy),
        speed: numOrNull(body.speed),
      });
      return json(res, 200, { location: loc });
    }

    if (rest === "/path" && method === "POST") {
      await refreshPath(routeId);
      return json(res, 200, { route: driverRoute(getRoute(routeId)) });
    }

    return json(res, 404, { error: "Not found" });
  }

  if (path === "/embed.js") {
    return sendFile(res, join(publicDir, "embed.js"), {
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    });
  }

  const embedMatch = path.match(/^\/embed\/([^/]+)$/);
  if (embedMatch && method === "GET") {
    const route = getRoute(decodeURIComponent(embedMatch[1]));
    if (!route) return sendFile(res, join(publicDir, "missing.html"), {}, 404);
    return sendFile(res, join(publicDir, "embed.html"), {
      "Cache-Control": "no-store",
      "Content-Security-Policy": "frame-ancestors *",
    });
  }

  if (path === "/driver" || path === "/driver.html") {
    return sendFile(res, join(publicDir, "driver.html"), { "Cache-Control": "no-store" });
  }

  if (path === "/" || path === "/index.html") {
    return sendFile(res, join(publicDir, "index.html"));
  }

  if (path === "/demo" || path === "/demo.html") {
    return sendFile(res, join(publicDir, "demo.html"), { "Cache-Control": "no-store" });
  }

  const trackPage = path.match(/^\/t\/([^/]+)$/);
  if (trackPage && method === "GET") {
    const stop = getStopByShort(decodeURIComponent(trackPage[1]));
    if (!stop) return sendFile(res, join(publicDir, "missing.html"), {}, 404);
    return sendFile(res, join(publicDir, "track.html"), {
      "Cache-Control": "no-store",
      "Content-Security-Policy": "frame-ancestors *",
    });
  }

  const framePage = path.match(/^\/frame\/([^/]+)$/);
  if (framePage && method === "GET") {
    const stop = getStopByShort(decodeURIComponent(framePage[1]));
    if (!stop) return sendFile(res, join(publicDir, "missing.html"), {}, 404);
    return sendFile(res, join(publicDir, "frame.html"), {
      "Cache-Control": "no-store",
      "Content-Security-Policy": "frame-ancestors *",
    });
  }

  // static
  if (method === "GET") {
    const safe = safePublicPath(path);
    if (safe && existsSync(safe)) return sendFile(res, safe);
  }

  json(res, 404, { error: "Not found" });
}

async function addStopFromBody(routeId, body) {
  let lat = numOrNull(body.lat);
  let lng = numOrNull(body.lng);
  let address = (body.address || "").trim() || null;
  let label = (body.label || "").trim() || null;
  if ((lat == null || lng == null) && address) {
    const geo = await geocodeAddress(address);
    lat = geo.lat;
    lng = geo.lng;
    if (!label) label = shortLabel(address, geo.displayName);
  }
  if (lat == null || lng == null) {
    throw new Error("Need an address or lat/lng");
  }
  return insertStop(routeId, {
    id: body.id || newId("st"),
    address,
    label,
    lat,
    lng,
    status: body.status || "pending",
    done_at: body.done_at ?? null,
    position: body.position,
  });
}

async function refreshPath(routeId) {
  const stops = getStops(routeId).filter((s) => s.lat != null && s.lng != null);
  const path = await routePath(stops);
  setPath(routeId, path);
}

function parseAddressList(text) {
  return String(text)
    .split(/\r?\n|;/)
    .map((l) => l.replace(/^\s*\d+[\.)]\s*/, "").trim())
    .filter(Boolean);
}

function shortLabel(address, displayName) {
  const src = address || displayName || "";
  return src.split(",")[0].trim() || null;
}

function presentedToken(req, bodyToken) {
  if (bodyToken != null && String(bodyToken).length) return String(bodyToken);
  const header = req.headers.authorization || "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const custom = req.headers["x-driver-token"];
  return String(bearer || custom || cookieValue(req, "driver_token") || "");
}

function driverAuth(req, bodyToken) {
  const token = presentedToken(req, bodyToken);
  const adminOk = DRIVER_TOKEN && timingSafeEqual(token, DRIVER_TOKEN);
  const demoOk = DEMO_TOKEN && timingSafeEqual(token, DEMO_TOKEN);
  if (adminOk) return { role: "admin", token: DRIVER_TOKEN };
  if (demoOk) return { role: "demo", token: DEMO_TOKEN, routeId: DEMO_ROUTE_ID };
  return null;
}

function clientIp(req) {
  const cf = req.headers["cf-connecting-ip"];
  if (cf && String(cf).trim()) return String(cf).trim();
  const xff = req.headers["x-forwarded-for"];
  if (xff) return String(xff).split(",")[0].trim();
  return req.socket?.remoteAddress || "unknown";
}

const unlockFailures = new Map();
const UNLOCK_WINDOW_MS = 10 * 60 * 1000;
const UNLOCK_MAX = 5;

function rateLimitUnlock(ip) {
  const now = Date.now();
  const list = (unlockFailures.get(ip) || []).filter((t) => now - t < UNLOCK_WINDOW_MS);
  unlockFailures.set(ip, list);
  if (list.length >= UNLOCK_MAX) {
    const retryAfter = Math.ceil((list[0] + UNLOCK_WINDOW_MS - now) / 1000);
    return { retryAfter: Math.max(1, retryAfter) };
  }
  return null;
}

function registerUnlockFailure(ip) {
  const now = Date.now();
  const list = (unlockFailures.get(ip) || []).filter((t) => now - t < UNLOCK_WINDOW_MS);
  list.push(now);
  unlockFailures.set(ip, list);
}

function cookieValue(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

function cookie(name, value, req) {
  const https =
    (req && String(req.headers["x-forwarded-proto"] || "").includes("https")) ||
    PUBLIC_BASE_URL.startsWith("https:");
  const secure = https ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`;
}

function timingSafeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) {
    timingSafeEqualBuf(right, right);
    return false;
  }
  return timingSafeEqualBuf(left, right);
}

function numOrNull(v) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Driver-Token, X-Unlock-Token");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
}

function json(res, status, body) {
  cors(res);
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendFile(res, file, headers = {}, status = 200) {
  const data = readFileSync(file);
  res.writeHead(status, {
    "Content-Type": TYPES[extname(file)] || "application/octet-stream",
    "Content-Length": data.length,
    ...headers,
  });
  res.end(data);
}

function safePublicPath(path) {
  if (path.includes("..")) return null;
  const resolved = normalize(join(publicDir, path.replace(/^\/+/, "")));
  if (!resolved.startsWith(publicDir)) return null;
  return resolved;
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new Error("Request too large");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function loadEnv() {
  const envPath = join(root, ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

function ensureToken() {
  if (process.env.DRIVER_TOKEN && process.env.DRIVER_TOKEN !== "change-me-to-a-long-random-string") {
    return;
  }
  const token = randomBytes(24).toString("base64url");
  process.env.DRIVER_TOKEN = token;
  const envPath = join(root, ".env");
  let existing = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
  if (/^DRIVER_TOKEN=/m.test(existing)) {
    existing = existing.replace(/^DRIVER_TOKEN=.*$/m, `DRIVER_TOKEN=${token}`);
  } else {
    if (existing && !existing.endsWith("\n")) existing += "\n";
    existing += `DRIVER_TOKEN=${token}\n`;
    if (!/^PORT=/m.test(existing)) existing += "PORT=8787\n";
    if (!/^PUBLIC_BASE_URL=/m.test(existing)) existing += "PUBLIC_BASE_URL=http://127.0.0.1:8787\n";
    if (!/^NOMINATIM_USER_AGENT=/m.test(existing)) {
      existing += "NOMINATIM_USER_AGENT=BodyCamRouteMap/0.1 (https://welivethisway.com)\n";
    }
  }
  writeFileSync(envPath, existing, { mode: 0o600 });
  console.log("Generated a driver token and wrote it to .env (file not printed).");
}

export { PUBLIC_BASE_URL, PORT, HOST };
