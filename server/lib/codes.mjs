import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isAllowedWord } from "./words.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function normalizeCode(input) {
  return String(input || "")
    .toUpperCase()
    .replace(/[\s-]+/g, "");
}

/**
 * Customer code is first initial + last initial + 5-digit ZIP + a 3-letter word,
 * e.g. JD33431CAT. Order number is not part of the code.
 */
export function validateParts({ first, last, initials, zip, word } = {}) {
  let f = String(first || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  let l = String(last || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  const init = String(initials || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  if ((!f || !l) && init.length === 2) {
    f = init[0];
    l = init[1];
  }
  if (f.length !== 1) throw new Error("First initial should be 1 letter");
  if (l.length !== 1) throw new Error("Last initial should be 1 letter");
  const z = String(zip || "").replace(/\D/g, "");
  if (z.length !== 5) throw new Error("ZIP should be 5 digits");
  const w = String(word || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  if (w.length !== 3 || !isAllowedWord(w)) {
    throw new Error("Pick a new word from the suggested list");
  }
  const display = `${f}${l}${z}${w}`;
  return {
    first: f,
    last: l,
    initials: `${f}${l}`,
    zip: z,
    word: w,
    display,
    normalized: display,
  };
}

export function parseFullCode(input) {
  const n = normalizeCode(input);
  const m = n.match(/^([A-Z])([A-Z])(\d{5})([A-Z]{3})$/);
  if (!m) return null;
  try {
    return validateParts({ first: m[1], last: m[2], zip: m[3], word: m[4] });
  } catch {
    return null;
  }
}

export function hashCode(normalized, pepper = getPepper()) {
  return createHash("sha256")
    .update(`${pepper}\0${normalizeCode(normalized)}`, "utf8")
    .digest("hex");
}

export function getPepper() {
  if (process.env.CODE_PEPPER && process.env.CODE_PEPPER.length >= 16) {
    return process.env.CODE_PEPPER;
  }
  throw new Error("CODE_PEPPER is not set");
}

export function ensurePepper() {
  if (process.env.CODE_PEPPER && process.env.CODE_PEPPER.length >= 16) return;
  const pepper = randomBytes(24).toString("base64url");
  process.env.CODE_PEPPER = pepper;
  writeEnvKey("CODE_PEPPER", pepper);
}

export function writeEnvKey(key, value) {
  const envPath = join(root, ".env");
  let existing = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
  const line = `${key}=${value}`;
  if (new RegExp(`^${key}=`, "m").test(existing)) {
    existing = existing.replace(new RegExp(`^${key}=.*$`, "m"), line);
  } else {
    if (existing && !existing.endsWith("\n")) existing += "\n";
    existing += line + "\n";
  }
  writeFileSync(envPath, existing, { mode: 0o600 });
}
