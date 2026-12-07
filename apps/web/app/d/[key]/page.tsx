import { LAUNCH_CHANNELS } from "@gotmar/audit";
import Link from "next/link";
import { after } from "next/server";
import { PageHead } from "@/components/dash-bits";
import { SetupChecklist } from "@/components/setup-checklist";
import { StatCards } from "@/components/stat-cards";
import { StatusStrip } from "@/components/status-strip";
import { LiveRefresh } from "@/components/live";
import { authMode } from "@/lib/auth";
import { auditStale, autoSetup, refreshAudit } from "@/lib/auto-setup";
import { isoWeek, loadDashboard, plural, profileGaps, viewsFromSource, viewsUnder } from "@/lib/dashboard";
import { aiPrompts, COMMUNITY_SOURCES, communityTerms, listings, pageIdeas } from "@/lib/grow";
import { computeStats, formatRevenue } from "@/lib/stats";
import { computeSetup } from "@/lib/setup";
import { computeMilestones, milestoneOptions, launchVisits, newlyDone } from "@/lib/status";
import { cleanSiteUrl, siteAddress, updateSite } from "@/lib/store";

export const dynamic = "force-dynamic";
// The setup buttons on this page run an audit (up to 26 page fetches) in a server action.
export const maxDuration = 60;

function AccountBanner({
  dashKey,
  via,
  ownerId,
  siteKey,
  viewerId,
  added,
  claim,
}: {
  dashKey: string;
  via: "link" | "account";
  ownerId?: string;
  siteKey: string;
  viewerId: string | null;
  added: boolean;
  claim?: string;
}) {
  const box = { marginBottom: 20 };
  if (added) {
    return (
      <div className="notice-ok" role="status" style={box}>
        <strong>Added to your account.</strong>
        <p>
          It&rsquo;s listed under <Link href="/sites">Your sites</Link>. The private link keeps working too.
        </p>
      </div>
    );
  }
  if (via !== "link") return null;
  if (claim === "owned-by-other") {
    return (
      <div className="callout" style={box}>
        This site is already in another Gotmar account, so it can&rsquo;t be added to yours.
      </div>
    );
  }
  if (!viewerId) {
    if (authMode() === "off") return null;
    // Already in an account: offering "Create free account" here would only end in a refusal.
    if (ownerId) {
      return (
        <form className="callout spread" style={box} action="/api/sites/claim" method="post">
          <input type="hidden" name="key" value={dashKey} />
          <span>
            <strong>This site is saved to a Gotmar account.</strong> You&rsquo;re viewing it through its private link. If the account is
            yours, sign in to manage it.
          </span>
          <span className="claim-actions">
            <button className="btn btn-small" type="submit" name="mode" value="sign-in">
              Sign in
            </button>
          </span>
        </form>
      );
    }
    return (
      <form className="callout spread" style={box} action="/api/sites/claim" method="post">
        <input type="hidden" name="key" value={dashKey} />
        <span>
          <strong>Save this dashboard to an account.</strong> You&rsquo;re using its private link. A free account keeps it with your
          other sites and sends you the Monday note.
        </span>
        <span className="claim-actions">
          <button className="btn btn-primary btn-small" type="submit" name="mode" value="sign-up">
            Create free account
          </button>
          <button className="btn btn-small" type="submit" name="mode" value="sign-in">
            Sign in
          </button>
        </span>
      </form>
    );
  }
  if (ownerId === viewerId) {
    return (
      <div className="callout" style={box}>
        This site is in your account. <Link href={`/d/${siteKey}`}>Open it from Your sites</Link> instead of the private link.
      </div>
    );
  }
  if (ownerId) return null;
  return (
    <div className="callout spread" style={box}>
      <span>
        <strong>This site isn&rsquo;t in your account yet.</strong> Add it to keep it with your other sites and get the Monday note.
      </span>
      <form action="/api/sites/claim" method="post">
        <input type="hidden" name="key" value={dashKey} />
        <button className="btn btn-primary btn-small" type="submit">
          Add to my account
        </button>
      </form>
    </div>
  );
}

