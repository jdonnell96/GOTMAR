/** Form posts that change account state must come from this site. */
export function sameOrigin(request: Request): boolean {
  // Browsers set Sec-Fetch-Site themselves; page scripts can't change it. Trust it when present.
  // It matters because dashboard pages use `Referrer-Policy: no-referrer` (to keep the private key
  // out of other sites' logs), and under that policy a same-site form post sends `Origin: null`.
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}
