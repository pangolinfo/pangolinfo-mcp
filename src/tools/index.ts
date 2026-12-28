/**
 * Pangolinfo MCP - tool registry.
 *
 * Per CONTRACT.md §0 — `server.ts` reads this list and registers
 * each tool with the MCP SDK. Adding a new tool means: implement
 * `<name>.ts`, import it here, append to the array.
 */

import type { Tool } from "./_types.js";

import { searchAmazon } from "./search_amazon.js";
import { getAmazonProduct } from "./get_amazon_product.js";
import { getAmazonDeliveryTime } from "./get_amazon_delivery_time.js";
import { getAmazonReviews } from "./get_amazon_reviews.js";
import { listBestsellers } from "./list_bestsellers.js";
import { listNewReleases } from "./list_new_releases.js";
import { listSellerProducts } from "./list_seller_products.js";
import { listCategoryProducts } from "./list_category_products.js";
import { calculateAmazonProfit } from "./calculate_amazon_profit.js";
import { aiSearch } from "./ai_search.js";
import { keywordTrends } from "./keyword_trends.js";
import { scrapeUrl } from "./scrape_url.js";
import { searchAmazonAlexa } from "./search_amazon_alexa.js";
import { getAmazonAlexaQuestions } from "./get_amazon_alexa_questions.js";
import { pangolinfoCapabilities } from "./pangolinfo_capabilities.js";
import { accountQuotaStatus } from "./account_quota_status.js";
import { collectEcommerceData } from "./collect_ecommerce_data.js";
import { searchEcommerce } from "./search_ecommerce.js";
import { commerceMatchProduct } from "./commerce_match_product.js";
import { collectLinkedinData } from "./collect_linkedin_data.js";
import { searchLinkedin } from "./search_linkedin.js";
import { searchLocalMaps } from "./search_local_maps.js";
import { wipoSearch } from "./wipo_search.js";
import { pacerSearch } from "./pacer_search.js";

/**
 * 24 个工具：22 个同步数据工具 + 2 个 0 积点自省工具（pangolinfo_capabilities 本地目录 + account_quota_status 实时余额/QPS）。
 * - 完整保留 0.15.0 的全部 19 个工具名与契约，确保 6 个开源 pangolinfo-skills 与老客户零破坏升级；
 * - 0.16.0（V9/V3.2 对齐）：电商扩展至 11 平台（新增 Etsy），新增 account_quota_status、
 *   commerce_match_product（/api/v3/commerce/match）、search_local_maps（/api/v3/serp/maps）、
 *   wipo_search（/api/v3/compliance/wipo）与 pacer_search（/api/v3/compliance/pacer）；
 * - 仍排除公开社媒（内部路径）、异步任务及已下线的 amzscope 类目/利基 5 工具。
 */
export const tools: Tool[] = [
  pangolinfoCapabilities,
  accountQuotaStatus,
  collectEcommerceData,
  searchEcommerce,
  commerceMatchProduct,
  collectLinkedinData,
  searchLinkedin,
  searchAmazon,
  getAmazonProduct,
  getAmazonDeliveryTime,
  getAmazonReviews,
  listBestsellers,
  listNewReleases,
  listSellerProducts,
  listCategoryProducts,
  calculateAmazonProfit,
  aiSearch,
  keywordTrends,
  searchLocalMaps,
  wipoSearch,
  pacerSearch,
  scrapeUrl,
  searchAmazonAlexa,
  getAmazonAlexaQuestions,
];
