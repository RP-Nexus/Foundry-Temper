import { createApp } from "vue";
import type { App } from "vue";
import type { TemperApi } from "../api";
import TemperPanel from "./TemperPanel.vue";
import type { RunTarget } from "./snapshot";
import { refreshView } from "./view-store";

/**
 * Creates the Temper sidebar tab (a tab after Settings that can also be popped out into a window).
 * Done lazily because the sidebar classes only exist once Foundry has loaded.
 *
 * The results are drawn by Vue (TemperPanel.vue). The tab only hands it a container once and keeps
 * its data fresh: it never re-renders the window, so a run that finishes hundreds of tests changes
 * only the rows whose state changed.
 */
export function createTemperTab(api: TemperApi) {
  const { AbstractSidebarTab } = foundry.applications.sidebar;

  class TemperTab extends AbstractSidebarTab {
    static tabName = "temper";

    static DEFAULT_OPTIONS = {
      window: { title: "Temper", resizable: true },
      position: { width: 640, height: 640 }
    };

    #view: App | undefined;
    #unsubscribe: (() => void) | undefined;
    #frame = 0;

    /** GM only: the tab and its popout are never drawn for a player */
    protected _canRender(options: unknown): false | void {
      if (!game.user?.isGM) return false;
      return super._canRender(options);
    }

    protected async _renderHTML(): Promise<HTMLElement> {
      // Vue mounts inside this; its CSS (.tp-mount) passes the tab's height down to the list
      const mount = document.createElement("div");
      mount.className = "tp-mount";
      return mount;
    }

    /** The first render mounts the view; later renders have nothing to do, Vue keeps it up to date */
    protected _replaceHTML(result: HTMLElement, content: HTMLElement): void {
      if (this.#view) return;
      content.replaceChildren(result);
      refreshView(api);
      this.#view = createApp(TemperPanel, {
        onRun: (target?: RunTarget) => void api.run(target),
        onCoverage: (on: boolean) => api.setCoverage(on),
        onReport: () => api.coverageReport(),
        onComponents: (on: boolean) => api.setComponentTests(on)
      });
      this.#view.mount(result);
    }

    protected async _onFirstRender(context: unknown, options: unknown): Promise<void> {
      await super._onFirstRender(context, options);
      // Many updates can arrive in one frame during a run: draw the latest once per frame
      this.#unsubscribe = api.onChange(() => {
        if (this.#frame) return;
        this.#frame = requestAnimationFrame(() => {
          this.#frame = 0;
          refreshView(api);
        });
      });
    }

    protected _onClose(options: unknown): void {
      super._onClose(options);
      this.#unsubscribe?.();
      if (this.#frame) cancelAnimationFrame(this.#frame);
      this.#frame = 0;
      this.#view?.unmount();
      this.#view = undefined;
    }
  }

  return TemperTab;
}
