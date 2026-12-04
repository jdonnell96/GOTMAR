export { gotmar, gotmarEvent, trackRequest, handleRelay, buildHit, DEFAULT_ENDPOINT } from "./track.js";
export type { GotmarOptions, Hit, EventHit, UiHit } from "./track.js";
export { RELAY_PATH } from "./relay-path.js";
// <GotmarScript /> lives at "@gotmar/next/script" so server code never pulls in React client code.
export {
  gotmarSitemap,
  gotmarRobots,
  gotmarLlmsTxt,
  renderLlmsTxt,
  gotmarIndexNowKey,
  gotmarJsonLd,
  AI_SEARCH_CRAWLERS,
  AI_TRAINING_CRAWLERS,
} from "./seo.js";
export type { SitemapRoute, LlmsTxtOptions, LlmsTxtLink } from "./seo.js";
export { classifyBot, classifySource, deviceFromUa } from "./classify.js";
export type { BotInfo, BotType, SourceInfo, SourceType } from "./classify.js";
