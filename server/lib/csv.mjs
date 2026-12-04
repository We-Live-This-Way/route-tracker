/** Minimal RFC-style CSV parser. Does not execute formulas. */

export function parseCsv(text) {
  const rows = [];
  const src = String(text || "").replace(/^\uFEFF/, "");
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((v) => String(v).trim() !== "")) rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  if (inQuotes) throw new Error("CSV has an unclosed quote");
  row.push(field);
  if (row.some((v) => String(v).trim() !== "")) rows.push(row);
  return rows;
}

const HEADER_ALIASES = {
  // NOTE: "stop" is NOT an address alias — a "Stop" column is the stop
  // number/sequence (e.g. a route export with Stop,Type,Name,Street
  // Address,City,Full Address). "street_address"/"full_address" are the
  // real address columns in that format.
  address: ["address", "addr", "street_address", "full_address", "location"],
  first: ["first", "first_initial", "firstinitial", "first_name", "firstname"],
  last: ["last", "last_initial", "lastinitial", "last_name", "lastname"],
  initials: ["initials", "init", "name", "customer"],
  zip: ["zip", "zipcode", "zip_code", "postal", "postcode"],
  order: ["order", "order_number", "ordernumber", "order#", "order_no", "orderid", "order_id"],
};

function normHeader(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/#/g, "");
}

function headerMap(cells) {
  const map = {};
  cells.forEach((cell, i) => {
    const n = normHeader(cell);
    for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(n)) map[key] = i;
    }
  });
  return map;
}

function looksLikeHeader(cells) {
  const map = headerMap(cells);
  return map.address != null;
}

/** Returns rows as { address, first, last, initials, zip, order }. */
export function parseStopCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  let start = 0;
  // Default column order without a header: address, first, last, zip, optional order.
  let map = { address: 0, first: 1, last: 2, zip: 3, order: 4 };
  if (looksLikeHeader(rows[0])) {
    map = { address: 0, ...headerMap(rows[0]) };
    start = 1;
  }
  const out = [];
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    const get = (k) => (map[k] != null ? String(r[map[k]] ?? "").trim() : "");
    const address = get("address");
    if (!address) continue;
    out.push({
      address,
      first: get("first"),
      last: get("last"),
      initials: get("initials"),
      zip: get("zip"),
      order: get("order"),
    });
  }
  return out;
}
