import { createApi } from "./api";
import type { TemperApi } from "./api";
import { createTemperTab } from "./ui/results-app";
import { probeCoverageServer } from "./coverage-switch";
import { setState } from "./state";

const MODULE_ID = "temper";

declare global {
  // eslint-disable-next-line no-var
  var temper: TemperApi | undefined;
}

const api = createApi();
globalThis.temper = api;

// Whether the coverage switch can work here (the tab shows it from the first draw it learns this)
void probeCoverageServer().then(({ found, missing }) => setState({ coverageServer: found, coverageMissing: missing }));

/** Opens the Temper tab in the sidebar (expanding the sidebar if it is collapsed) */
function open(): void {
  ui.temper?.activate();
}

/**
 * Other packages register their tests without importing from this module. This API is on
 * `globalThis.temper` as soon as this script runs, and `temperReady` fires once at `init`. A package
 * that loads before init waits for the hook; one that loads later (a dev-server system loads after
 * init) finds `globalThis.temper` already there:
 *
 *   const temper = globalThis.temper;
 *   if (temper) temper.register({ id, apiVersion: "1.0.0", files });
 *   else Hooks.once("temperReady", api => api.register({ id, apiVersion: "1.0.0", files }));
 */
Hooks.once("init", () => {
  // A tab after Settings in the sidebar. This has to happen at init: the sidebar builds its tab
  // buttons from Sidebar.TABS, and creates each tab from CONFIG.ui, when the interface starts.
  const { Sidebar } = foundry.applications.sidebar;
  Sidebar.TABS[MODULE_ID] = {
    tooltip: "Temper",
    icon: "fa-solid fa-flask",
    gmOnly: true
  };
  CONFIG.ui[MODULE_ID] = createTemperTab(api);

  const module = game.modules.get(MODULE_ID);
  if (module) {
    module.api = api;
    module.open = open;
  }

  // Also reachable from Game Settings > Configure Settings > Temper: the button opens the tab
  const { ApplicationV2 } = foundry.applications.api;
  class OpenTemper extends ApplicationV2 {
    async render(): Promise<this> {
      open();
      return this;
    }
  }
  game.settings.registerMenu(MODULE_ID, "open", {
    name: "Temper",
    label: "Open Temper",
    hint: "Run the tests that other packages registered, inside this world.",
    icon: "fa-solid fa-flask",
    type: OpenTemper,
    restricted: true
  });

  Hooks.callAll("temperReady", api);
});
