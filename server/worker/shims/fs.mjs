// node:fs shim: serves bundled public/ files; everything else is absent. Writes are no-ops.
import { FILES } from "../gen/files.mjs";
const PREFIX = "/app/public/";
function key(p) {
  p = String(p);
  return p.startsWith(PREFIX) ? p.slice(PREFIX.length) : null;
}
export function existsSync(p) {
  const k = key(p);
  return k != null && Object.prototype.hasOwnProperty.call(FILES, k);
}
export function readFileSync(p, enc) {
  const k = key(p);
  if (k == null || !Object.prototype.hasOwnProperty.call(FILES, k)) {
    const e = new Error("ENOENT: " + p); e.code = "ENOENT"; throw e;
  }
  const buf = Buffer.from(FILES[k], "base64");
  return enc ? buf.toString(enc) : buf;
}
export function writeFileSync() {}
export function mkdirSync() {}
export default { existsSync, readFileSync, writeFileSync, mkdirSync };
