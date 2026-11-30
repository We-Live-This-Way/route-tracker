/**
 * Seeds a demo route with public Boca Raton places (not real customer addresses).
 * Uses cached coordinates first so Nominatim is only contacted if a geocode is missing.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, existsSync } from "node:fs";
import {
  db,
  getRoute,
  createRoute,
  deleteRoute,
  insertStop,
  setLocation,
  setPath,
  getStops,
  setGeocodeCache,
  setStopCodeHash,
} from "../lib/db.mjs";
import { routePath } from "../lib/geo.mjs";
import { ensurePepper, validateParts, hashCode } from "../lib/codes.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv(join(root, ".env"));
ensurePepper();

const ROUTE_ID = "boca-demo";

// Public places only. Coordinates are included so seed works offline after the first run.
const STOPS = [
  {
    label: "Boca Raton Public Library",
    address: "Boca Raton Public Library, 200 NW 2nd Ave, Boca Raton, FL 33432",
    lat: 26.3519,
    lng: -80.0873,
  },
  {
    label: "Mizner Park",
    address: "Mizner Park, 327 Plaza Real, Boca Raton, FL 33432",
    lat: 26.3535,
    lng: -80.0857,
  },
  {
    label: "Red Reef Park",
    address: "Red Reef Park, 1400 N Ocean Blvd, Boca Raton, FL 33432",
    lat: 26.3484,
    lng: -80.0685,
  },
  {
    label: "Boca Raton Airport",
    address: "Boca Raton Airport, 3700 Airport Rd, Boca Raton, FL 33431",
    lat: 26.3785,
    lng: -80.1077,
  },
  {
    label: "Florida Atlantic University",
    address: "Florida Atlantic University, 777 Glades Rd, Boca Raton, FL 33431",
    lat: 26.3714,
    lng: -80.1023,
  },
  {
    label: "Town Center at Boca Raton",
    address: "Town Center at Boca Raton, 6000 Glades Rd, Boca Raton, FL 33431",
    lat: 26.3650,
    lng: -80.1320,
  },
  {
    label: "Spanish River Park",
    address: "Spanish River Park, 3001 N Ocean Blvd, Boca Raton, FL 33431",
    lat: 26.3853,
    lng: -80.0683,
  },
];

if (getRoute(ROUTE_ID)) {
  deleteRoute(ROUTE_ID);
}

createRoute({
  id: ROUTE_ID,
  title: "Sample Boca Raton route",
  privacy: "approximate",
});

// First two public stops marked done so the map shows a mix of badges.
STOPS.forEach((stop, i) => {
  if (stop.address && stop.lat != null) {
    setGeocodeCache(stop.address.replace(/\s+/g, " ").trim().toLowerCase(), {
      lat: stop.lat,
      lng: stop.lng,
      displayName: stop.address,
    });
  }
  insertStop(ROUTE_ID, {
    ...stop,
    position: i + 1,
    status: i < 2 ? "done" : "pending",
    done_at: i < 2 ? Date.now() - (2 - i) * 15 * 60 * 1000 : null,
  });
});

// Fake driver between FAU and Town Center — not a real device ping.
setLocation(ROUTE_ID, {
  lat: 26.3678,
  lng: -80.1185,
  heading: 260,
  accuracy: 12,
  speed: 9,
});

const stops = getStops(ROUTE_ID);
const path = await routePath(stops);
setPath(ROUTE_ID, path);

// Fake customer codes for the demo only. Only hashes are stored.
const demoCodes = [
  { position: 3, first: "J", last: "D", zip: "33431", word: "CAT" },
  { position: 5, first: "S", last: "M", zip: "33432", word: "SKY" },
];
for (const item of demoCodes) {
  const stop = stops.find((s) => s.position === item.position);
  const parts = validateParts(item);
  setStopCodeHash(ROUTE_ID, stop.id, hashCode(parts.normalized));
}

const n = stops.length;
console.log(`Seeded sample route "${ROUTE_ID}" with ${n} public Boca Raton places.`);
console.log("Embed path: /embed/boca-demo");
const seeded = getStops(ROUTE_ID);
const jd = seeded.find((s) => s.position === 3);
const sm = seeded.find((s) => s.position === 5);
console.log("Demo tracking codes (fake customers): JD33431CAT and SM33432SKY");
if (jd?.short_id) console.log("JD direct path: /t/" + jd.short_id + "#JD33431CAT");
if (sm?.short_id) console.log("SM direct path: /t/" + sm.short_id + "#SM33432SKY");


function loadEnv(envPath) {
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

// Keep the db handle used so the import isn't tree-shaken in odd runtimes.
void db;
