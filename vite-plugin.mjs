// Temper's Vite plugin: coverage for a package's code under the dev server.
//
// A package's vite.config loads this file from the installed Temper module. The package installs the
// instrumenter itself (`npm i -D istanbul-lib-instrument`, found from the package's own folder), so
// Temper carries none of the coverage libraries for it. Without that library the plugin does nothing
// but say what is missing.
//
// While the dev server serves the package's TypeScript (and the script of its Vue components) it can instrument it, so the page keeps a
// count of every line that ran. That is slower, so it starts off; the coverage switch in the Temper
// tab turns it on and off through POST /__temper/coverage, then reloads Foundry. A build is never
// touched.
import { createRequire } from "node:module";
import { join } from "node:path";

const ENDPOINT = "/__temper/coverage";
const LIBRARY = "istanbul-lib-instrument";

/** Files that are instrumented unless `exclude` says otherwise: TypeScript under src/, minus tests */
const DEFAULT_EXCLUDE = [/\/tests?\//, /\.test\.ts$/, /\.d\.ts$/, /\/node_modules\//];

/**
 * @param {object} [options]
 * @param {RegExp[]} [options.exclude] files (full paths, forward slashes) to leave alone
 */
export default function temperCoverage(options = {}) {
  const exclude = options.exclude ?? DEFAULT_EXCLUDE;
  const state = { on: false };
  let root = "";
  let instrumenter = null;
  /** Why coverage can't work here, or empty */
  let missing = "";

  /** Finds the instrumenter in the package being served (not in Temper's folder) */
  function loadInstrumenter() {
    try {
      const { createInstrumenter } = createRequire(join(root, "package.json"))(LIBRARY);
      instrumenter = createInstrumenter({
        coverageGlobalScopeFunc: false,
        coverageGlobalScope: "globalThis",
        preserveComments: true,
        produceSourceMap: true,
        autoWrap: true,
        esModules: true,
        compact: false
      });
    } catch {
      missing = `Coverage needs ${LIBRARY} installed in this package: npm install --save-dev ${LIBRARY}`;
    }
  }

  // TypeScript files, and a Vue component's own module (its script and its compiled template; the
  // dev server serves them together as "x.vue", or the script alone as "x.vue?vue&type=script").
  // A component's styles and other blocks are left alone.
  const shouldInstrument = (file, query) =>
    (file.endsWith(".ts") ||
      (file.endsWith(".vue") && (!/(^|&)type=/.test(query) || /(^|&)type=script(&|$)/.test(query)))) &&
    file.startsWith(`${root}/src/`) &&
    !exclude.some(rule => rule.test(file));

  /** Instruments the TypeScript the dev server serves, once the switch is on */
  const instrumenting = {
    name: "temper-coverage-instrument",
    apply: "serve",
    enforce: "post",
    configResolved(config) {
      root = config.root.replace(/\\/g, "/");
      loadInstrumenter();
    },
    transform(code, id, transformOptions) {
      if (!state.on || !instrumenter || transformOptions?.ssr) return null;
      const [file, query = ""] = id.split("?");
      if (!shouldInstrument(file, query)) return null;
      // The map from this code back to the TypeScript is kept in the coverage data, so the page
      // can put each count on the line it came from (the source text is left out to keep it small)
      const { sourcesContent, ...combined } = this.getCombinedSourcemap();
      const instrumented = instrumenter.instrumentSync(code, file, JSON.parse(JSON.stringify(combined)));
      // The map Vite chains is from the instrumented code to this step's input, so make it fresh
      instrumenter.instrumentSync(code, file);
      return { code: instrumented, map: instrumenter.lastSourceMap() };
    }
  };

  /** GET tells whether coverage is on; POST {"on": true|false} with an x-temper header changes it */
  const switchEndpoint = {
    name: "temper-coverage-switch",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(ENDPOINT, (req, res) => {
        const reply = (status, body) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(body));
        };
        if (req.method === "GET") return reply(200, { on: state.on, ...(missing ? { missing } : {}) });
        // The header can't be sent by another website without the browser asking us first
        if (req.method !== "POST" || req.headers["x-temper"] !== "1") {
          return reply(403, { error: "Not allowed" });
        }
        let body = "";
        req.on("data", chunk => (body += chunk));
        req.on("end", () => {
          let on;
          try {
            on = JSON.parse(body).on;
          } catch {
            return reply(400, { error: 'Expected {"on": true|false}' });
          }
          if (typeof on !== "boolean") return reply(400, { error: 'Expected {"on": true|false}' });
          if (on && missing) return reply(501, { error: missing });
          if (on !== state.on) {
            state.on = on;
            // Everything already transformed was transformed the other way
            server.moduleGraph.invalidateAll();
          }
          reply(200, { on: state.on });
        });
      });
    }
  };

  return [instrumenting, switchEndpoint];
}
