/**
 * The coverage switch. Coverage needs the dev server to serve the code instrumented, which Temper's
 * Vite plugin (vite-plugin.mjs) does when asked through this endpoint. It only exists when Foundry
 * is opened through a dev server whose config uses that plugin.
 */
const ENDPOINT = "/__temper/coverage";

/** Does the server Foundry was loaded from have Temper's plugin? Asked once, at startup. */
export async function probeCoverageServer(): Promise<boolean> {
  try {
    const response = await fetch(ENDPOINT);
    if (!response.ok) return false;
    const body: unknown = await response.json();
    return typeof body === "object" && body !== null && "on" in body;
  } catch {
    return false;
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
    throw new Error(
      `The server refused (${response.status}). Coverage needs Foundry opened through a Vite dev server that uses Temper's plugin (vite-plugin.mjs).`
    );
  }
  location.reload();
}
