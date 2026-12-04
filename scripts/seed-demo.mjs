// Fill the demo site with a few weeks of SIMULATED traffic so the dashboard has something to show.
// Sends through the demo's own proxy and /_gotmar relay (the real path), not straight to the store.
//   node scripts/seed-demo.mjs [visits=220]
const DEMO = "http://localhost:3001";
const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const visits = Number(process.argv[2] ?? 220);

const pick = (pairs) => {
  const total = pairs.reduce((a, [, w]) => a + w, 0);
  let r = Math.random() * total;
  for (const [v, w] of pairs) if ((r -= w) <= 0) return v;
  return pairs[0][0];
};
const SOURCES = [
  [{ referer: "https://www.google.com/" }, 30],
  [{ referer: "https://old.reddit.com/r/freelance/" }, 18],
  [{ utm: "chatgpt.com" }, 12],
  [{ utm: "producthunt.com" }, 10],
  [{ referer: "https://news.ycombinator.com/" }, 6],
  [{ utm: "betalist.com" }, 5],
  [{}, 25],
];
const LANDING = [["/", 60], ["/pricing", 22], ["/blog", 18]];
// What a page view leads to: [click label, dest, tag] or null (left).
const NEXT = {
  "/": [[["See pricing", "/pricing", "a"], 34], [["Pricing", "/pricing", "a"], 10], [["Blog", "/blog", "a"], 9], [null, 47]],
  "/pricing": [[["Blog", "/blog", "a"], 8], [["Tidy Invoice", "/", "a"], 12], [null, 80]],
  "/blog": [[["Pricing", "/pricing", "a"], 22], [["Tidy Invoice", "/", "a"], 10], [null, 68]],
};
const DEPTH = { "/": [[25, 15], [50, 25], [75, 25], [100, 35]], "/pricing": [[100, 100]], "/blog": [[100, 100]] };

const post = (body, ua) =>
  fetch(`${DEMO}/_gotmar`, { method: "POST", headers: { "user-agent": ua, origin: DEMO, "content-type": "text/plain" }, body: JSON.stringify(body) });

let sent = 0;
for (let i = 0; i < visits; i++) {
  const ua = Math.random() < 0.35 ? iphone : chrome;
  const src = pick(SOURCES);
  let path = pick(LANDING);
  const qs = src.utm ? `?utm_source=${src.utm}` : "";
  const headers = { "user-agent": ua, "sec-fetch-dest": "document", accept: "text/html", ...(src.referer ? { referer: src.referer } : {}) };
  await (await fetch(`${DEMO}${path}${qs}`, { headers })).arrayBuffer();
  sent++;
  for (let step = 0; step < 4; step++) {
    await post({ t: "scroll", p: path, d: pick(DEPTH[path]) }, ua);
    const next = pick(NEXT[path]);
    if (!next) break;
    const [label, dest, tag] = next;
    await post({ t: "click", p: path, tag, label, dest }, ua);
    await post({ t: "nav", from: path, to: dest }, ua);
    path = dest;
    sent += 3;
  }
}
console.log(`Sent ${visits} simulated landings and ${sent - visits} clicks/navs/scroll reports through ${DEMO}.`);
