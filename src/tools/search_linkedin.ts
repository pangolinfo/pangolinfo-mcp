import { z } from "zod";
import type { Tool } from "./_types.js";
import { t } from "../i18n.js";

export const LINKEDIN_SEARCH_ENTITIES = [
  "jobs",
  "people",
  "company-employees",
  "discover-posts",
] as const;

type LinkedinSearchEntity = (typeof LINKEDIN_SEARCH_ENTITIES)[number];

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

const ALLOWED_FIELDS: Record<LinkedinSearchEntity, ReadonlySet<string>> = {
  jobs: new Set(["keywords", "companyId", "location", "start", "refresh"]),
  people: new Set(["name", "company", "role", "location", "country", "num", "refresh"]),
  "company-employees": new Set(["company", "roles", "maxShards", "refresh"]),
  "discover-posts": new Set(["slug", "name", "type", "num", "refresh"]),
};

const inputSchema = z
  .object({
    entity: z.enum(LINKEDIN_SEARCH_ENTITIES).describe(
      t({
        zh: "检索/发现类型：jobs（职位搜索）、people（人物搜索）、company-employees（公司员工清单）、discover-posts（发现帖子/文章）。",
        en: "Search/discovery type: jobs, people, company-employees, or discover-posts.",
      }),
    ),
    keywords: z.string().trim().min(1).max(200).optional().describe(
      t({
        zh: "仅 jobs 支持：职位关键词（1–200字符），与 companyId 至少填一项。",
        en: "jobs only: job search keywords (1–200 chars); supply this or companyId.",
      }),
    ),
    companyId: z.string().trim().regex(/^[0-9]{1,15}$/).optional().describe(
      t({
        zh: "仅 jobs 支持：数字公司 ID（1–15位），与 keywords 至少填一项。",
        en: "jobs only: numeric LinkedIn company ID (1–15 digits); supply this or keywords.",
      }),
    ),
    location: z.string().trim().min(1).max(200).optional().describe(
      t({
        zh: "jobs（1–200字符）与 people（1–120字符）支持：地区筛选。",
        en: "jobs (1–200 chars) and people (1–120 chars) only: location filter.",
      }),
    ),
    start: z.number().int().min(0).max(990).optional().describe(
      t({
        zh: "仅 jobs 支持：分页偏移量（0–990）。",
        en: "jobs only: pagination start offset (0–990).",
      }),
    ),
    name: z.string().trim().min(1).max(120).optional().describe(
      t({
        zh: "people（与 company/role 至少填一项）与 discover-posts（type='articles' 必填，或省略 type 时与 slug 二选一）支持：姓名或作者名（1–120字符）。",
        en: "people (supply name, company, or role) and discover-posts (required when type='articles', or alternative to slug when type is omitted): person/author name (1–120 chars).",
      }),
    ),
    company: z.string().trim().min(1).max(120).optional().describe(
      t({
        zh: "company-employees 必填，people 可选（与 name/role 至少填一项）：公司名称（1–120字符）。",
        en: "Required for company-employees; optional for people (supply name, company, or role): company name (1–120 chars).",
      }),
    ),
    role: z.string().trim().min(1).max(120).optional().describe(
      t({
        zh: "仅 people 支持：职位头衔筛选（1–120字符），与 name/company 至少填一项。",
        en: "people only: role/title filter (1–120 chars); supply name, company, or role.",
      }),
    ),
    country: z.string().trim().regex(/^[A-Za-z]{2,3}$/).optional().describe(
      t({
        zh: "仅 people 支持：2–3位国家码（如 US、GB）。",
        en: "people only: 2–3 letter country code (e.g. US, GB).",
      }),
    ),
    num: z.number().int().min(1).max(20).optional().describe(
      t({
        zh: "people 与 discover-posts 支持：最大返回条数（1–20）。",
        en: "people and discover-posts only: maximum number of results (1–20).",
      }),
    ),
    roles: z.string().trim().min(1).max(400).optional().describe(
      t({
        zh: "仅 company-employees 支持：目标岗位/角色过滤表达式（1–400字符）。",
        en: "company-employees only: target roles filter expression (1–400 chars).",
      }),
    ),
    maxShards: z.number().int().min(1).max(10).optional().describe(
      t({
        zh: "仅 company-employees 支持：最大分片数（1–10）。",
        en: "company-employees only: maximum number of shards (1–10).",
      }),
    ),
    slug: z.string().trim().min(1).max(120).optional().describe(
      t({
        zh: "仅 discover-posts 支持：LinkedIn 公开 slug（1–120字符）；type='posts' 必填，省略 type 时与 name 二选一。",
        en: "discover-posts only: public LinkedIn slug (1–120 chars); required when type='posts', or alternative to name when type is omitted.",
      }),
    ),
    type: z.enum(["posts", "articles"]).optional().describe(
      t({
        zh: "仅 discover-posts 支持：发现内容类型 posts 或 articles。",
        en: "discover-posts only: content type, either posts or articles.",
      }),
    ),
    refresh: z.boolean().optional().describe(
      t({
        zh: "请求刷新缓存数据（4种类型均支持）。",
        en: "Request a refresh of cached data (supported on all 4 entities).",
      }),
    ),
  })
  .strict()
  .superRefine((input, ctx) => {
    const allowed = ALLOWED_FIELDS[input.entity];
    for (const [key, value] of Object.entries(input)) {
      if (key === "entity" || value === undefined) continue;
      if (!allowed.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${key} is not supported for entity=${input.entity}`,
          path: [key],
        });
      }
      if (typeof value === "string" && CONTROL_CHAR_RE.test(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${key} must not contain control characters`,
          path: [key],
        });
      }
    }

    switch (input.entity) {
      case "jobs":
        if (!input.keywords && !input.companyId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "keywords or companyId is required for entity=jobs",
            path: ["keywords"],
          });
        }
        break;
      case "people":
        if (!input.name && !input.company && !input.role) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "at least one of name, company, or role is required for entity=people",
            path: ["name"],
          });
        }
        if (input.location !== undefined && input.location.length > 120) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "location must be at most 120 characters for entity=people",
            path: ["location"],
          });
        }
        break;
      case "company-employees":
        if (!input.company) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "company is required for entity=company-employees",
            path: ["company"],
          });
        }
        break;
      case "discover-posts":
        if (input.type === "articles") {
          if (!input.name) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "name is required for discover-posts when type=articles",
              path: ["name"],
            });
          }
        } else if (input.type === "posts") {
          if (!input.slug) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "slug is required for discover-posts when type=posts",
              path: ["slug"],
            });
          }
        } else if (!input.slug && !input.name) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "slug or name is required for entity=discover-posts",
            path: ["slug"],
          });
        }
        break;
    }
  });

export const searchLinkedin: Tool<typeof inputSchema> = {
  name: "search_linkedin",
  description: t({
    zh: "LinkedIn 列表检索与发现：职位搜索（jobs）、人物搜索（people）、公司员工清单（company-employees）和帖子/文章发现（discover-posts）。返回候选实体列表与链接，可进一步交给 collect_linkedin_data 采集完整详情。计费：max(1, count) × 0.8 积点/次，合法空结果按最低 0.8 积点计费；本地参数错误、超时和服务故障免费。",
    en: "LinkedIn list search and discovery: jobs, people, company-employees, and discover-posts. Returns candidate records and URLs ready to pass into collect_linkedin_data for full entity details. Billing: max(1, count) * 0.8 points per call (empty results bill the 0.8-point minimum); local validation errors, timeouts, and service failures are free.",
  }),
  inputSchema,
  async execute(input, ctx) {
    const { entity, ...body } = input;
    const payload =
      body.country !== undefined ? { ...body, country: body.country.toUpperCase() } : body;
    ctx.logger.info(`search_linkedin: entity=${entity}`);
    return ctx.client.post(`/api/v1/linkedin/${entity}`, payload, 90000);
  },
};
