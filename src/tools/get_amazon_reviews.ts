/**
 * Pangolinfo MCP - tool: get_amazon_reviews
 *
 * Wraps POST /api/v1/scrape (parserName=amzReviewV2) — the Amazon
 * Review API.
 *
 * Verified 2026-05-19 against scrapeapi prod with an Amazon ASIN:
 *   - Synchronous response (no callback needed)
 *   - data.json[0].data.totalReviews — page-wide matching review count, including international reviews (string)
 *   - data.json[0].data.results[] — each review with
 *     { reviewId, date, country, star, author, authorId, authorLink,
 *       title, content, imgs, videos, purchased, vineVoice, helpful,
 *       attributes }
 *   - Pricing: 10 points × pageCount (observed 5 for pageCount=1 on
 *     a partial-result; budget for 10/page)
 *   - Avg latency: ~10s
 */

import { z } from "zod";

import type { Tool } from "./_types.js";
import { t } from "../i18n.js";

const REVIEW_SUPPORTED_SITES = [
  "amz_us",
  "amz_de",
  "amz_uk",
  "amz_jp",
  "amz_fr",
  "amz_it",
  "amz_es",
  "amz_br",
  "amz_au",
  "amz_mx",
  "amz_in",
  "amz_eg",
  "amz_ae",
  "amz_ca",
  "amz_nl",
  "amz_pl",
  "amz_be",
] as const;

type ReviewSite = (typeof REVIEW_SUPPORTED_SITES)[number];

const SITE_TO_DOMAIN: Record<ReviewSite, string> = {
  amz_us: "www.amazon.com",
  amz_de: "www.amazon.de",
  amz_uk: "www.amazon.co.uk",
  amz_jp: "www.amazon.co.jp",
  amz_fr: "www.amazon.fr",
  amz_it: "www.amazon.it",
  amz_es: "www.amazon.es",
  amz_br: "www.amazon.com.br",
  amz_au: "www.amazon.com.au",
  amz_mx: "www.amazon.com.mx",
  amz_in: "www.amazon.in",
  amz_eg: "www.amazon.eg",
  amz_ae: "www.amazon.ae",
  amz_ca: "www.amazon.ca",
  amz_nl: "www.amazon.nl",
  amz_pl: "www.amazon.pl",
  amz_be: "www.amazon.com.be",
};

