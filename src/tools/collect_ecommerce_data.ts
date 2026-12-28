import { z } from "zod";
import type { Tool } from "./_types.js";
import { t } from "../i18n.js";

export const ECOMMERCE_PLATFORMS = ["shopify", "walmart", "costco", "bestbuy", "samsclub", "target", "naver", "tiktok", "homedepot", "lowes", "etsy"] as const;

// Page-size limits enforced by the collection API per storefront; sending an
// out-of-range value only wastes a call and comes back as parameter error 1002.
function pageSizeBounds(platform: (typeof ECOMMERCE_PLATFORMS)[number], country?: string): [number, number] {
  switch (platform) {
    case "walmart": return country === undefined || country === "CA" ? [1, 100] : [10, 10];
    case "samsclub": return [10, 10];
    case "tiktok": return [5, 5];
    case "bestbuy": return country === "CA" ? [1, 100] : [1, 20];
    case "target": return [1, 50];
    case "naver": return [1, 30];
    default: return [1, 100];
  }
}

const inputSchema = z.object({
  platform: z.enum(ECOMMERCE_PLATFORMS),
  operation: z.enum(["reviews", "product-detail"]).default("reviews").describe(t({zh:"Product包含商品详情和评分汇总；Reviews获取评论。",en:"Product combines product details and aggregate ratings; Reviews returns buyer reviews."})),
  country: z.string().regex(/^[A-Za-z]{2}$/).optional().describe(t({zh:"Walmart/Costco/Best Buy必填站点国家码。Sam's Club/Target/TikTok Shop/Home Depot/Lowe's/Etsy默认US，Naver Shopping默认KR，Shopify传入品牌productUrl时默认US。",en:"Required storefront country for Walmart/Costco/Best Buy. Omit for Sam's Club/Target/TikTok Shop/Home Depot/Lowe's/Etsy (US), Naver Shopping (KR), and Shopify brand productUrl (US)."})),
  productId: z.string().min(1).max(32).optional().describe(t({zh:"商品ID，与productUrl至少填写一项。",en:"Product ID; supply this or productUrl."})),
  productUrl: z.string().url().max(2048).optional().describe(t({zh:"完整商品链接，与productId至少填写一项。Shopify任意品牌独立站请传商品页URL，自动识别评论插件。",en:"Full product URL; supply this or productId. For any Shopify storefront, pass the product page URL to auto-detect its review plugin."})),
  page: z.number().int().min(1).max(300001).optional().describe(t({zh:"仅Reviews分页；TikTok Shop固定首批，无需传入。",en:"Reviews page only; omit for TikTok Shop's fixed first batch."})),
  pageSize: z.number().int().min(1).max(100).optional().describe(t({zh:"仅支持可变每页数量的平台Reviews；每页上限：Walmart 美国站固定10、加拿大站100，Sam's Club 固定10，TikTok Shop 固定5，Best Buy 美国站20/加拿大站100，Target 50，Naver Shopping 30，Costco、Home Depot、Lowe's 与 Etsy 100，Shopify按插件上限（Judge.me 30 / Okendo 50 / Yotpo与Bazaarvoice 100）；省略按站点默认。",en:"Reviews page size where supported. Limits: Walmart US fixed 10 / CA 100, Sam's Club fixed 10, TikTok Shop fixed 5, Best Buy US 20 / CA 100, Target 50, Naver Shopping 30, Costco, Home Depot, Lowe's & Etsy 100, Shopify per-plugin limit (Judge.me 30 / Okendo 50 / Yotpo & Bazaarvoice 100); omit to use the storefront default."})),
  sort: z.enum(["newest", "oldest", "highest", "lowest", "helpful", "relevance"]).optional().describe(t({zh:"仅Lowe's Reviews排序：newest（默认，最新优先）、oldest（最早优先）、highest（评分从高到低）、lowest（评分从低到高）、helpful（点赞最多优先）、relevance（综合相关度）。其他平台不支持传入。",en:"Lowe's Reviews sort order only: newest (default, most recent), oldest, highest (rating high to low), lowest (rating low to high), helpful (most helpful votes), or relevance. Not supported on other platforms."})),
  nextPageKey: z.string().min(1).max(16384).optional().describe(t({zh:"仅Shopify Okendo插件Reviews翻页（page > 1）：原样透传上一页返回的pagination.nextPageKey。",en:"Shopify Okendo Reviews pagination only (page > 1): pass pagination.nextPageKey from the previous page verbatim."})),
  includeNative: z.boolean().optional().describe(t({zh:"是否附带上游原生数据；默认false。原生块会使响应体积约为3倍，开启时pageSize不得超过20。",en:"Include native upstream data; defaults to false. Native blocks make responses roughly 3x larger, so pageSize must not exceed 20 when this is on."})),
  refresh: z.boolean().optional().describe(t({zh:"请求刷新现有缓存。",en:"Request a refresh of cached data."})),
  allowStale: z.boolean().optional().describe(t({zh:"仅Reviews：是否允许使用过期缓存。",en:"Reviews only: allow stale cached data."})),
  originProductId: z.string().optional().describe(t({zh:"仅Naver Shopping：可选原商品ID映射。",en:"Naver Shopping only: optional origin-product mapping."})),
  merchantId: z.string().optional().describe(t({zh:"仅Naver Shopping：可选商家ID映射。",en:"Naver Shopping only: optional merchant mapping."})),
  storeSlug: z.string().optional().describe(t({zh:"仅Naver Shopping：可选店铺标识映射。",en:"Naver Shopping only: optional storefront mapping."})),
}).strict().superRefine((input, ctx) => {
  if (["walmart", "costco", "bestbuy"].includes(input.platform) && !input.country)
    ctx.addIssue({code:z.ZodIssueCode.custom,message:"country is required for this platform",path:["country"]});
  const fixedCountry = input.platform === "naver" ? "KR" : ["samsclub", "target", "tiktok", "homedepot", "lowes", "etsy"].includes(input.platform) ? "US" : undefined;
  if (fixedCountry && input.country && input.country.toUpperCase() !== fixedCountry)
    ctx.addIssue({code:z.ZodIssueCode.custom,message:`This platform uses country=${fixedCountry}`,path:["country"]});
  if (input.platform !== "naver") for (const field of ["originProductId", "merchantId", "storeSlug"] as const)
    if (input[field] !== undefined) ctx.addIssue({code:z.ZodIssueCode.custom,message:`${field} is only supported for Naver Shopping`,path:[field]});
  if (input.operation === "product-detail") {
    for (const field of ["page", "pageSize", "sort", "allowStale", "nextPageKey"] as const)
      if (input[field] !== undefined) ctx.addIssue({code:z.ZodIssueCode.custom,message:`${field} is not supported for Product`,path:[field]});
  }
  if (input.sort !== undefined && input.platform !== "lowes")
    ctx.addIssue({code:z.ZodIssueCode.custom,message:"sort is only supported for Lowe's reviews",path:["sort"]});
  if (input.nextPageKey !== undefined && input.platform !== "shopify")
    ctx.addIssue({code:z.ZodIssueCode.custom,message:"nextPageKey is only supported for Shopify Okendo pagination",path:["nextPageKey"]});
  if (!input.productId && !input.productUrl) ctx.addIssue({code:z.ZodIssueCode.custom,message:"productId or productUrl is required",path:["productId"]});
  // Native upstream blocks are copied through verbatim and multiply the
  // payload ~3x. At pageSize=100 that lands around a quarter-megabyte of
  // JSON in one tool result, which floods the caller's context.
  if (input.includeNative && input.pageSize !== undefined && input.pageSize > 20)
    ctx.addIssue({code:z.ZodIssueCode.custom,message:"pageSize must be <= 20 when includeNative is true",path:["pageSize"]});
  if (input.platform === "tiktok" && ((input.page !== undefined && input.page !== 1) || (input.pageSize !== undefined && input.pageSize !== 5)))
    ctx.addIssue({code:z.ZodIssueCode.custom,message:"TikTok uses page=1, pageSize=5 and no sort",path:["platform"]});
  if (input.platform !== "tiktok" && input.operation === "reviews" && input.pageSize !== undefined) {
    const country = input.country?.toUpperCase() ?? (input.platform === "naver" ? "KR" : undefined);
    const [min, max] = pageSizeBounds(input.platform, country);
    if (input.pageSize < min || input.pageSize > max)
      ctx.addIssue({code:z.ZodIssueCode.custom,
        message: min === max
          ? `pageSize is fixed at ${min} for ${input.platform}${country ? " " + country : ""}`
          : `pageSize must be between ${min} and ${max} for ${input.platform}${country ? " " + country : ""}`,
        path:["pageSize"]});
  }
});

