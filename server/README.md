# Route map

A map-only live delivery route you can drop on any website. Customers see the driver, numbered stops, and the route line with no extra screens to click through.

This is a small self-hosted app. The full guide is in [docs/MANUAL.md](../docs/MANUAL.md). The driver pastes stops and shares phone GPS from a protected page. A public `/embed/<routeId>` page is a full-bleed map meant for an iframe.

## Why this exists

Spoke Route Planner can share a live progress link (`progress.spoke.com`), but on a phone that page opens the stop list first. Customers have to tap through to the map. Spoke does not document a map-only URL parameter or an official embed snippet. The paid Spoke Dispatch product has an API and webhooks, but the solo driver app does not.

This app is a stand-alone alternative. It does not scrape Spoke.

## Quick start

Needs Node 22 or later (uses the built-in `node:sqlite` module).

```bash
cd server
cp .env.example .env
# Put a long random string in DRIVER_TOKEN. Leave it blank and the server will generate one into .env.
npm start
```

In another terminal:

```bash
npm run seed          # sample public Boca Raton places, not real customers
```

Then open:

- Driver page: `http://127.0.0.1:8787/driver`
- Sample embed: `http://127.0.0.1:8787/embed/boca-demo`
- Demo host page: `http://127.0.0.1:8787/`

The driver token lives in `.env`. Do not commit that file or paste the token into a public page.

## Driver flow

1. Open `/driver` on your phone and unlock it with the driver token (stored in the tab for the rest of the session).
2. Create a route, or use an existing one.
3. Add stops one at a time, or paste a list (one address per line). Addresses are geocoded with [Nominatim](https://nominatim.openstreetmap.org/) on the server, one request per second, with results cached. You can also later add coordinates directly through the API.
4. Choose privacy: **approximate** (default) rounds pins to about 100 meters and never sends street addresses to the public map. **Exact** keeps precise coordinates; labels are optional and still omitted unless you set them.
5. Tap **Share my location**. Keep this page open while you drive. The phone posts GPS about every 15 seconds.
6. Mark stops done as you finish them.
7. Copy the iframe or script-tag snippet onto your site.

The public map is at `/embed/<routeId>` and polls for updates every 10 seconds.

## Embed snippets

Iframe:

```html
<iframe
  src="https://YOUR-HOST/embed/ROUTE_ID"
  title="Live delivery route"
  loading="lazy"
  allowfullscreen
  style="width:100%;height:420px;border:0;border-radius:12px;display:block"
></iframe>
```

Script tag (injects a responsive iframe):

```html
<script src="https://YOUR-HOST/embed.js" data-route="ROUTE_ID" data-height="420px"></script>
```

The embed page sends `Content-Security-Policy: frame-ancestors *` so other sites can iframe it. You can tighten that to your domain later.

## Privacy

Customer street addresses are stored for the driver only. The public API does not return addresses when privacy is `approximate`. Coordinates are rounded to 3 decimal degrees (roughly 110 meters). The sample seed uses public park and campus names only.

## Geocoding and the route line

- Nominatim is used only from the server, with a custom `User-Agent`, a 1 request/second queue, and a local cache, per the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/).
- The route line is requested from the public OSRM demo server and cached. If that request fails, the map falls back to straight lines between stops.
- Leaflet 1.9.4 is vendored in `public/vendor/leaflet` so the embed does not depend on a JS CDN.
- Map tiles are OpenStreetMap, with attribution shown on the embed.

Do not point a browser autocomplete widget directly at nominatim.openstreetmap.org.

## Configuration

See `.env.example`. Important variables:

| Variable | Purpose |
| --- | --- |
| `DRIVER_TOKEN` | Secret that unlocks the driver page and write APIs |
| `PORT` | Defaults to `8787` |
| `PUBLIC_BASE_URL` | Used in logs; the snippets use the page origin |
| `NOMINATIM_USER_AGENT` | Identifies this app to Nominatim |
| `OSRM_URL` | Optional, if you run your own router |

## Data

SQLite file: `data/routes.db` (created on first run, gitignored).

## License

MIT
