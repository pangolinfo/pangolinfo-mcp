/**
 * Pangolinfo MCP - tool: pacer_search
 *
 * Wraps POST /api/v3/compliance/pacer — standalone US Federal Court PACER
 * patent and TRO litigation lookup.
 */

import { z } from "zod";
import type { Tool } from "./_types.js";
import { t } from "../i18n.js";

const inputSchema = z
  .object({
    patent_number: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .describe(
        t({
          zh: "美国专利号（精确匹配，如 'US10123456B2' 或 'D1000001'）。与 party_name / case_number 至少填一项。",
          en: "US patent number (exact match, e.g. 'US10123456B2' or 'D1000001'). Supply at least one of patent_number, party_name, or case_number.",
        }),
      ),
    party_name: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe(
        t({
          zh: "起诉/被告公司或权利人名称（前缀匹配，如 'Apple Inc'）。与 patent_number / case_number 至少填一项。",
          en: "Plaintiff/defendant party or company name (prefix match, e.g. 'Apple Inc'). Supply at least one of patent_number, party_name, or case_number.",
        }),
      ),
    case_number: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .describe(
        t({
          zh: "美国联邦法院案件号 docketNumber（精确匹配，如 '1:24-cv-01234'）。与 patent_number / party_name 至少填一项。",
          en: "US federal court docket/case number (exact match, e.g. '1:24-cv-01234'). Supply at least one of patent_number, party_name, or case_number.",
        }),
      ),
    from: z
      .number()
      .int()
      .min(0)
      .default(0)
      .describe(t({ zh: "分页偏移（从 0 开始）。", en: "Pagination offset (0-based)." })),
    size: z
      .number()
      .int()
      .min(1)
      .max(50)
      .default(10)
      .describe(t({ zh: "每页返回案件数（1–50，默认 10）。", en: "Cases per page (1–50, default 10)." })),
    entry_size: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(50)
      .describe(t({ zh: "每个案件内联返回的 docket entries 上限（1–100，默认 50）。", en: "Max inline docket entries per case (1–100, default 50)." })),
    idempotency_key: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .optional()
      .describe(t({ zh: "可选幂等键（10 分钟内重试 0 积点）。", en: "Optional Idempotency-Key (0.0 Cr on retry within 10 min)." })),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (!input.patent_number && !input.party_name && !input.case_number) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one of patent_number, party_name, or case_number is required",
        path: ["patent_number"],
      });
    }
  });

export const pacerSearch: Tool<typeof inputSchema> = {
  name: "pacer_search",
  description: t({
    zh: `[US PACER 联邦法院专利与 TRO 诉讼检索] 按专利号、公司/当事人名或联邦案件号直查美国 PACER 法院案件与时间线（docket entries），用于跨境卖家 TRO 临时限制令与专利侵权诉讼排查。
Use when: 已知具体美国专利号、品牌方/律所公司名或案件号，需独立排查美国联邦诉讼记录与案情时间线。
Don't use: 想先查全球外观设计专利再顺带查诉讼（优先用 wipo_search，2 积点起，可开 enableLitigation=true 命中专利才追加 +12 积点）。
Returns: { pointCost: 12.0, data: { total, hits[{ caseId, docketNumber, caseName, court, status, dateFiled, parties[], patentNumbers[], entries[] }] } }。
Cost: 12.0 积点/次（高单价工具，请先确认查询条件精准再调用；支持 idempotency_key 防重试重复扣费）。`,
    en: `[US PACER Federal Patent & TRO Litigation Search] Directly search US federal court PACER cases and docket timelines by patent number, party/company name, or case docket number for TRO and patent infringement risk screening.
Use when: you already have a specific US patent number, brand/party name, or docket number and need federal litigation history.
Don't use: if you need to discover design patents first (use wipo_search at 2.0 Cr, optionally with enableLitigation=true so +12.0 Cr is only billed when patents match).
Returns: { pointCost: 12.0, data: { total, hits[{ caseId, docketNumber, caseName, court, status, dateFiled, parties[], patentNumbers[], entries[] }] } }.
Cost: 12.0 credits/call (high-cost tool — confirm precise query filters first; supports idempotency_key).`,
  }),
  inputSchema,
  async execute(input, ctx) {
    ctx.logger.info(
      `pacer_search: patent=${input.patent_number ?? ""} party=${input.party_name ?? ""} case=${input.case_number ?? ""}`,
    );
    const body: Record<string, unknown> = {
      from: input.from,
      size: input.size,
      entry_size: input.entry_size,
    };
    if (input.patent_number) body.patent_number = input.patent_number;
    if (input.party_name) body.party_name = input.party_name;
    if (input.case_number) body.case_number = input.case_number;
    return ctx.client.post("/api/v3/compliance/pacer", body, {
      deadlineMs: 90_000,
      idempotencyKey: input.idempotency_key,
    });
  },
};
