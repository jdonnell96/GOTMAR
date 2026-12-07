"use server";

import { runAudit } from "@gotmar/audit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guardedFetch } from "@/lib/guard";
import { submitIndexNow } from "@/lib/indexnow";
import { siteForKey } from "@/lib/access";
import { allowRequest } from "@/lib/limits";
import { isoWeek } from "@/lib/dashboard";
import { aiPrompts, listings } from "@/lib/grow";
import { applyOwnerProfile, cleanProfile, saveLastAudit, setSiteUrl, siteAddress, updateSite } from "@/lib/store";

const refresh = (key: string) => revalidatePath(`/d/${key}`, "layout");

export async function runSiteAudit(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const url = String(formData.get("url") ?? "").trim();
  const access = await siteForKey(key);
  if (!access || !url) return;
  const { site } = access;
  // Each run crawls up to 26 pages of the target site: a couple a minute per site is plenty.
  if (!allowRequest("site-audit", site.siteKey, 2)) return;
  // maxPages: also crawl up to 25 sitemap pages, so the note can say "a page broke this week".
  let report;
  try {
    report = await runAudit(url, { fetch: guardedFetch, maxPages: 25 });
  } catch {
    // Not a web address, or one the server won't fetch (private network): say so on Site health.
    redirect(`/d/${key}/health?error=url`);
  }
  await saveLastAudit(site.siteKey, report);
  // The owner chose this URL, so it can be the site address if none is set yet.
  await setSiteUrl(site.siteKey, report.finalUrl, "audit");
  refresh(key);
}

const lines = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Settings: product name and profile. Dashboard edits win over gotmar.config.json. */
export async function saveProfile(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const access = await siteForKey(key);
  if (!access) return;
  const name = String(formData.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const profile = cleanProfile({
    oneLiner: formData.get("oneLiner"),
    category: formData.get("category"),
    audience: formData.get("audience"),
    keywords: lines(formData.get("keywords")),
    competitors: lines(formData.get("competitors")),
    // Questions can contain commas, so one per line only.
    questions: String(formData.get("questions") ?? "").split(/\r?\n/),
  });
  await updateSite(access.site.siteKey, (site) => {
    if (name) {
      site.name = name;
      site.nameSet = true;
    }
    applyOwnerProfile(site, profile);
  });
  refresh(key);
  redirect(`/d/${key}/settings?saved=1`);
}

/** Launch page: the owner marks a listing as submitted (or un-marks it). */
export async function toggleListing(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const id = String(formData.get("id") ?? "");
  const access = await siteForKey(key);
  if (!access || !listings(access.site).some((l) => l.id === id)) return;
  await updateSite(access.site.siteKey, (site) => {
    const done = new Set(site.listingsDone ?? []);
    if (done.has(id)) done.delete(id);
    else done.add(id);
    site.listingsDone = [...done];
  });
  refresh(key);
}

/** AI visibility: log whether this week's answer mentioned the product. */
export async function logAiCheck(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const id = String(formData.get("id") ?? "");
  const answer = String(formData.get("answer") ?? "");
  const access = await siteForKey(key);
  if (!access || !aiPrompts(access.site).some((p) => p.id === id)) return;
  if (answer !== "yes" && answer !== "no" && answer !== "clear") return;
  const week = isoWeek();
  await updateSite(access.site.siteKey, (site) => {
    const checks = { ...(site.aiChecks ?? {}) };
    const thisWeek = { ...(checks[week] ?? {}) };
    if (answer === "clear") delete thisWeek[id];
    else thisWeek[id] = answer;
    checks[week] = thisWeek;
    // Keep 12 weeks.
    for (const w of Object.keys(checks).sort().slice(0, -12)) delete checks[w];
    site.aiChecks = checks;
  });
  refresh(key);
}

/** Setup: the owner verified with Google a way Gotmar can't see (DNS record, Google Analytics). */
export async function confirmGoogle(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const access = await siteForKey(key);
  if (!access) return;
  await updateSite(access.site.siteKey, (site) => {
    site.googleConfirmedAt ??= new Date().toISOString();
  });
  refresh(key);
}

/** Site health: the owner added the site to Bing Webmaster Tools (an import from Search Console leaves no tag to find). */
export async function confirmBing(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const access = await siteForKey(key);
  if (!access) return;
  await updateSite(access.site.siteKey, (site) => {
    site.bingConfirmedAt ??= new Date().toISOString();
  });
  refresh(key);
}

/** Settings: turn the Monday note email on or off. */
export async function setNoteEmail(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const on = formData.get("on") === "1";
  const access = await siteForKey(key);
  if (!access) return;
  await updateSite(access.site.siteKey, (site) => {
    site.emailOff = !on;
  });
  refresh(key);
}

/** Setup and Site health: send every sitemap page to Bing and other IndexNow engines. */
export async function sendToBing(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const access = await siteForKey(key);
  if (!access) return;
  const address = siteAddress(access.site);
  if (!address || !allowRequest("indexnow", access.site.siteKey, 2)) return;
  const result = await submitIndexNow(address, guardedFetch);
  await updateSite(access.site.siteKey, (site) => {
    site.indexNow = result;
  });
  refresh(key);
}

/** Settings: the signed-in owner turns the private link off or back on. */
export async function setPrivateLink(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const on = formData.get("on") === "1";
  const access = await siteForKey(key);
  // Holding the link isn't enough: only the account that owns the site can change this.
  if (!access || !access.viewer || access.site.ownerId !== access.viewer.id) return;
  await updateSite(access.site.siteKey, (site) => {
    if (on) delete site.linkOff;
    else site.linkOff = true;
  });
  refresh(key);
  // The private link may have just stopped working for this URL: continue on the account URL.
  redirect(`/d/${access.site.siteKey}/settings?saved=link`);
}

/** Settings: the site address used for the click map, tracked links and weekly audits. */
export async function saveSiteUrl(formData: FormData): Promise<void> {
  const key = String(formData.get("key") ?? "");
  const access = await siteForKey(key);
  if (!access) return;
  const saved = await setSiteUrl(access.site.siteKey, formData.get("siteUrl"), "owner");
  refresh(key);
  redirect(`/d/${key}/settings?${saved ? "saved=url" : "error=url"}`);
}
