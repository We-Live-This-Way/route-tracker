# Route tracker instruction manual

This guide covers the whole system: the map customers see, the Android driver app, the web driver page, how to embed the map on a website, and how to run the server yourself.

The sample pictures in this manual use public places in Boca Raton, Florida. They are not real customer addresses.

## What it is

Route tracker is a small, self-hosted tool for gig and local delivery drivers who want customers to see a **map and nothing else**.

You load today’s stops, share your phone’s location while you drive, and drop a map box on your website (or send a direct link). A customer unlocks **only their own stop**, sees your live position, the route up to them, and a simple time-left estimate. They do not see other customers’ addresses, names, or pins.

It does not connect to Spoke or any other routing app. You can keep using your usual navigator. This tool only needs the stop list (a CSV or typed addresses) and your phone’s GPS.

There are three pieces:

1. **The server** — stores routes, hashes customer codes, and serves the public map.
2. **The driver tools** — an Android app named Route Driver, and a web driver page in the browser.
3. **The customer view** — a map box you embed on your site, or a direct link you text or email.

## How customers see it

### On your website

Paste one line of embed code (see [Embedding the map](#embedding-the-map)) wherever you want the map to appear: a tracking page, a sidebar, the footer, as many places as you like. The box starts as a locked map with a small code field.

The customer types their code (capitalization, spaces, and dashes do not matter). After a correct code, the box shows:

- only their stop
- your live location, when you are sharing it
- the route line up to their stop
- a time-left chip, such as “about 20 min until your stop”

They never leave your page, and they never see a list of other stops.

![The map box sitting on a sample website page](images/embed-in-iframe.png)

### Direct links

Each stop also gets a short public page at `/t/<id>`.

- **Full link** (includes the code after a `#`): `https://YOUR-HOST/t/abc123xy#AM33432SKY`  
  Opens straight to that customer’s map. Use this in a **private** text or email to that customer only.
- **Short link** (no code): `https://YOUR-HOST/t/abc123xy`  
  Opens the same page but asks for the code first. Use this in a group chat, a broadcast, or anywhere other people might see the message.

The code after `#` stays in the customer’s browser. It is not sent to the server as part of the URL, and chat previews do not include it. Anyone who receives the *full* link can still open the map, which is why full links belong in one-to-one messages.

### Privacy, in plain terms

- Street addresses are stored for you, the driver, only.
- With the default **approximate** privacy, public pins are rounded to about 100 meters, and addresses are not sent to the public map.
- Codes are stored as hashes, not as the original text.
- A customer who unlocks a code sees only their stop. Other stops are not included in that response.
- Guessing codes is rate-limited. After several wrong tries, the server asks the person to wait.

![Sample public map of a Boca Raton demo route (parks and museums, not real deliveries)](images/embed-boca-demo.png)

## The Route Driver Android app

Route Driver is a simple phone app for loading stops, sharing links, and broadcasting your GPS with the screen off.

The current public APK is a **debug-signed test build**. It is fine for trying the app and for daily use on your own phone. It is not a Play Store release and is not signed with a production key.

![Route Driver on a phone, showing a code on one stop and a missing-code prompt on another. Sample public places only.](images/route-driver-app.png)

### Install

1. Download the APK from the GitHub release (see the repository README).
2. Open the file on your Android phone. If Android asks, allow installing from that source.
3. Open **Route Driver**.

### First-time setup

On the settings screen enter:

- **Server URL** — the public HTTPS address of your server, for example `https://track.example.com`. Do not use `http://127.0.0.1`; customers could not open that.
- **Driver token** — the secret from your server’s `.env` file (`DRIVER_TOKEN`). Treat it like a password. Do not paste it into a public page or a group chat.

If you are trying the bundled sample, you can use the throwaway demo token `demo-boca` against a running demo server. That login can only use the sample route `boca-demo`. It cannot create or delete routes.

Tap **Save and connect**, then pick (or create) a route.

### CSV format

The easiest way to load a day of stops is a spreadsheet saved as CSV. A header row is optional. The app and the server understand these columns:

| Column | Required? | What to put in it | Other accepted headings |
| --- | --- | --- | --- |
| address | Yes | Full address, quoted if it contains commas | addr, stop, location |
| first | For a code | First initial, one letter | first_name, first_initial |
| last | For a code | Last initial, one letter | last_name, last_initial |
| zip | For a code | 5-digit ZIP | zipcode, postal, postcode |
| order | No | Your order number, for your notes only. It is not part of the code. | order_number, order_no |
| initials | Alternative to first+last | Both initials together, such as `AM` | init, name, customer |

Example:

```csv
address,first,last,zip,order
"Boca Raton Museum of Art, 501 Plaza Real, Boca Raton, FL 33432",A,M,33432,2201
"Gumbo Limbo Nature Center, 1801 N Ocean Blvd, Boca Raton, FL 33432",K,T,33432,7740
"Sugar Sand Park, 300 S Military Trail, Boca Raton, FL 33486",R,L,33486,
```

A ready-to-download sample (public Boca Raton landmarks only) is in this repository: [samples/boca-demo-customers.csv](../samples/boca-demo-customers.csv).

You can also import a file that has **only addresses**. The stops will still be added and geocoded. They just will not get a customer code until you tap **New word** and enter initials and ZIP. The app warns you about this before it uploads, and after import it tells you how many stops still need a code.

To import: tap **Import CSV**, or share a `.csv` file into Route Driver from Files, Drive, or email.

### Customer codes

A code is:

**first initial + last initial + 5-digit ZIP + a random 3-letter English word**

Example: `AM33432SKY`. Spaces and dashes are optional when the customer types it (`am 33432 sky` works). The word comes from a fixed list of common, inoffensive words on the server. **New word** picks a different word and replaces the previous code.

The server stores only a hash of the code. The app keeps the readable code on the phone (encrypted) so you can share it later. If you set a code on the web driver page and then open the app on a phone that has never seen that code, the app cannot reconstruct it. Tap **New word** (you may need to re-enter initials and ZIP) to make a new visible code.

If a stop has no code yet, the app shows **No customer code yet — tap New word**, not a blank or the word “null”.

### Share link vs Copy short link

- **Share link** opens the Android share sheet with the **full** link, including the code. Send this in a private text.
- **Copy short link** copies the page URL **without** the code. The customer types the code to unlock it. Use this when the message might be seen by more than one person.

### Marking stops done

Tap a stop card to mark it done. Tap again to mark it pending. The customer’s map updates the next time it refreshes (about every 10 seconds) and will show their stop as delivered.

### Sharing your location

1. Pick the route and load your stops.
2. Tap **Start sharing location**.
3. Allow **precise (fine) location** when Android asks.
4. If Android then asks for **Allow all the time** (background location), allow it. A foreground notification is also enough on many phones, but “all the time” is the most reliable.
5. Allow **notifications** so the persistent “Sharing your location” notice can stay visible.
6. Drive as usual. Keep that notification running. You can turn the screen off. The app posts GPS about every 15 seconds.

The main screen shows the last successful send time, or an error if a send failed.

Tap **Stop sharing** (in the app or from the notification) when you are done for the day.

### Battery exemption (important)

Android will often freeze background location after a few minutes, especially on Pixel phones, unless the app is allowed to run without battery restrictions.

Tap **Exempt from battery optimization** on the settings or main screen, and accept the system prompt. Or go to **Settings → Apps → Route Driver → Battery** and set it to **Unrestricted**.

If customers say your dot is frozen, this is the first thing to check, along with whether the sharing notification is still present.

### Troubleshooting the app

| What you see | What to try |
| --- | --- |
| Literal text `null` where a code should be | Update to app version 0.1.1 or later. Then tap New word if the stop still has no code. |
| “No customer code yet — tap New word” after an import | The CSV likely had no initials or ZIP. Tap New word and enter them. |
| Could not connect | Check the server URL (public HTTPS, no trailing typo) and the driver token. |
| Demo login cannot create a route | Expected. `demo-boca` can only use `boca-demo`. |
| Location not sent yet | Wait for a GPS fix outdoors, confirm permissions, and confirm the notification is running. |
| Last send is stale; customers see an old position | Exempt the app from battery optimization. Keep the notification. Check that the phone has data. |
| A link opens on your computer but not for the customer | You probably typed a local address such as `http://127.0.0.1`. Use the public host in the app’s server URL. |
| Import is slow | The server geocodes about one address per second, by design. |

## The web driver page

The same server also has a browser driver page at `https://YOUR-HOST/driver`.

Unlock it with the driver token (or the throwaway `demo-boca` token on a demo server). From there you can:

- create or pick a route
- add stops one at a time, or paste a list of addresses
- import the same CSV format as the app
- set or replace a customer code, and copy the customer link
- share location from the phone’s browser (keep that tab open while you drive)
- copy the iframe or script-tag snippet for your website

The Android app is the better way to share location with the screen off. The web page is handy for setup, for a computer, or if you have not installed the app yet.

## Embedding the map

Replace `YOUR-HOST` with your public server and `ROUTE_ID` with the route id (for the sample, `boca-demo`).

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

Script tag (injects a responsive iframe for you):

```html
<script src="https://YOUR-HOST/embed.js" data-route="ROUTE_ID" data-height="420px"></script>
```

Sizing tips:

- `width: 100%` lets the box fill whatever column you drop it into.
- `height: 420px` is a comfortable starting point on a desktop article. On a phone-first page, `min-height: 380px` and something like `height: min(62vh, 520px)` works well.
- You can use the box more than once on the same site. Each embed still requires that customer’s code.

The embed page allows other sites to iframe it. You can later tighten that to your own domain with a Content Security Policy on the server if you want.

## Homepage code box

Use this when you want one "Track" box on your homepage instead of a map per route. The customer types the
tracking code from your text (first initial + last initial + ZIP + 3-letter word, like `JD33431CAT`), and the box
grows in place to show their live mini map, with an **Open full screen** link and a **Close** button.

![Code box expanded with the live map](images/code-box-expanded.png)

Important: this box takes the **tracker code**, not a Spoke short code. Spoke codes (like `jh33431`) point to Spoke
and will not work here.

### Option 1: one line

```html
<script src="https://track.welivethisway.com/embed.js" data-mode="code-box" data-height="460px"></script>
```

Optional attributes: `data-placeholder`, `data-button` (button text), `data-title` (iframe title),
`data-class` (CSS class on the wrapper so you can style it).

### Option 2: copy-paste HTML you can restyle

```html
<div id="track-box">
  <form id="track-form">
    <input id="track-code" placeholder="Tracking code, e.g. JD33431CAT" autocomplete="off" aria-label="Tracking code">
    <button type="submit">Track</button>
  </form>
  <p id="track-msg" role="status"></p>
  <div id="track-panel" hidden>
    <div style="display:flex;justify-content:flex-end;gap:12px">
      <a id="track-full" target="_blank" rel="noopener">Open full screen</a>
      <button type="button" id="track-close">Close</button>
    </div>
    <iframe id="track-frame" title="Live delivery route" allowfullscreen
      style="width:100%;height:460px;border:0;border-radius:12px;display:block"></iframe>
  </div>
</div>
<script>
(function () {
  var API = "https://track.welivethisway.com/api/lookup";
  var $ = function (id) { return document.getElementById(id); };
  $("track-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var code = $("track-code").value.replace(/[\s-]+/g, "");
    if (!code) return;
    $("track-msg").textContent = "Looking up your delivery...";
    fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code }) })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); })
      .then(function (r) {
        if (r.status === 429) { $("track-msg").textContent = "Too many tries. Please wait a few minutes."; return; }
        if (r.status !== 200) { $("track-msg").textContent = "We could not find that code. Check your text and try again."; return; }
        $("track-msg").textContent = "";
        $("track-frame").src = r.d.embedUrl;
        $("track-full").href = r.d.fullUrl;
        $("track-panel").hidden = false;
      })
      .catch(function () { $("track-msg").textContent = "Could not reach the tracker. Please try again."; });
  });
  $("track-close").addEventListener("click", function () {
    $("track-panel").hidden = true;
    $("track-frame").src = "about:blank";
  });
})();
</script>
```

### The lookup API

`POST /api/lookup` with JSON `{"code": "JD33431CAT"}`. Case, spaces and dashes don't matter.

- **Found:** `200 {"short": "...", "embedUrl": "https://HOST/t/<short>#<CODE>", "fullUrl": "https://HOST/t/<short>#<CODE>"}`.
  Load `embedUrl` in an iframe; it unlocks itself from the part after `#` and then removes the code from the address bar.
  Use `fullUrl` for the full-screen link. Nothing about other stops or the route is returned.
- **Anything else** (wrong code, bad format, deleted route): `404 {"error": "Not found"}`. It never says whether a route exists.
- **Too many wrong codes:** `429` with `Retry-After`. Limits: 5 wrong codes per 10 minutes per visitor (IPv4 address
  or IPv6 /64), plus a lockout of all lookups for the rest of a 10-minute window after 100 wrong codes from anyone.
- CORS is open, so any page (your homepage included) can call it.
- If the same code exists on two routes, the most recently updated route wins.

To test, use the sample route codes `JD33431CAT` and `SM33432SKY`.

## Self-hosting the server

To run it on Cloudflare Workers instead of your own machine (always on, no server to keep up), see [server/worker/README.md](../server/worker/README.md). That is how track.welivethisway.com runs.

### Requirements

- **Node.js 22 or later** (the server uses the built-in `node:sqlite` module, so there is no separate database to install)
- A machine or container that can reach the internet (for address geocoding and road routing)
- A public **HTTPS** hostname pointed at the server

### Install and run

```bash
git clone https://github.com/We-Live-This-Way/route-tracker.git
cd route-tracker/server
cp .env.example .env
# Edit .env. Put a long random string in DRIVER_TOKEN.
# Set PUBLIC_BASE_URL to your public HTTPS origin, for example https://track.example.com
# Set NOMINATIM_USER_AGENT to a contact you actually check.
node server.mjs
```

If `DRIVER_TOKEN` or `CODE_PEPPER` is missing, the server generates one and writes it into `.env`. It does not print those values.

Then, in another terminal:

```bash
node scripts/seed-sample.mjs
```

That loads the public Boca Raton sample route `boca-demo` (parks and museums, not real customers).

Open:

- Driver page: `http://127.0.0.1:8787/driver`
- Sample embed: `http://127.0.0.1:8787/embed/boca-demo`
- Sample host page: `http://127.0.0.1:8787/demo.html`

The process listens on `127.0.0.1:8787` by default. Put HTTPS in front of it (see below) rather than exposing port 8787 directly.

### Environment variables

See `.env.example`. The important ones:

| Variable | Purpose |
| --- | --- |
| `DRIVER_TOKEN` | Secret that unlocks the driver page, the Android app, and all write APIs. |
| `CODE_PEPPER` | Secret used when hashing customer codes. Do not change it casually or existing codes stop working. |
| `PORT` | Defaults to `8787`. |
| `HOST` | Defaults to `127.0.0.1`. |
| `PUBLIC_BASE_URL` | Your public origin, used when describing the site. Customer links in the app use the URL you type in the app, or this value if it is a public host. |
| `NOMINATIM_USER_AGENT` | Required by the Nominatim usage policy. Use a real URL or email. |
| `OSRM_URL` | Optional. The public OSRM demo is used by default; set this if you run your own router. |
| `DEMO_TOKEN` / `DEMO_ROUTE_ID` | Optional throwaway login that can only use the sample route. Defaults are `demo-boca` and `boca-demo`. |

Never commit `.env`.

### Running as a service

A typical systemd unit, as a dedicated user (not root):

```ini
[Unit]
Description=Route tracker
After=network.target

[Service]
Type=simple
User=routetracker
WorkingDirectory=/opt/route-tracker/server
ExecStart=/usr/bin/node server.mjs
Restart=on-failure
EnvironmentFile=/opt/route-tracker/server/.env

[Install]
WantedBy=multi-user.target
```

Enable it with `systemctl enable --now route-tracker`. Check logs with `journalctl -u route-tracker -f`.

On a machine that uses systemd user services, the same file can live under `~/.config/systemd/user/` and be started with `systemctl --user`.

SQLite data lives in `server/data/routes.db`. Back that file up if the routes matter to you. Stop the service before copying it, or copy the `-wal` and `-shm` files too if the database is in use.

### Putting it behind HTTPS

The server should stay on localhost. Point a reverse proxy at `http://127.0.0.1:8787`.

**Caddy** example:

```caddy
track.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

**nginx** example:

```nginx
server {
    listen 443 ssl;
    server_name track.example.com;
    # ssl_certificate and ssl_certificate_key go here

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }
}
```

You can also put it behind a named HTTPS tunnel (Cloudflare Tunnel, and similar) if you do not want to open a port on the machine. Set `PUBLIC_BASE_URL` to the public `https://` origin, and enter that same origin in the Android app.

## Security notes

- The driver token is full access to every route on that server. Keep it private. Rotate it by changing `DRIVER_TOKEN` in `.env` and restarting; then update the Android app and any open web driver sessions.
- The code pepper should also stay private and stable. If you lose it, existing codes will not unlock until you issue new ones.
- Public APIs never return other customers’ stops, addresses, or codes.
- Customer unlock attempts are rate-limited per address.
- The default privacy mode rounds public coordinates. Only turn on exact coordinates if you understand that pins will be precise.
- The public Android APK attached to GitHub releases is **debug-signed** and meant for testing. Do not treat that signing key as a store-release key. Production signing is a separate decision.
- Do not check `.env`, keystores, or `data/*.db` into git.

## FAQ

**Can I keep using Spoke (or another navigator) and this map at the same time?**  
Yes. This tool does not wrap or read those apps. Load the same stops here (CSV or paste) so customers get the clean map.

**What happens if I paste a full link in a WhatsApp or group chat?**  
The person you meant can open the map. So can everyone else in that chat, until the delivery is done. WhatsApp’s preview card does not include the code or the map, but the link itself still works for anyone who taps it. In a group, send the short link and tell the customer their code separately — or send the full link only in a one-to-one message.

**Do customers need a password besides the code?**  
No. The full link opens the map immediately. The short link asks for the code, which is their password.

**Why didn’t import create codes?**  
Codes are created only when the row has initials (or first and last) and a 5-digit ZIP. An address-only spreadsheet still imports; use **New word** to add the code afterward.

**Can two customers have the same code?**  
Not on the same route. If a new word would collide, pick another word.

**The customer says the map is empty or locked.**  
They may be on the short link and have not entered the code, or they mistyped it. After several wrong tries they may need to wait a few minutes. Also confirm you are sharing location and that their stop is on the route you are sharing.

**My live dot jumped or looks slightly off the house.**  
Approximate privacy rounds pins on purpose, so a house is not marked exactly. You can switch a route to exact privacy on the driver page if you accept that tradeoff.

**Can I put the box on more than one page?**  
Yes. Same embed snippet, as many times as you want.

**How do I start a new day?**  
Create a new route (with a real driver token), import that day’s CSV, and start sharing on the new route. Update the embed’s route id if your website points at a specific id, or keep reusing one route and replace its stops.

**Is there a monthly fee?**  
No license fee. You host it. Geocoding uses Nominatim and routing uses OSRM’s public servers by default, which have usage policies. For heavy use, run your own or choose providers that fit those policies.

## License

MIT. See [LICENSE](../LICENSE).
