import { getGeocodeCache, setGeocodeCache } from "./db.mjs";

const USER_AGENT =
  process.env.NOMINATIM_USER_AGENT ||
  "BodyCamRouteMap/0.1 (self-hosted route map; https://welivethisway.com)";

const OSRM_URL = (process.env.OSRM_URL || "https://router.project-osrm.org").replace(/\/$/, "");

// Nominatim usage policy: at most 1 request per second, identifiable User-Agent, cache results.
let nominatimChain = Promise.resolve();

function enqueueNominatim(fn) {
  const run = nominatimChain.then(fn, fn);
  nominatimChain = run.then(
    () => new Promise((r) => setTimeout(r, 1100)),
    () => new Promise((r) => setTimeout(r, 1100))
  );
  return run;
}

function normalizeQuery(q) {
  return String(q || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export async function geocodeAddress(address) {
  const raw = String(address || "").replace(/\s+/g, " ").trim();
  if (!raw) throw new Error("Address is required");
  const key = normalizeQuery(raw);
  const cached = getGeocodeCache(key);
  if (cached && cached.lat != null) {
    return {
      lat: cached.lat,
      lng: cached.lng,
      displayName: cached.display_name,
      cached: true,
    };
  }

  return enqueueNominatim(async () => {
    const again = getGeocodeCache(key);
    if (again && again.lat != null) {
      return {
        lat: again.lat,
        lng: again.lng,
        displayName: again.display_name,
        cached: true,
      };
    }
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", raw);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    url.searchParams.set("addressdetails", "0");
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
    });
    if (!res.ok) {
      throw new Error(`Geocoder returned ${res.status}`);
    }
    const data = await res.json();
    if (!Array.isArray(data) || !data[0]) {
      throw new Error(`Could not find that address: ${raw}`);
    }
    const result = {
      lat: Number(data[0].lat),
      lng: Number(data[0].lon),
      displayName: data[0].display_name,
      cached: false,
    };
    setGeocodeCache(key, {
      lat: result.lat,
      lng: result.lng,
      displayName: result.displayName,
    });
    return result;
  });
}

export async function routePath(stops) {
  const points = (stops || []).filter((s) => s.lat != null && s.lng != null);
  if (points.length < 2) {
    return {
      geojson: {
        type: "LineString",
        coordinates: points.map((s) => [s.lng, s.lat]),
      },
      durationSeconds: null,
      distanceMeters: null,
    };
  }
  const coord = points.map((s) => `${s.lng},${s.lat}`).join(";");
  const url = `${OSRM_URL}/route/v1/driving/${coord}?overview=simplified&geometries=geojson`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    const route = data.routes?.[0];
    if (!route?.geometry) throw new Error("no geometry");
    return {
      geojson: route.geometry,
      durationSeconds: Math.round(route.duration || 0),
      distanceMeters: Math.round(route.distance || 0),
    };
  } catch {
    return {
      geojson: {
        type: "LineString",
        coordinates: points.map((s) => [s.lng, s.lat]),
      },
      durationSeconds: null,
      distanceMeters: null,
    };
  }
}
