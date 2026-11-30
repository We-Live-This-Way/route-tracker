# Cloudflare Worker deployment (track.welivethisway.com)

The same `server.mjs` + `lib/` code runs on Cloudflare Workers inside one SQLite-backed
Durable Object (`RouteMap`, name `main`). Nothing in the Node server was rewritten:

- `shims/sqlite.mjs` maps `node:sqlite` `DatabaseSync` onto the Durable Object's synchronous `ctx.storage.sql`.
- `shims/http.mjs` captures the request handler; `index.mjs` turns each `Request` into the `req`/`res` the handler expects.
- `shims/fs.mjs` serves `public/` from a bundled file map (`gen/files.mjs`, made by `build.mjs`).
- `index.mjs` adds a persistent unlock limiter: 5 wrong codes / 10 min per client (IPv4, or IPv6 /64),
  10 per short link and 30 per route from any client. Leaflet files are served straight from the Worker.
- A daily cron (09:00 UTC) resets the public `boca-demo` sample route. Demo codes: JD33431CAT, SM33432SKY.

Build: `npm i && node build.mjs` -> `out/worker.js`. Local test: put DRIVER_TOKEN and CODE_PEPPER in `.dev.vars`,
`npx wrangler dev`, then `./e2e.sh http://localhost:8787 .dev.vars`.

Deploy: `npx wrangler deploy` with a Cloudflare API token (the config is in `wrangler.toml`), and set the
secrets once with `npx wrangler secret put DRIVER_TOKEN` and `npx wrangler secret put CODE_PEPPER`.
Keep CODE_PEPPER unchanged after customers have codes, or every existing code stops working.

Check live: `./e2e.sh https://track.welivethisway.com <file with DRIVER_TOKEN=...>` (creates and deletes a test route).