export default async function Overview({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ added?: string; claim?: string }>;
}) {
  const { key } = await params;
  const { added, claim } = await searchParams;
  const { site, via, viewer, hits } = await loadDashboard(key);
  const base = `/d/${key}`;

  const address = siteAddress(site);
  if (hits.length) {
    // Keep when the first hit arrived, so setup can still show it after the hit ages out.
    if (!site.firstHitAt) {
      const first = new Date(Math.min(...hits.map((h) => h.ts))).toISOString();
      site.firstHitAt = first;
      after(() => updateSite(site.siteKey, (s) => void (s.firstHitAt ??= first)));
    }
    // The site is live and we know where it is: run the first audit and Bing submission ourselves.
    if (address && !site.lastAudit && !site.autoSetupAt) {
      site.autoSetupAt = new Date().toISOString();
      after(() => autoSetup(site.siteKey, address));
    }
  }
  // A day-old audit is re-run in the background, so fixes the agent deployed turn green the same day.
  if (address && site.lastAudit && auditStale(site)) after(() => refreshAudit(site.siteKey, address));
  const setup = computeSetup(site, hits, base);
  const milestones = computeMilestones(hits, site.lastAudit, milestoneOptions(site, base));
  // Remember when each milestone first turned green, so a quiet month later doesn't undo it.
  const fresh = newlyDone(milestones, site.milestonesDone);
  if (fresh.length) {
    const at = new Date().toISOString();
    after(() =>
      updateSite(site.siteKey, (s) => {
        s.milestonesDone ??= {};
        for (const id of fresh) s.milestonesDone[id] ??= at;
      }),
    );
  }

  const stats = computeStats(hits);
  // No saved address yet: offer the host visits arrive on, for the owner to confirm (never saved by itself).
  const suggested = !address && stats.seenHost ? cleanSiteUrl(`https://${stats.seenHost}`) : null;
  const maxDay = Math.max(1, ...stats.daily.map((d) => d.views));
  const revenue7 = formatRevenue(stats.revenue7);
  const revenue28 = formatRevenue(stats.revenue28);

  // "Grow" summary: one line per free growth page, so they're discoverable from here.
  const launched = launchVisits(hits).filter((r) => r.visits > 0).length;
  const listingCount = listings(site).length;
  const listed = (site.listingsDone ?? []).length;
  const ideas = pageIdeas(site);
  const ideasLive = ideas.filter((i) => viewsUnder(hits, i.path) > 0).length;
  const prompts = aiPrompts(site);
  const week = site.aiChecks?.[isoWeek()] ?? {};
  const checked = prompts.filter((p) => week[p.id]).length;
  const mentioned = prompts.filter((p) => week[p.id] === "yes").length;
  const terms = communityTerms(site);
  const communityVisits = viewsFromSource(hits, COMMUNITY_SOURCES.map((c) => c.name), { community: true });
  const gaps = profileGaps(site.profile);

  const grow = [
    {
      href: `${base}/launch`,
      title: "Launch",
      done: launched > 0,
      line: launched
        ? `Launched on ${launched} of ${LAUNCH_CHANNELS.length} channels · ${listed} of ${listingCount} listings`
        : `${LAUNCH_CHANNELS.length} launch channels and more free listings, each with a tracked link.`,
    },
    {
      href: `${base}/community`,
      title: "Community",
      done: communityVisits > 0,
      line: terms.some((t) => t.why !== "name")
        ? `Find people talking about ${terms
            .filter((t) => t.why !== "name")
            .slice(0, 2)
            .map((t) => `“${t.term}”`)
            .join(" or ")} this week.`
        : "Find threads where people need what you built.",
      ...(communityVisits ? { line: `${plural(communityVisits, "visit")} from communities in 28 days. Find this week’s threads.` } : {}),
    },
    {
      href: `${base}/content`,
      title: "Content",
      done: ideasLive > 0,
      line: `${ideasLive} of ${ideas.length} page ideas live · prompts ready for your agent.`,
    },
    {
      href: `${base}/ai`,
      title: "AI visibility",
      done: mentioned > 0,
      line: prompts.length ? `${checked ? `Mentioned in ${mentioned} of ${checked} answers checked` : "Not checked"} this week · ${plural(prompts.length, "question")}.` : "See whether ChatGPT, Perplexity and Claude recommend you.",
    },
  ];

  return (
    <main>
      <PageHead
        title="Overview"
        aside={
          <Link className="btn" href={`${base}/note`}>
            Preview Monday note
          </Link>
        }
      >
        Last 28 days. Visits are page loads by people; crawlers are counted separately.
      </PageHead>

      <AccountBanner dashKey={key} via={via} ownerId={site.ownerId} siteKey={site.siteKey} viewerId={viewer?.id ?? null} added={!!added} claim={claim} />

      <SetupChecklist setup={setup} dashKey={key} address={address} suggested={suggested} />

      {setup.live ? null : <LiveRefresh everyMs={60_000} maxMinutes={30} />}
      <StatusStrip milestones={milestones} showNext={!setup.current} quiet={!!setup.current} />

      <StatCards stats={stats} />

      {revenue7 || revenue28 ? (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="spread">
            <div>
              <div className="stat-label">Revenue, last 7 days</div>
              <div className="stat">{revenue7 ?? "None"}</div>
              <div className="stat-sub">
                {plural(stats.purchases7, "new purchase")} · {revenue28 ?? "none"} in 28 days, including renewals
              </div>
            </div>
            <p className="muted" style={{ fontSize: "0.85rem", maxWidth: 360, margin: 0 }}>
              From your Stripe webhook. Shown next to traffic, not credited to a source: Gotmar stores no visitor ID, so it can&apos;t know which visit paid.
            </p>
          </div>
        </div>
      ) : null}

      <div className="card" style={{ marginTop: 16 }}>
        <div className="spread">
          <h3 style={{ margin: 0 }}>Visits per day</h3>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            Last 28 days · {stats.views28} visits ·{" "}
            <Link href={`${base}/traffic`} className="status-action">
              Where they came from →
            </Link>
          </span>
        </div>
        <div className="bars" aria-label="Visits per day">
          {stats.daily.map((d) => (
            <div
              key={d.day}
              className={`bar ${d.views === 0 ? "zero" : ""}`}
              style={{ height: `${(d.views / maxDay) * 100}%` }}
              title={`${d.day}: ${d.views} visits, ${d.bots} crawler requests`}
            />
          ))}
        </div>
      </div>

      <div className="section-head" style={{ marginTop: 36, marginBottom: 14 }}>
        <h2 style={{ fontSize: "1.35rem" }}>Grow this week</h2>
        <p style={{ margin: 0 }}>
          Free, and the posting stays yours: we find the places, write the prompts for your agent, and turn things green when visits
          arrive.
        </p>
      </div>
      {gaps.length > 2 ? (
        <div className="callout spread" style={{ marginBottom: 12 }}>
          <span>Tell Gotmar what you sell and who it&rsquo;s for, and these pages fill in with your keywords, competitors and questions.</span>
          <Link className="btn btn-small btn-primary" href={`${base}/settings`}>
            Add your product profile
          </Link>
        </div>
      ) : null}
      <div className="grid grid-2 grow-grid">
        {grow.map((g) => (
          <Link key={g.href} href={g.href} className={`card grow-card ${g.done ? "done" : ""}`}>
            <h3>
              {g.title} <span aria-hidden="true">→</span>
            </h3>
            <p>{g.line}</p>
          </Link>
        ))}
      </div>

      <div className="section-head" style={{ marginTop: 40 }}>
        <h2 style={{ fontSize: "1.35rem" }}>Coming with Pro</h2>
        <p>Research and writing cost us per use, so they&rsquo;ll be on Pro. Everything in the sidebar stays free.</p>
      </div>
      <div className="grid grid-3">
        <div className="card locked">
          <h3>Keyword research</h3>
          <p>Search volumes, difficulty and the questions your buyers ask, for your niche and your competitors.</p>
        </div>
        <div className="card locked">
          <h3>Blog briefs and drafts</h3>
          <p>One brief a week that your agent turns into a post you approve. Runs via <code>npx gotmar research</code>.</p>
        </div>
        <div className="card locked">
          <h3>Automatic AI answer tracking</h3>
          <p>We ask ChatGPT, Perplexity, Claude and Gemini your buyers&rsquo; questions every week and chart how often you&rsquo;re named.</p>
        </div>
      </div>
      <div style={{ marginTop: 16 }}>
        <Link className="btn btn-primary" href="/pro?from=dashboard">
          Join the Pro waitlist
        </Link>
      </div>
    </main>
  );
}
