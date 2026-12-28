/**
 * Pangolinfo MCP - tool: account_quota_status
 *
 * V3.2 zero-credit live account & platform introspection:
 * - GET /api/v3/account/usage (credits_remaining, plan_qps, account_qps, effective_qps, current_key, key_stats)
 * - Optional GET /api/v3/commerce/platforms when include_platforms=true
 */

import { z } from "zod";
import type { Tool } from "./_types.js";
import { t } from "../i18n.js";

const inputSchema = z
  .object({
    include_platforms: z
      .boolean()
      .default(false)
      .describe(
        t({
          zh: "是否一并返回全站实时平台能力矩阵（GET /api/v3/commerce/platforms，含 12 大零售站及 Amazon 能力与单价）。默认 false 节省 token。",
          en: "Also fetch the live platform capability matrix (GET /api/v3/commerce/platforms, including 12 retail storefronts, Amazon native capabilities, and pricing). Defaults to false to save tokens.",
        }),
      ),
  })
  .strict();

export const accountQuotaStatus: Tool<typeof inputSchema> = {
  name: "account_quota_status",
  description: t({
    zh: `[V3.2 账户余额与并发自省] 0 积点实时查询当前 API Key 所属账户的剩余积点、冻结积点、套餐默认 QPS、账户生效 QPS、当前子密钥限速及累计用量；可选同时拉取实时平台能力与费率矩阵。
Use when: 执行大批量采集前确认余额是否够用、排查 429 限流确认当前 QPS 上限、检查当前使用的具名子密钥（pg_sub_*）配额与累计消耗，或用户问"我还剩多少积点 / 我的 QPS 是多少"。
Returns: { usage: { account_type, balance, frozen_balance, credits_remaining, total_quota, plan_qps, account_qps, effective_qps, current_key?, key_stats }, platforms? }。
Cost: 0.0 积点（永久免费，只读）。`,
    en: `[V3.2 Live Account & Quota Introspection] Zero-credit live lookup of remaining credits, frozen balance, plan QPS, account QPS, effective QPS, active named sub-key (pg_sub_*) cap & stats, plus optional live platform capability catalog.
Use when: pre-checking credit balance before batch runs, diagnosing 429 rate limits, inspecting active sub-key usage, or answering "how many credits / QPS do I have left?".
Returns: { usage: { account_type, balance, frozen_balance, credits_remaining, total_quota, plan_qps, account_qps, effective_qps, current_key?, key_stats }, platforms? }.
Cost: 0.0 credits (always free, read-only).`,
  }),
  inputSchema,
  async execute(input, ctx) {
    ctx.logger.info(`account_quota_status: include_platforms=${input.include_platforms}`);
    const usageResp = (await ctx.client.get("/api/v3/account/usage")) as Record<string, unknown> | null;
    if (!input.include_platforms) {
      return usageResp;
    }
    const platformsResp = (await ctx.client.get("/api/v3/commerce/platforms")) as Record<string, unknown> | null;
    return {
      code: 0,
      message: "ok",
      pointCost: 0.0,
      data: {
        usage: usageResp && typeof usageResp === "object" && "data" in usageResp ? usageResp.data : usageResp,
        platforms:
          platformsResp && typeof platformsResp === "object" && "data" in platformsResp
            ? platformsResp.data
            : platformsResp,
      },
    };
  },
};
