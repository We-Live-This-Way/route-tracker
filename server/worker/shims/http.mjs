// node:http shim: captures the request handler instead of listening on a port.
export function createServer(handler) {
  globalThis.__RM_HANDLER = handler;
  return { listen(_p, _h, cb) { if (typeof cb === "function") cb(); return this; }, on() { return this; } };
}
export default { createServer };