const inputSchema = z.object({
  asin: z
    .string()
    .regex(
      /^[A-Za-z0-9]{10}$/,
      "ASIN must be 10 letters/digits (case-insensitive; auto-uppercased)",
    )
    .describe(
      t({
        zh: "Amazon ASIN（10 位字母+数字，大小写均可，会自动转大写）。Example: 'B0B4NLGCH5'。",
        en: "Amazon ASIN (10 letters/digits, case-insensitive — auto-uppercased). Example: 'B0B4NLGCH5'.",
      }),
    ),
  site: z.enum(REVIEW_SUPPORTED_SITES).default("amz_us")
    .describe(
      t({
        zh: "Amazon 评论站点，支持法国 amz_fr、意大利 amz_it、西班牙 amz_es、巴西 amz_br、荷兰 amz_nl、波兰 amz_pl、比利时 amz_be、日本 amz_jp 等 17 个站点。默认 amz_us。",
        en: "Amazon review marketplace: 17 supported sites including France (amz_fr), Italy (amz_it), Spain (amz_es), Brazil (amz_br), the Netherlands (amz_nl), Poland (amz_pl), Belgium (amz_be) and Japan (amz_jp). Defaults to amz_us.",
      }),
    ),
  pageCount: z
    .number()
    .int()
    .min(1)
    .max(10)
    .default(1)
    .describe(
      t({
        zh: "拉取的评论页数（1 页约 10 条评论）。**每页扣 10 积点**，请按需控制。默认 1 页。",
        en: "Number of review pages to fetch (~10 reviews per page). **Costs 10 points per page** — control accordingly. Defaults to 1.",
      }),
    ),
  filterByStar: z
    .enum([
      "all_stars",
      "five_star",
      "four_star",
      "three_star",
      "two_star",
      "one_star",
      "positive",
      "critical",
    ])
    .default("all_stars")
    .describe(
      t({
        zh: "按星级筛选。VOC 痛点挖掘建议传 'critical'（1-3 星差评），找改进点；正面卖点提取传 'positive'。",
        en: "Filter by star rating. For VOC pain-point mining, pass 'critical' (1-3 star reviews) to surface defects; for positive-aspect extraction, pass 'positive'.",
      }),
    ),
  filterByKeyword: z
    .string()
    .optional()
    .describe(
      t({
        zh: "按关键词筛选该商品的评论，例如 'great'。省略时不按关键词筛选。",
        en: "Filter reviews for this product by keyword, e.g. 'great'. Omit to fetch reviews without a keyword filter.",
      }),
    ),
  sortBy: z
    .enum(["recent", "helpful"])
    .default("recent")
    .describe(
      t({
        zh: "排序：'recent' 按时间倒序（看最新口碑），'helpful' 按帮助票数（看影响力大的评论）。",
        en: "Sort order: 'recent' (newest first — track current sentiment) or 'helpful' (most-upvoted first — highest impact reviews).",
      }),
    ),
  mediaType: z
    .enum(["all_contents", "media_reviews_only"])
    .default("all_contents")
    .describe(
      t({
        zh: "评论类型：'all_contents' 全部评论，'media_reviews_only' 仅含图片/视频的评论（更真实可信）。",
        en: "Review type: 'all_contents' for all, 'media_reviews_only' for reviews with photos/videos only (higher credibility).",
      }),
    ),
  zipcode: z
    .string()
    .optional()
    .describe(
      t({
        zh: "邮编，必须匹配 site 站点所在国家（amz_us → 美国邮编，amz_jp → 日本邮编 …）。可选；不传时后端会从对应国家邮编池随机挑一个。跨国邮编（如 amz_us + 日本邮编）会被后端拒绝。Examples: 10001 (NY) / 90001 (LA) / 100-0001 (Tokyo).",
        en: "ZIP code that must match the site country (amz_us → US zip, amz_jp → JP zip, ...). Optional; backend picks a random one from the per-country pool when omitted. Cross-country zips (e.g. amz_us + JP zip) are rejected by the backend. Examples: 10001 (NY) / 90001 (LA) / 100-0001 (Tokyo).",
      }),
    ),
});

