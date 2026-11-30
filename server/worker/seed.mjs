// Seeds the public sample route (public Boca Raton landmarks, fake customers). Mirrors scripts/seed-sample.mjs.
import { getRoute, createRoute, deleteRoute, insertStop, setLocation, setPath, getStops, setGeocodeCache, setStopCodeHash } from "../lib/db.mjs";
import { routePath } from "../lib/geo.mjs";
import { validateParts, hashCode } from "../lib/codes.mjs";

const ROUTE_ID = "boca-demo";
const STOPS = [
  { label: "Boca Raton Public Library", address: "Boca Raton Public Library, 200 NW 2nd Ave, Boca Raton, FL 33432", lat: 26.3519, lng: -80.0873 },
  { label: "Mizner Park", address: "Mizner Park, 327 Plaza Real, Boca Raton, FL 33432", lat: 26.3535, lng: -80.0857 },
  { label: "Red Reef Park", address: "Red Reef Park, 1400 N Ocean Blvd, Boca Raton, FL 33432", lat: 26.3484, lng: -80.0685 },
  { label: "Boca Raton Airport", address: "Boca Raton Airport, 3700 Airport Rd, Boca Raton, FL 33431", lat: 26.3785, lng: -80.1077 },
  { label: "Florida Atlantic University", address: "Florida Atlantic University, 777 Glades Rd, Boca Raton, FL 33431", lat: 26.3714, lng: -80.1023 },
  { label: "Town Center at Boca Raton", address: "Town Center at Boca Raton, 6000 Glades Rd, Boca Raton, FL 33431", lat: 26.365, lng: -80.132 },
  { label: "Spanish River Park", address: "Spanish River Park, 3001 N Ocean Blvd, Boca Raton, FL 33431", lat: 26.3853, lng: -80.0683 },
];

export async function seedDemo({ force = false } = {}) {
  if (getRoute(ROUTE_ID) && !force) return false;
  if (getRoute(ROUTE_ID)) deleteRoute(ROUTE_ID);
  createRoute({ id: ROUTE_ID, title: "Sample Boca Raton route", privacy: "approximate" });
  STOPS.forEach((stop, i) => {
    setGeocodeCache(stop.address.replace(/\s+/g, " ").trim().toLowerCase(), { lat: stop.lat, lng: stop.lng, displayName: stop.address });
    insertStop(ROUTE_ID, {
      ...stop,
      position: i + 1,
      status: i < 2 ? "done" : "pending",
      done_at: i < 2 ? Date.now() - (2 - i) * 15 * 60 * 1000 : null,
    });
  });
  setLocation(ROUTE_ID, { lat: 26.3678, lng: -80.1185, heading: 260, accuracy: 12, speed: 9 });
  const stops = getStops(ROUTE_ID);
  setPath(ROUTE_ID, await routePath(stops));
  for (const item of [
    { position: 3, first: "J", last: "D", zip: "33431", word: "CAT" },
    { position: 5, first: "S", last: "M", zip: "33432", word: "SKY" },
  ]) {
    const stop = stops.find((s) => s.position === item.position);
    setStopCodeHash(ROUTE_ID, stop.id, hashCode(validateParts(item).normalized));
  }
  return true;
}
