/**
 * The coverage switch. Coverage needs the dev server to serve the code instrumented, which Temper's
 * Vite plugin (vite-plugin.mjs) does when asked through this endpoint. It only exists when Foundry
 * is opened through a dev server whose config uses that plugin.
 */
const ENDPOINT = "/__temper/coverage";

export interface CoverageServer {
  /** Is there a dev server with Temper's plugin behind this page? */
  found: boolean;
  /** What the package must install before coverage can work, or empty */
  missing: string;
}

/** Does the server Foundry was loaded from have Temper's plugin? Asked once, at startup. */
export async function probeCoverageServer(): Promise<CoverageServer> {
  try {
    const response = await fetch(ENDPOINT);
    if (!response.ok) return { found: false, missing: "" };
    const body = (await response.json()) as { on?: unknown; missing?: unknown } | null;
    if (typeof body !== "object" || body === null || !("on" in body)) return { found: false, missing: "" };
    return { found: true, missing: typeof body.missing === "string" ? body.missing : "" };
  } catch {
    return { found: false, missing: "" };
  }
}

/**
 * Asks the dev server to serve the code instrumented (or plain), then reloads: modules the page
 * already loaded stay as they were, so only a reload picks up the change.
 */
export async function setCoverageEnabled(on: boolean): Promise<void> {
  let response: Response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-temper": "1" },
      body: JSON.stringify({ on })
    });
  } catch {
    throw new Error("The dev server didn't answer. Open Foundry through the Vite dev server.");
  }
  if (!response.ok) {
    // The plugin says what is wrong when it can (for example the library the package must install)
    const said = await response.json().then((body: { error?: string }) => body?.error, () => undefined);
    if (said && response.status !== 403) throw new Error(said);
    throw new Error(
      `The server refused (${response.status}). Coverage needs Foundry opened through a Vite dev server that uses Temper's plugin (vite-plugin.mjs).`
    );
  }
  location.reload();
}
