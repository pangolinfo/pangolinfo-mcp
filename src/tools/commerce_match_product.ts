/**
 * Pangolinfo MCP - tool: commerce_match_product
 *
 * Wraps POST /api/v3/commerce/match — no-URL cross-platform product matching
 * with UPC/GTIN alignment, 3-layer denoising (price floor, accessory/refurbished filter,
 * brand verification), and 1P/3P seller attribution.
 */

import { z } from "zod";
import type { Tool } from "./_types.js";
import { t } from "../i18n.js";
import { ECOMMERCE_PLATFORMS } from "./collect_ecommerce_data.js";
import { normalizePublicDomain } from "./search_ecommerce.js";

const MATCH_TARGET_PLATFORMS = [...ECOMMERCE_PLATFORMS, "loewe"] as const;

const inputSchema = z
  .object({
    source: z
      .object({
        brand: z.string().trim().max(120).optional().describe(t({ zh: "品牌名，如 Sony / DeWalt。", en: "Brand name, e.g. Sony / DeWalt." })),
        model: z.string().trim().max(120).optional().describe(t({ zh: "型号/货号，如 WH-1000XM5。", en: "Model/MPN, e.g. WH-1000XM5." })),
        upc: z.string().trim().max(32).optional().describe(t({ zh: "UPC / EAN / GTIN 条码（精确对齐置信度最高）。", en: "UPC / EAN / GTIN barcode (highest confidence exact alignment)." })),
        title: z.string().trim().max(300).optional().describe(t({ zh: "商品标题，至少提供 upc、brand+model 或 title 之一。", en: "Product title; provide at least one of upc, brand+model, or title." })),
        price: z.number().positive().optional().describe(t({ zh: "参考原价（USD），用于三层去噪中按 min_price_ratio 过滤低价配件。", en: "Reference price (USD) used by the 3-layer denoiser with min_price_ratio to filter cheap accessories." })),
      })
      .strict()
      .describe(t({ zh: "源商品线索对象（无需目标平台 URL）。", en: "Source product fingerprint (no target URL required)." })),
    target_platforms: z
      .array(z.enum(MATCH_TARGET_PLATFORMS))
      .min(1)
      .max(6)
      .describe(
        t({
          zh: "要并发寻源比价的目标非 Amazon 零售平台列表（1–6 个）：walmart、target、bestbuy、costco、samsclub、homedepot、lowes、shopify、naver、tiktok、etsy、loewe。",
          en: "Target non-Amazon retail platforms to match concurrently (1–6): walmart, target, bestbuy, costco, samsclub, homedepot, lowes, shopify, naver, tiktok, etsy, loewe.",
        }),
      ),
    country: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/)
      .default("US")
      .describe(t({ zh: "站点国家码（默认 US）。", en: "2-letter storefront country code (default US)." })),
    domain: z
      .string()
      .trim()
      .max(2048)
      .optional()
      .describe(t({ zh: "仅当 target_platforms 包含 shopify 时必填：目标独立站域名（如 allbirds.com）。", en: "Required only when target_platforms includes shopify: target storefront domain (e.g. allbirds.com)." })),
    min_price_ratio: z
      .number()
      .min(0)
      .max(1)
      .default(0.35)
      .describe(t({ zh: "低价配件去噪阈值（0–1，默认 0.35，过滤低于参考价 35% 的配件/保护壳）。", en: "Accessory price-floor ratio (0–1, default 0.35, filters accessories priced below 35% of source price)." })),
    exclude_refurbished: z
      .boolean()
      .default(true)
      .describe(t({ zh: "是否过滤翻新/二手/开箱商品（默认 true）。", en: "Filter out refurbished/renewed/open-box listings (default true)." })),
    max_candidates_per_platform: z
      .number()
      .int()
      .min(1)
      .max(5)
      .default(1)
      .describe(t({ zh: "每个目标平台最多返回的最佳匹配候选数（1–5，默认 1）。", en: "Maximum top candidates returned per target platform (1–5, default 1)." })),
    idempotency_key: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .optional()
      .describe(t({ zh: "可选幂等键（10 分钟内相同键重试返回 0 积点缓存结果，避免网络重试重复扣费）。", en: "Optional Idempotency-Key (retries within 10 min replay cached result at 0.0 Cr)." })),
  })
  .strict()
  .superRefine((input, ctx) => {
    const s = input.source;
    if (!s.upc && !s.title && !(s.brand && s.model)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "source must include at least one of: upc, title, or brand+model",
        path: ["source"],
      });
    }
    if (input.target_platforms.includes("shopify")) {
      if (!input.domain) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "domain is required when target_platforms includes shopify",
          path: ["domain"],
        });
      } else if (!normalizePublicDomain(input.domain)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "domain must be a valid public HTTPS hostname",
          path: ["domain"],
        });
      }
    }
  });

