// Temper's Vite plugin: coverage for a package's code under the dev server.
//
// It is built into one self-contained file (vite-plugin.mjs in the module's root, istanbul included), so a system
// needs nothing installed to use it; its vite.config.js loads that file from the Temper module.
//
// While the dev server serves the package's TypeScript it can instrument it, so the page keeps a
// count of every line that ran. That is slower, so it starts off; the coverage switch in the Temper
// tab turns it on and off through POST /__temper/coverage, then reloads Foundry. A build is never
// touched.
import { createInstrumenter } from "istanbul-lib-instrument";

const ENDPOINT = "/__temper/coverage";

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

  const instrumenter = createInstrumenter({
    coverageGlobalScopeFunc: false,
    coverageGlobalScope: "globalThis",
    preserveComments: true,
    produceSourceMap: true,
    autoWrap: true,
    esModules: true,
    compact: false
  });

  const shouldInstrument = file =>
    file.endsWith(".ts") && file.startsWith(`${root}/src/`) && !exclude.some(rule => rule.test(file));

  /** Instruments the TypeScript the dev server serves, once the switch is on */
  const instrumenting = {
    name: "temper-coverage-instrument",
    apply: "serve",
    enforce: "post",
    configResolved(config) {
      root = config.root.replace(/\\/g, "/");
    },
    transform(code, id, transformOptions) {
      if (!state.on || transformOptions?.ssr) return null;
      const file = id.split("?")[0];
      if (!shouldInstrument(file)) return null;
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
        if (req.method === "GET") return reply(200, { on: state.on });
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
