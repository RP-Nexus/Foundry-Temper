/**
 * The original source of a system file, to show next to what ran. The dev server serves it as a
 * JavaScript module when asked with ?raw ("export default \"...\""), so the text is read back out of
 * that string. Resolves to null when it can't be fetched (not the dev server, or an unknown file).
 */
export async function fetchSource(shortPath: string): Promise<string[] | null> {
  const systemId = (game as { system?: { id?: string } }).system?.id;
  if (!systemId) return null;
  try {
    const response = await fetch(`/systems/${systemId}/${shortPath}?raw`);
    if (!response.ok) return null;
    const module = (await response.text()).trim();
    const literal = /^export default (".*");?$/s.exec(module);
    if (!literal) return null;
    return (JSON.parse(literal[1]!) as string).split(/\r?\n/);
  } catch {
    return null;
  }
}
