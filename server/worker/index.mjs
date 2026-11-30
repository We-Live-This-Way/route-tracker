import { DurableObject } from "cloudflare:workers";
import { FILES } from "./gen/files.mjs";

const UNLOCK_RE = /^\/api\/(?:(public|t)\/[^/]+\/unlock|(lookup))$/;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 5; // per client (IPv4 address or IPv6 /64)
const TARGET_MAX = { t: 10, public: 30, lookup: 100 }; // per short link / per route / all code lookups, any client

function clientKey(ip) {
  if (!ip.includes(":")) return ip;
  // IPv6: one subscriber usually owns a whole /64, so rotating addresses inside it does not reset the limit.
  const parts = ip.split("::")[0].split(":");
  const full = ip.includes("::") ? [...parts, ...Array(8 - parts.length).fill("0")] : ip.split(":");
  return full.slice(0, 4).join(":") + "::/64";
}

export class RouteMap extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    globalThis.__RM_SQL = ctx.storage.sql;
    Object.assign(process.env, {
      DRIVER_TOKEN: env.DRIVER_TOKEN,
      CODE_PEPPER: env.CODE_PEPPER,
      DEMO_TOKEN: env.DEMO_TOKEN || "demo-boca",
      DEMO_ROUTE_ID: env.DEMO_ROUTE_ID || "boca-demo",
      PUBLIC_BASE_URL: env.PUBLIC_BASE_URL,
      NOMINATIM_USER_AGENT: env.NOMINATIM_USER_AGENT,
      HOST: "0.0.0.0",
      PORT: "443",
    });
    this.ready = ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(
        "CREATE TABLE IF NOT EXISTS unlock_failures (ip TEXT NOT NULL, at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS unlock_failures_ip ON unlock_failures(ip, at);"
      );
      this.app = await import("./app.mjs");
      await this.app.seedDemo();
    });
  }

  failures(key) {
    const since = Date.now() - WINDOW_MS;
    this.ctx.storage.sql.exec("DELETE FROM unlock_failures WHERE at < ?", since);
    return this.ctx.storage.sql.exec("SELECT at FROM unlock_failures WHERE ip = ? ORDER BY at", key).toArray();
  }

  async reseed() {
    await this.ready;
    await this.app.seedDemo({ force: true });
    return "ok";
  }

  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    const ip = clientKey(request.headers.get("cf-connecting-ip") || "unknown");
    const m = request.method === "POST" ? url.pathname.match(UNLOCK_RE) : null;
    const isUnlock = Boolean(m);
    const target = m ? "target:" + url.pathname : null;
    if (isUnlock) {
      // Persistent limiter (survives Durable Object eviction): 5 failed codes per 10 minutes per client,
      // plus a cap per short link / route so rotating IPs cannot brute-force one customer's code.
      const list = this.failures(ip);
      const tlist = this.failures(target);
      const kind = m[1] || m[2];
      const tmax = TARGET_MAX[kind];
      const over = list.length >= MAX_FAILS ? list[list.length - MAX_FAILS] : tlist.length >= tmax ? tlist[tlist.length - tmax] : null;
      if (over) {
        const retry = Math.max(1, Math.ceil((over.at + WINDOW_MS - Date.now()) / 1000));
        return new Response(JSON.stringify({ error: "Too many attempts. Try again in a few minutes." }), {
          status: 429,
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Retry-After": String(retry), "Access-Control-Allow-Origin": "*" },
        });
      }
    }
    const res = await runNodeHandler(request);
    if (isUnlock && (res.status === 401 || (m[2] && res.status === 404))) {
      const t = Date.now();
      this.ctx.storage.sql.exec("INSERT INTO unlock_failures (ip, at) VALUES (?, ?), (?, ?)", ip, t, target, t);
    }
    return res;
  }
}

async function runNodeHandler(request) {
  const url = new URL(request.url);
  const headers = {};
  for (const [k, v] of request.headers) headers[k.toLowerCase()] = v;
  headers["x-forwarded-proto"] = "https";
  const bodyBuf = request.method === "GET" || request.method === "HEAD" ? null : Buffer.from(await request.arrayBuffer());
  const req = {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    socket: { remoteAddress: headers["cf-connecting-ip"] || "unknown" },
    async *[Symbol.asyncIterator]() {
      if (bodyBuf && bodyBuf.length) yield bodyBuf;
    },
  };
  return await new Promise((resolve, reject) => {
    const out = new Headers();
    let status = 200;
    const res = {
      headersSent: false,
      setHeader(k, v) {
        if (Array.isArray(v)) { out.delete(k); v.forEach((x) => out.append(k, String(x))); } else out.set(k, String(v));
      },
      getHeader(k) { return out.get(k); },
      writeHead(code, hdrs = {}) {
        status = code;
        for (const [k, v] of Object.entries(hdrs)) if (k.toLowerCase() !== "content-length") this.setHeader(k, v);
        this.headersSent = true;
        return this;
      },
      end(data) {
        this.headersSent = true;
        const body = status === 204 || status === 304 || data == null ? null : data;
        resolve(new Response(body, { status, headers: out }));
      },
    };
    Promise.resolve(globalThis.__RM_HANDLER(req, res)).catch(reject);
  });
}

function vendor(path) {
  const key = path.replace(/^\//, "");
  if (!key.startsWith("vendor/") || !Object.prototype.hasOwnProperty.call(FILES, key)) return null;
  const type = key.endsWith(".js") ? "text/javascript; charset=utf-8" : key.endsWith(".css") ? "text/css; charset=utf-8" : key.endsWith(".png") ? "image/png" : "application/octet-stream";
  return new Response(Buffer.from(FILES[key], "base64"), {
    headers: { "Content-Type": type, "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" },
  });
}

function stub(env) {
  return env.ROUTE_MAP.get(env.ROUTE_MAP.idFromName("main"));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol === "http:" && request.method === "GET" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }
    if (request.method === "GET") {
      const v = vendor(url.pathname);
      if (v) return v;
    }
    return stub(env).fetch(request);
  },
  async scheduled(_event, env, ctx) {
    // Daily reset of the public demo route so visitors always see the clean sample.
    ctx.waitUntil(stub(env).reseed());
  },
};