export const commerceMatchProduct: Tool<typeof inputSchema> = {
  name: "commerce_match_product",
  description: t({
    zh: `[V3.2 无 URL 跨平台同款比价寻源] 输入源商品的品牌/型号/UPC/标题与参考价，自动在 Walmart、Target、Best Buy、Costco、Home Depot、Lowe's、Etsy、Shopify 等目标零售平台并发寻源同款，内置三层去噪（配件/翻新/品牌校验）、置信度打分与 1P/3P 卖家归因。
Use when: 已知某 Amazon/品牌商品，想查 Walmart / Target / Best Buy / Home Depot / Lowe's / Etsy 等渠道的同款在售价、做全网 MAP 破价监控或跨渠道选品比价。
Don't use: 目标是 Amazon（Amazon 请用 search_amazon / get_amazon_product）；已有目标平台明确商品 URL/ID 只需拉详情（用 collect_ecommerce_data）。
Returns: { pointCost, meta.cost_breakdown, data: { search_query, matches[{ platform, product_id, title, price, confidence, is_first_party, ... }], unmatched_platforms[], filtered_out_count } }。
Cost: 按目标平台实际搜索逐项计费（约 1.0 积点/平台）；携带 idempotency_key 10 分钟内重试 0 积点。`,
    en: `[V3.2 No-URL Cross-Platform Product Match] Given a source product's brand, model, UPC, title, and reference price, concurrently matches identical listings across Walmart, Target, Best Buy, Costco, Home Depot, Lowe's, Etsy, Shopify, etc. with 3-layer denoising (accessory/refurbished/brand filters), confidence scoring, and 1P/3P seller attribution.
Use when: cross-channel price comparison, MAP violation monitoring, or finding non-Amazon retail offers without knowing target URLs.
Don't use: for Amazon (use search_amazon / get_amazon_product), or when you already have the exact target product URL/ID (use collect_ecommerce_data).
Returns: { pointCost, meta.cost_breakdown, data: { search_query, matches[{ platform, product_id, title, price, confidence, is_first_party, ... }], unmatched_platforms[], filtered_out_count } }.
Cost: itemized per searched target platform (~1.0 credit/platform); retries with the same idempotency_key within 10 min cost 0.0 credits.`,
  }),
  inputSchema,
  async execute(input, ctx) {
    const targets = [...new Set(input.target_platforms)];
    ctx.logger.info(`commerce_match_product: targets=${targets.join(",")} country=${input.country}`);
    const options: Record<string, unknown> = {
      country: input.country.toUpperCase(),
      min_price_ratio: input.min_price_ratio,
      exclude_refurbished: input.exclude_refurbished,
      max_candidates_per_platform: input.max_candidates_per_platform,
    };
    if (input.domain) {
      options.domain = normalizePublicDomain(input.domain)!;
    }
    return ctx.client.post(
      "/api/v3/commerce/match",
      {
        source: input.source,
        target_platforms: targets,
        options,
      },
      {
        deadlineMs: 120_000,
        idempotencyKey: input.idempotency_key,
      },
    );
  },
};
