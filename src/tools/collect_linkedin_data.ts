import { z } from "zod";
import type { Tool } from "./_types.js";
import { t } from "../i18n.js";

export const LINKEDIN_DETAIL_ENTITIES = ["company", "profile", "post", "job"] as const;

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

/** Validate an HTTPS LinkedIn entity URL (https://...linkedin.com/...). */
export function isValidLinkedinUrl(raw: string): boolean {
  if (!raw || /[\s\x00-\x1f\x7f]/.test(raw) || !/^https:\/\//i.test(raw)) return false;
  const authority = raw.slice("https://".length).split(/[/?#]/, 1)[0] ?? "";
  if (!authority || authority.includes("@") || authority.includes(":")) return false;
  let uri: URL;
  try {
    uri = new URL(raw);
  } catch {
    return false;
  }
  const host = uri.hostname.toLowerCase();
  if (
    uri.protocol !== "https:" ||
    uri.username !== "" ||
    uri.password !== "" ||
    uri.port !== "" ||
    (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) ||
    !uri.pathname ||
    uri.pathname === "/"
  ) {
    return false;
  }
  return true;
}

const inputSchema = z
  .object({
    entity: z.enum(LINKEDIN_DETAIL_ENTITIES).describe(
      t({
        zh: "目标实体类型：company（公司主页）、profile（个人档案）、post（帖子详情）、job（职位详情）。",
        en: "Target entity type: company, profile, post, or job.",
      }),
    ),
    url: z.string().trim().min(1).max(2048).optional().describe(
      t({
        zh: "完整 LinkedIn HTTPS 链接（https://...linkedin.com/...）。post 必填；company/profile 可与 slug 二选一；job 可与 jobId 二选一。",
        en: "Full HTTPS LinkedIn URL (https://...linkedin.com/...). Required for post; alternative to slug for company/profile, or to jobId for job.",
      }),
    ),
    slug: z.string().trim().min(1).max(200).optional().describe(
      t({
        zh: "仅 company 与 profile 支持：LinkedIn 公开 slug（如 openai、satyanadella），与 url 至少填一项。",
        en: "Supported for company and profile only: public LinkedIn slug (e.g. openai, satyanadella); supply this or url.",
      }),
    ),
    jobId: z.string().trim().regex(/^[0-9]{6,15}$/).optional().describe(
      t({
        zh: "仅 job 支持：6–15位纯数字职位 ID，与 url 至少填一项。",
        en: "Supported for job only: 6–15 digit numeric job ID; supply this or url.",
      }),
    ),
    preferFullView: z.boolean().optional().describe(
      t({
        zh: "仅 job 支持：是否优先获取完整职位详情视图。",
        en: "Supported for job only: whether to prefer the full job detail view.",
      }),
    ),
    refresh: z.boolean().optional().describe(
      t({
        zh: "请求刷新缓存数据（4种实体均支持）。",
        en: "Request a refresh of cached data (supported on all 4 entities).",
      }),
    ),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.url !== undefined && !isValidLinkedinUrl(input.url)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "url must be a valid HTTPS linkedin.com URL",
        path: ["url"],
      });
    }
    if (input.slug !== undefined && CONTROL_CHAR_RE.test(input.slug)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "slug must not contain control characters",
        path: ["slug"],
      });
    }

    switch (input.entity) {
      case "company":
      case "profile":
        if (!input.url && !input.slug) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `url or slug is required for entity=${input.entity}`,
            path: ["url"],
          });
        }
        if (input.jobId !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "jobId is only supported for entity=job",
            path: ["jobId"],
          });
        }
        if (input.preferFullView !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "preferFullView is only supported for entity=job",
            path: ["preferFullView"],
          });
        }
        break;
      case "post":
        if (!input.url) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "url is required for entity=post",
            path: ["url"],
          });
        }
        if (input.slug !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "slug is not supported for entity=post",
            path: ["slug"],
          });
        }
        if (input.jobId !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "jobId is only supported for entity=job",
            path: ["jobId"],
          });
        }
        if (input.preferFullView !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "preferFullView is only supported for entity=job",
            path: ["preferFullView"],
          });
        }
        break;
      case "job":
        if (!input.url && !input.jobId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "url or jobId is required for entity=job",
            path: ["jobId"],
          });
        }
        if (input.slug !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "slug is not supported for entity=job",
            path: ["slug"],
          });
        }
        break;
    }
  });

export const collectLinkedinData: Tool<typeof inputSchema> = {
  name: "collect_linkedin_data",
  description: t({
    zh: "采集 LinkedIn 公开实体详情：公司主页（company）、个人档案（profile）、帖子（post）和职位（job）。company/profile 支持传 url 或 slug；post 需传 url；job 支持传 url 或 jobId（可选 preferFullView）。计费：每次 0.8 积点；上游明确确认目标不存在（404）仍扣 0.8 积点；本地参数错误、超时和服务故障免费。",
    en: "Collect public LinkedIn entity details: company, profile, post, and job. Pass url or slug for company/profile, url for post, and url or jobId (with optional preferFullView) for job. Billing: 0.8 points per call; confirmed missing/404 resources still cost 0.8 points; local validation errors, timeouts, and service failures are free.",
  }),
  inputSchema,
  async execute(input, ctx) {
    const { entity, ...body } = input;
    ctx.logger.info(`collect_linkedin_data: entity=${entity}`);
    return ctx.client.post(`/api/v1/linkedin/${entity}`, body, 90000);
  },
};
