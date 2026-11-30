// Loads the unchanged Node server (server.mjs) with shims; its handler is captured by the node:http shim.
import "../server.mjs";
export { seedDemo } from "./seed.mjs";
export { getStops } from "../lib/db.mjs";
