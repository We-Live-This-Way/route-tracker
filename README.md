# Route tracker

A map-only live delivery route you can drop on any website. Drivers load stops and share phone GPS. Customers type a short code (or open a direct link) and see only their own stop, the driver, and the route up to them — with no extra screens to click through.

This repository has two parts:

- [`server/`](server/) — a small Node.js 22+ app (no separate database to install)
- [`android/`](android/) — **Route Driver**, a simple Android app for CSV import, customer links, and background location

There is a full, plain-language guide in [docs/MANUAL.md](docs/MANUAL.md).

![Sample map box on a website](docs/images/embed-in-iframe.png)

## Quick start (server)

```bash
cd server
cp .env.example .env
# Put a long random string in DRIVER_TOKEN. Set PUBLIC_BASE_URL to your public HTTPS origin.
node server.mjs
```

In another terminal:

```bash
cd server
node scripts/seed-sample.mjs   # public Boca Raton landmarks, not real customers
```

Then open:

- Driver page: http://127.0.0.1:8787/driver
- Sample embed: http://127.0.0.1:8787/embed/boca-demo
- Sample host page: http://127.0.0.1:8787/demo.html

Put HTTPS in front of the process for real use. Details are in the [manual](docs/MANUAL.md#self-hosting-the-server).

## Quick start (Android)

A **debug-signed test build** of Route Driver is attached to the [latest GitHub release](https://github.com/We-Live-This-Way/route-tracker/releases). It is meant for trying the app on your own phone, not as a Play Store package.

1. Install the APK (allow that source if Android asks).
2. Enter your public server URL and driver token, then tap **Save and connect**.
3. Import a CSV (see the [sample](samples/boca-demo-customers.csv)) or add codes with **New word**.
4. Tap **Start sharing location**, and exempt the app from battery optimization so it keeps working with the screen off.

Building from source is described in [`android/README.md`](android/README.md).

## Embed snippet

```html
<iframe
  src="https://YOUR-HOST/embed/ROUTE_ID"
  title="Live delivery route"
  loading="lazy"
  allowfullscreen
  style="width:100%;height:420px;border:0;border-radius:12px;display:block"
></iframe>
```

Or:

```html
<script src="https://YOUR-HOST/embed.js" data-route="ROUTE_ID" data-height="420px"></script>
```

## Customer codes

`first initial` + `last initial` + `5-digit ZIP` + a random 3-letter word, for example `AM33432SKY`. Send the full link (`/t/…#CODE`) in a private message. Send the short link (no `#CODE`) if other people might see it.

## License

MIT. See [LICENSE](LICENSE).
