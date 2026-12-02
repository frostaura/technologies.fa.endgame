import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { cssVariables, radius, shadow } from "../frontend/src/lib/tokens.ts";
import { academy } from "./src/theme/tokens.ts";

/**
 * The academy is a static site with relative URLs throughout, so it works under
 * /technologies.fa.endgame/ on GitHub Pages and straight from file://. A module script is refused
 * on file://, so the code is one classic, deferred script (iife, no code splitting), and the
 * content it reads — every flow, step script, the search index, the shot and print rows — is a
 * second classic script beside it (`academyData`), loaded first.
 *
 * In `vite dev` the stand-in demo (`test-double/demo/`, the bridge's test double) answers at
 * /demo/ so the stepper can be driven before lane D's demo exists. It is never built or published.
 */
const classicScript = (): Plugin => ({
  name: "academy-classic-script",
  apply: "build",
  enforce: "post",
  transformIndexHtml(html) {
    const scripts: string[] = [];
    const rest = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>\s*/g, (_m, src: string) => {
      scripts.push(`<script defer src="${src}"></script>`);
      return "";
    });
    return rest.replace(/ crossorigin(?=[ >])/g, "").replace("</head>", `  ${scripts.join("\n")}\n  </head>`);
  },
});

/**
 * The academy's content, split from its code: the generated JSON (src/generated/) is written once
 * into `assets/academy-data-<hash>.js`, a classic script that sets `window.__academyData`, and each
 * import of it in the code reads that global instead of carrying the data in the code's bundle. A
 * classic script loads from file:// where a module chunk cannot, and the two scripts are deferred in
 * document order, so the data is there before the code runs. `vite dev` and the unit tests import
 * the JSON as usual.
 */
const DATA = ["content", "scripts", "site", "search-index", "shots", "prints"] as const;
const academyData = (): Plugin => {
  const dir = path.resolve(import.meta.dirname, "src/generated");
  let file = "";
  let source = "";
  return {
    name: "academy-data",
    apply: "build",
    enforce: "pre",
    buildStart() {
      const parts = DATA.map((name) => `${JSON.stringify(name)}:${readFileSync(path.join(dir, `${name}.json`), "utf8").trim()}`);
      source = `window.__academyData={${parts.join(",")}};\n`;
      file = `assets/academy-data-${createHash("sha256").update(source).digest("hex").slice(0, 10)}.js`;
    },
    // Each import of a generated file becomes a module of its own that reads the global.
    resolveId(source, importer) {
      if (!importer || !source.endsWith(".json")) return null;
      const name = DATA.find((n) => path.resolve(path.dirname(importer), source) === path.join(dir, `${n}.json`));
      return name ? `\0academy-data:${name}` : null;
    },
    load(id) {
      return id.startsWith("\0academy-data:") ? `export default window.__academyData[${JSON.stringify(id.slice("\0academy-data:".length))}];` : null;
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: file, source });
    },
    transformIndexHtml: {
      order: "post",
      // Ahead of every other script, so it runs first among the deferred ones.
      handler: (html) => html.replace(/<meta charset="UTF-8" \/>/, (m) => `${m}\n    <script defer src="./${file}"></script>`),
    },
  };
};

/**
 * The page shell's own styles, set inline in index.html (round eight, academy #1). The site's stylesheet arrives inside its
 * script, so a script that is slow or fails left the shell unstyled: a screen-filling mark, a serif face and the browser's grey
 * button. These few rules are written from the console's token layer at build (never a colour typed here) and need nothing
 * else to load: a 32 px mark, the system's sans face, the accent button, and the card centred in what is left of the window.
 */
export function bootStyle(): string {
  const vars = Object.entries(cssVariables()).map(([k, v]) => `${k}:${v}`).join(";");
  const c = (role: string) => `rgb(var(--color-${role}))`;
  const sans = `system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif`;
  return [
    `:root{${vars}}`,
    `body{margin:0}`,
    `.boot{min-height:100vh;display:flex;flex-direction:column;background:${c("surface")};color:${c("ink")};font-family:${sans};-webkit-font-smoothing:antialiased}`,
    `.boot-head{height:${academy.height["header-sm"]};background:${c("surface")};border-bottom:1px solid ${c("border")};box-sizing:border-box}`,
    `@media (min-width:768px){.boot-head{height:${academy.height.header}}}`,
    `.boot-bar{box-sizing:border-box;max-width:${academy.width.site};height:100%;margin:0 auto;padding:0 16px;display:flex;align-items:center;gap:10px}`,
    `@media (min-width:640px){.boot-bar{padding:0 24px}}@media (min-width:1024px){.boot-bar{padding:0 40px}}`,
    `.boot-mark{width:32px;height:32px;flex:none;display:block}`,
    `.boot-mark .m-tile{fill:${c("primary")}}.boot-mark .m-line{stroke:${c("surface")}}.boot-mark .m-dot{fill:${c("surface")}}.boot-mark .m-live{fill:${c("live")}}`,
    `.boot-name{font-size:16px;font-weight:600;letter-spacing:-0.01em}.boot-name span{color:${c("primary")}}`,
    `.boot-main{flex:1;display:flex;align-items:center;justify-content:center;padding:48px 16px;box-sizing:border-box}`,
    `.boot-wait{margin:0;font-size:14px;color:${c("ink-muted")}}`,
    `.boot-card{box-sizing:border-box;width:100%;max-width:28rem;background:${c("surface")};border:1px solid ${c("border")};border-radius:${radius.md};padding:28px;box-shadow:${shadow.card}}`,
    `.boot-card[hidden]{display:none}`,
    `.boot-title{margin:0;font-size:20px;font-weight:600;letter-spacing:-0.01em}`,
    `.boot-text{margin:8px 0 0;font-size:14px;line-height:1.55;color:${c("ink-body")}}`,
    `.boot-button{margin-top:20px;display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 22px;border:0;border-radius:${radius.full};background:${c("primary")};color:${c("primary-ink")};font:600 14px/1 ${sans};cursor:pointer;box-shadow:${shadow.press}}`,
    `.boot-button:hover{background:${c("primary-hover")}}.boot-button:focus-visible{outline:2px solid ${c("primary")};outline-offset:3px}`,
  ].join("\n");
}

const bootShell = (): Plugin => ({
  name: "academy-boot-style",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => html.replace("<!-- boot-style -->", `<style data-boot-style>\n${bootStyle()}\n</style>`),
  },
});

const standInDemo = (): Plugin => ({
  name: "academy-stand-in-demo",
  apply: "serve",
  configureServer(server) {
    const dir = path.resolve(import.meta.dirname, "test-double/demo");
    server.middlewares.use("/demo", (req, res, next) => {
      const name = (req.url ?? "/").split("?")[0]?.replace(/^\/+/, "") || "index.html";
      const file = path.join(dir, path.basename(name));
      if (!existsSync(file)) return next();
      res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : "text/html");
      res.end(readFileSync(file));
    });
  },
});

export default defineConfig({
  base: "./",
  plugins: [bootShell(), academyData(), react(), classicScript(), standInDemo()],
  server: { port: 5470, strictPort: true, host: "127.0.0.1" },
  build: {
    outDir: "dist",
    sourcemap: false,
    assetsInlineLimit: 0,
    // The code's one classic script; the content is its own script beside it (`academyData`).
    chunkSizeWarningLimit: 2400,
    rolldownOptions: { output: { format: "iife", codeSplitting: false } },
  },
});
