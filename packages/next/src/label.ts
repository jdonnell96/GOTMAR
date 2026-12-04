// Pure (no React/Next imports) so it can be unit-tested and reused.
const MAX_LABEL = 40;

/** Strip anything that could be personal from visible text before it leaves the browser. */
export function cleanLabel(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\d[\d\s().-]{5,}\d/g, "[number]")
    .trim()
    .slice(0, MAX_LABEL);
}