export const getAmazonReviews: Tool<typeof inputSchema> = {
  name: "get_amazon_reviews",
  description: t({
    zh: `[Amazon 评论批量抓取] 翻页拉某 ASIN 的真实买家评论。支持按关键词、星级和媒体类型筛选，以及按时间或帮助票数排序。
Use when: 用户说"看一下 X 的差评""挖痛点""分析竞品评论""做 VOC""为 Listing 找用户原声"；或新品立项前差评扫描；或 listing 优化要找改进点。
Don't use: 只看 PDP 自带的几条评论摘要（用 get_amazon_product，里面已含 5-10 条 reviews 和 aiReviewsSummary，对快速判断已经够）；按关键词搜索商品（用 search_amazon）。
Returns: data.json[0].data = { totalReviews（当前筛选在页面上显示的匹配总数，含页面展示的海外评论，无信息时为空串）, results[{ asin, reviewId, date, country, star, title, content, author, authorId, authorLink, imgs[], videos, purchased, vineVoice, helpful, attributes }] } — 1 页约 10 条评论。
Locale: date/country 分别提取并保留页面语言原文，例如 date="2026年7月16日"、country="日本"；无法识别时为空串。country 是评论实际国家，可能与请求站点不同，不要用 site 覆盖或将 date 当作统一 ISO 格式。
Redirects: 已确认重定向返回 9206，message 含目标 ASIN；MCP 映射 ASIN_REDIRECTED、retriable=no 并保留 pointCost。原请求正常计费，不自动重试或请求目标。空评论可能补查商品页，增加耗时但不另收费。
ASIN: 优先返回评论自身的变体 ASIN；缺失时使用页面商品 ASIN（不保证是购买变体）；两者均无法识别时返回空串。
Pair with: ↑ asin 常来自 search_amazon / get_amazon_product / list_bestsellers；↓ 评论文本可直接给 LLM 做痛点聚类、关键词提取。
Cost: **10 积点/页**（贵）。建议先 pageCount=1 探一下，确认有数据再 pageCount=3~5 扩量。filterByStar='critical' 优先（差评信号密度最高）。
Tips: filterByStar 取值 = all_stars / five_star ... one_star / positive / critical；sortBy = recent (默认) | helpful；mediaType = all_contents (默认) | media_reviews_only (带图带视频，真实度更高)。`,
    en: `[Amazon review batch scrape] Fetch pages of buyer reviews for an ASIN. Filter by keyword, star rating, or media type and sort by recency or helpful votes.
Use when: user says "look at X's negative reviews" / "mine pain points" / "analyse competitor reviews" / "do VOC" / "find user complaints for Listing copy"; or pre-launch critical-review scan; or finding improvement points for listing optimization.
Don't use: when the few reviews already in the PDP would suffice (get_amazon_product carries 5-10 reviews + aiReviewsSummary — enough for a quick read); for product keyword search (use search_amazon).
Returns: data.json[0].data = { totalReviews (page-wide count matching the current filters, including international reviews shown on the page, empty when unavailable), results[{ asin, reviewId, date, country, star, title, content, author, authorId, authorLink, imgs[], videos, purchased, vineVoice, helpful, attributes }] } — ~10 reviews per page.
Locale: date/country are extracted separately in the page language, e.g. date="2026年7月16日", country="日本"; empty strings when unrecognized. Country is the review's actual region and may differ from site. Do not replace it with site or assume date uses ISO format.
Redirects: Confirmed redirects return 9206 with the destination ASIN in message; MCP maps ASIN_REDIRECTED with retriable=no and preserves pointCost. The original request is billed normally; do not automatically retry or fetch the destination. Empty reviews may trigger product-page verification, adding latency without a separate charge.
ASIN: Uses the review variant ASIN when available; otherwise falls back to the page product ASIN (not necessarily the purchased variant). Empty if neither can be identified.
Pair with: ↑ asin typically from search_amazon / get_amazon_product / list_bestsellers; ↓ review text can be fed directly to an LLM for pain-point clustering and keyword extraction.
Cost: **10 points per page** (expensive). Start with pageCount=1 to confirm data, scale to 3-5 only when needed. Prefer filterByStar='critical' — highest signal density.
Tips: filterByStar = all_stars / five_star ... one_star / positive / critical; sortBy = recent (default) | helpful; mediaType = all_contents (default) | media_reviews_only (with photos/videos, higher credibility).`,
  }),
  inputSchema,
  async execute(input, ctx) {
    // See get_amazon_product: backend doesn't validate ASIN format; upper-case
    // here so a lowercased asin from the agent still resolves.
    const asin = input.asin.toUpperCase();
    const domain = SITE_TO_DOMAIN[input.site];
    const url = `https://${domain}`;
    ctx.logger.info(
      `get_amazon_reviews: asin=${asin} site=${input.site} pageCount=${input.pageCount} filter=${input.filterByStar} sort=${input.sortBy} mediaType=${input.mediaType}`,
    );
    return ctx.client.post("/api/v1/scrape", {
      url,
      site: "",
      bizContext: {
        bizKey: "review",
        pageCount: input.pageCount,
        asin,
        filterByStar: input.filterByStar,
        ...(input.filterByKeyword !== undefined ? { filterByKeyword: input.filterByKeyword } : {}),
        sortBy: input.sortBy,
        ...(input.zipcode ? { zipcode: input.zipcode } : {}),
      },
      format: "json",
      formatType: "all_formats",
      mediaType: input.mediaType,
      parserName: "amzReviewV2",
    });
  },
};
