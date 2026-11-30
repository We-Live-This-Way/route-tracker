import { build } from "esbuild";
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "..", "public");
const files = {};
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else {
      let buf = readFileSync(p);
      const rel = relative(pub, p).split("\\").join("/");
      if (rel === "demo.html") {
        buf = Buffer.from(
          buf.toString("utf8").replace(/This link lasts until the demo tunnel is stopped or the machine restarts\./, "The sample route resets every day.")
        );
      }
      files[rel] = buf.toString("base64");
    }
  }
})(pub);
mkdirSync(join(here, "gen"), { recursive: true });
writeFileSync(join(here, "gen", "files.mjs"), "export const FILES = " + JSON.stringify(files) + ";\n");

const shim = { "node:sqlite": "sqlite.mjs", "node:http": "http.mjs", "node:fs": "fs.mjs" };
await build({
  entryPoints: [join(here, "index.mjs")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  outfile: join(here, "out", "worker.js"),
  define: { "import.meta.url": '"file:///app/server.mjs"' },
  external: ["cloudflare:workers", "node:*"],
  plugins: [
    {
      name: "shims",
      setup(b) {
        b.onResolve({ filter: /^node:(sqlite|http|fs)$/ }, (a) => ({ path: join(here, "shims", shim[a.path]) }));
      },
    },
  ],
  logLevel: "info",
});