export const collectEcommerceData: Tool<typeof inputSchema> = {
  name: "collect_ecommerce_data",
  description: t({
    zh: "11个电商平台（Shopify、Walmart、Costco、Best Buy、Sam's Club、Target、Naver Shopping、TikTok Shop、Home Depot、Lowe's、Etsy）商品详情与评论采集：支持 Product（operation=product-detail）与 Reviews。Shopify 传任意品牌商品页 productUrl 即可自动识别主流评论插件（Judge.me/Okendo/Yotpo/Bazaarvoice/Stamped/Loox），Okendo 翻页使用 nextPageKey。Product 返回 data.product 和 data.productSummary，合计0.8积点/商品（Home Depot / Lowe's 2.0积点）；Reviews 返回 data.results，按 max(1, 唯一评论数) × 0.8 积点计费（请求成功无论有没有评论至少扣0.8积点）。上游明确确认ID/URL无效或商品不存在，每次仍扣0.8积点；本地参数错误、超时和服务故障免费。",
    en: "Product (operation=product-detail) and Reviews across 11 ecommerce platforms: Shopify, Walmart, Costco, Best Buy, Sam's Club, Target, Naver Shopping, TikTok Shop, Home Depot, Lowe's, and Etsy. For Shopify, pass any brand productUrl to auto-detect major review plugins (Judge.me/Okendo/Yotpo/Bazaarvoice/Stamped/Loox); Okendo page > 1 uses nextPageKey. Product returns data.product and data.productSummary at 0.8 points/product (2.0 points on Home Depot / Lowe's); Reviews return data.results at max(1, unique_reviews) * 0.8 points (minimum 0.8 points on every successful call, even with 0 reviews). Confirmed invalid IDs/URLs or missing products cost 0.8 points; local validation errors, timeouts, and service failures are free.",
  }),
  inputSchema,
  async execute(input, ctx) {
    const { platform, operation, ...body } = input;
    ctx.logger.info(`collect_ecommerce_data: platform=${platform} operation=${operation}`);
    const country = body.country?.toUpperCase() ?? (platform === "naver" ? "KR" : "US");
    return ctx.client.post(`/api/v1/ecommerce/${platform}/${operation}`, { ...body, country }, 90000);
  },
};
