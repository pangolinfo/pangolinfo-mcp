import { z } from "zod";
import type { Tool } from "./_types.js";
import { t } from "../i18n.js";
import { ECOMMERCE_PLATFORMS } from "./collect_ecommerce_data.js";

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const COUNTRY_REQUIRED_PLATFORMS = new Set(["walmart", "bestbuy", "costco"]);
const FIXED_US_PLATFORMS = new Set(["samsclub", "target", "tiktok", "homedepot"]);
const LOEWE_SEARCH_COUNTRIES = new Set(["US", "EU", "DE", "FR", "ES", "IT", "GB"]);
const PAGED_PLATFORMS = new Set(["walmart", "bestbuy", "costco", "target", "homedepot", "loewe"]);

/**
 * Validate and normalize a public HTTPS hostname for Shopify search.
 * Mirrors Java ReviewCollectionController.normalizePublicDomain:
 * accepts bare hostname or HTTPS URL, rejects http/non-https, userinfo,
 * explicit ports, localhost/local/internal/invalid domains, and IP literals.
 */
export function normalizePublicDomain(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /[\s\x00-\x1f\x7f]/.test(trimmed)) return null;
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  if (hasScheme && !/^https:\/\//i.test(trimmed)) return null;
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  const authority = candidate.slice("https://".length).split(/[/?#]/, 1)[0] ?? "";
  if (!authority || authority.includes("@") || authority.includes(":")) return null;

  let uri: URL;
  try {
    uri = new URL(candidate);
  } catch {
    return null;
  }
  const host = uri.hostname.toLowerCase();
  if (
    uri.protocol !== "https:" ||
    uri.username !== "" ||
    uri.password !== "" ||
    uri.port !== "" ||
    !host ||
    !host.includes(".") ||
    host.startsWith(".") ||
    host.endsWith(".") ||
    host.includes("..") ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".invalid") ||
    /^[0-9.]+$/.test(host) ||
    host.includes(":")
  ) {
    return null;
  }
  return host;
}

const inputSchema = z
  .object({
    platform: z.enum(ECOMMERCE_PLATFORMS).describe(
      t({
        zh: "目标电商平台：shopify、walmart、costco、bestbuy、samsclub、target、naver、tiktok、homedepot、loewe。",
        en: "Target ecommerce platform: shopify, walmart, costco, bestbuy, samsclub, target, naver, tiktok, homedepot, or loewe.",
      }),
    ),
    keyword: z.string().trim().min(1).max(200).describe(
      t({
        zh: "搜索关键词（1–200个可打印字符）。",
        en: "Search keyword (1–200 printable characters).",
      }),
    ),
    country: z.string().trim().regex(/^[A-Za-z]{2}$/).optional().describe(
      t({
        zh: "站点国家码（2位字母）：walmart/bestbuy/costco 必填且仅支持 US 或 CA；samsclub/target/tiktok/homedepot 可选，默认 US；naver 可选，默认 KR；loewe 可选，默认 US（支持 US/EU/DE/FR/ES/IT/GB）；shopify 禁止传入。",
        en: "2-letter storefront country code: required (US or CA) for walmart/bestbuy/costco; optional (defaults to US) for samsclub/target/tiktok/homedepot; optional (defaults to KR) for naver; optional (defaults to US; supports US/EU/DE/FR/ES/IT/GB) for loewe; forbidden for shopify.",
      }),
    ),
    domain: z.string().trim().min(1).max(2048).optional().describe(
      t({
        zh: "仅 shopify 必填：品牌独立站公网域名或 HTTPS URL（如 colourpop.com），禁止内网地址、IP 或端口；其他 9 个平台禁止传入。",
        en: "Required for shopify only: public storefront hostname or HTTPS URL (e.g. colourpop.com); no localhost/private hosts, IPs, or ports. Forbidden on the other 9 platforms.",
      }),
    ),
    page: z.number().int().min(1).max(20).optional().describe(
      t({
        zh: "分页页码（1–20）：仅支持 walmart US、bestbuy（US/CA）、costco（US/CA）、target（US）、homedepot（US）、loewe；walmart CA 仅支持 page=1；shopify/samsclub/naver/tiktok 禁止传入。",
        en: "Page number (1–20): supported on walmart US, bestbuy (US/CA), costco (US/CA), target (US), homedepot (US), and loewe. Walmart CA only supports page=1. Forbidden on shopify, samsclub, naver, and tiktok.",
      }),
    ),
    limit: z.number().int().min(1).max(50).optional().describe(
      t({
        zh: "单次返回结果条数上限（1–50），省略时默认 20。",
        en: "Maximum number of results to return (1–50); defaults to 20 when omitted.",
      }),
    ),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (CONTROL_CHAR_RE.test(input.keyword)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "keyword must contain printable characters without control characters",
        path: ["keyword"],
      });
    }

    const rawCountry = input.country?.toUpperCase();
    const country = rawCountry === "UK" ? "GB" : rawCountry;

    if (input.platform === "shopify") {
      if (input.country !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "country is not supported for shopify search",
          path: ["country"],
        });
      }
      if (input.page !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "page is not supported for shopify search",
          path: ["page"],
        });
      }
      if (!input.domain) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "domain is required for shopify search",
          path: ["domain"],
        });
      } else if (!normalizePublicDomain(input.domain)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "domain must be a valid public HTTPS hostname",
          path: ["domain"],
        });
      }
      return;
    }

    if (input.domain !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "domain is only supported for shopify search",
        path: ["domain"],
      });
    }

    if (COUNTRY_REQUIRED_PLATFORMS.has(input.platform)) {
      if (country !== "US" && country !== "CA") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `country must be US or CA for ${input.platform}`,
          path: ["country"],
        });
      }
    } else if (input.platform === "naver") {
      if (country !== undefined && country !== "KR") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Naver Shopping search only supports country=KR",
          path: ["country"],
        });
      }
    } else if (FIXED_US_PLATFORMS.has(input.platform)) {
      if (country !== undefined && country !== "US") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${input.platform} search only supports country=US`,
          path: ["country"],
        });
      }
    } else if (input.platform === "loewe") {
      if (country !== undefined && !LOEWE_SEARCH_COUNTRIES.has(country)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Loewe search only supports country in US, EU, DE, FR, ES, IT, GB",
          path: ["country"],
        });
      }
    }

    if (input.page !== undefined) {
      if (!PAGED_PLATFORMS.has(input.platform)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `page is not supported for ${input.platform} search`,
          path: ["page"],
        });
      } else if (input.platform === "walmart" && country === "CA" && input.page !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Walmart CA search only supports page=1",
          path: ["page"],
        });
      }
    }
  });

export const searchEcommerce: Tool<typeof inputSchema> = {
  name: "search_ecommerce",
  description: t({
    zh: "10个电商平台（Shopify 品牌独立站、Walmart、Costco、Best Buy、Sam's Club、Target、Naver Shopping、TikTok Shop、Home Depot、Loewe）关键词商品搜索。返回匹配商品列表（含 productId、productUrl、标题、价格等），可直接传入 collect_ecommerce_data 查商品详情和评论（Loewe 仅支持商品详情）。计费：每次成功调用固定 1 积点；本地参数错误、超时与服务故障免费。",
    en: "Keyword product search across 10 ecommerce platforms (Shopify storefronts, Walmart, Costco, Best Buy, Sam's Club, Target, Naver Shopping, TikTok Shop, Home Depot, and Loewe). Returns matching products (productId, productUrl, title, price, etc.) ready to pass into collect_ecommerce_data for product details and reviews (Loewe supports product-detail only). Billing: fixed 1 point per successful call; local validation errors, timeouts, and service failures are free.",
  }),
  inputSchema,
  async execute(input, ctx) {
    const { platform, keyword, country, domain, page, limit } = input;
    ctx.logger.info(`search_ecommerce: platform=${platform}`);

    const payload: Record<string, unknown> = { keyword };
    if (platform === "shopify") {
      payload.domain = normalizePublicDomain(domain!)!;
    } else {
      const upper = country?.toUpperCase();
      payload.country = upper === "UK" ? "GB" : (upper ?? (platform === "naver" ? "KR" : "US"));
      if (page !== undefined) payload.page = page;
    }
    if (limit !== undefined) payload.limit = limit;

    return ctx.client.post(`/api/v1/ecommerce/${platform}/search`, payload, 45000);
  },
};
