/**
 * Pangolinfo MCP - tool: pangolinfo_capabilities
 *
 * Self-introspection tool. Returns the current MCP server's tool
 * catalog + canonical workflow patterns + bilingual usage hints. The
 * idea: an AI client that has never seen this server should call
 * `pangolinfo_capabilities` once at session start, then make
 * informed decisions about *which* tools to chain.
 *
 * This tool is intentionally local (no backend call): per CONTRACT §9
 * MCP must not expose account/billing endpoints to the AI. So we
 * don't report point balance or quota — only what the server itself
 * knows about its own surface.
 */

import { z } from "zod";

import type { Tool } from "./_types.js";
import { t, getLocale } from "../i18n.js";
import { SERVER_VERSION } from "../version.js";

const inputSchema = z.object({
  detail: z
    .enum(["summary", "full"])
    .default("summary")
    .describe(
      t({
        zh: "'summary' 返回工具清单 + 典型链路（默认，省 token）；'full' 一并展开当前工具的完整 description（第一次接入或上下文不紧时用）。",
        en: "'summary' returns tool catalog + canonical workflows (default, token-light); 'full' also expands all current tool descriptions (use on first integration or when context budget allows).",
      }),
    ),
});

interface ToolMeta {
  name: string;
  cost: string;
  domain: string;
  oneLiner: { zh: string; en: string };
}

const TOOL_META: ToolMeta[] = [
  {
    name: "account_quota_status",
    cost: "0pt (free)",
    domain: "account",
    oneLiner: {
      zh: "0 积点实时查询账户剩余积点、套餐 QPS、子密钥限速及可选全站平台能力矩阵",
      en: "Zero-credit live lookup of remaining credits, plan/account QPS, sub-key stats, and optional platform catalog",
    },
  },
  {
    name: "calculate_amazon_profit",
    cost: "5pt/call",
    domain: "amazon",
    oneLiner: { zh: "Amazon美日站FBA/自配送费用、利润和利润率", en: "Amazon US/JP FBA/MFN fees, profit and margin" },
  },
  {
    name: "collect_ecommerce_data",
    cost: "0.8pt/product (2pt HD/Lowe's) or max(1, reviews)*0.8pt",
    domain: "ecommerce",
    oneLiner: { zh: "11个电商平台（含任意品牌Shopify、Home Depot、Lowe's与Etsy）的商品详情、评分汇总和买家评论", en: "Product details, aggregate ratings and buyer reviews across 11 ecommerce platforms including Shopify, Home Depot, Lowe's and Etsy" },
  },
  {
    name: "search_ecommerce",
    cost: "1pt/call",
    domain: "ecommerce",
    oneLiner: {
      zh: "11个电商平台（含Shopify品牌独立站、Home Depot、Lowe's与Etsy）关键词商品搜索",
      en: "Keyword product search across 11 ecommerce platforms including Shopify storefronts, Home Depot, Lowe's and Etsy",
    },
  },
  {
    name: "commerce_match_product",
    cost: "~1pt/target platform",
    domain: "ecommerce",
    oneLiner: {
      zh: "V3.2 无 URL 跨平台同款比价寻源（UPC/型号对齐、三层去噪与 1P/3P 识别）",
      en: "V3.2 no-URL cross-platform product match (UPC/model alignment, 3-layer denoising, 1P/3P attribution)",
    },
  },
  {
    name: "collect_linkedin_data",
    cost: "0.8pt/call",
    domain: "linkedin",
    oneLiner: {
      zh: "LinkedIn 公司主页、个人档案、帖子和职位详情采集",
      en: "Collect LinkedIn company, profile, post and job details",
    },
  },
  {
    name: "search_linkedin",
    cost: "max(1, count) * 0.8pt/call",
    domain: "linkedin",
    oneLiner: {
      zh: "LinkedIn 职位搜索、人物检索、公司员工清单和帖子/文章发现",
      en: "Search LinkedIn jobs, people, company employees and discover posts/articles",
    },
  },
  {
    name: "search_amazon",
    cost: "1pt/~5s",
    domain: "amazon",
    oneLiner: {
      zh: "Amazon 关键词搜索结果首屏 ASIN 列表",
      en: "Amazon keyword SERP first-page ASIN list",
    },
  },
  {
    name: "get_amazon_product",
    cost: "1pt/~5s",
    domain: "amazon",
    oneLiner: {
      zh: "按 ASIN 抓单品完整 PDP",
      en: "Full PDP scrape by ASIN",
    },
  },
  {
    name: "get_amazon_delivery_time",
    cost: "2pt/~5s",
    domain: "amazon",
    oneLiner: {
      zh: "完整 Listing 详情 + 地址相关配送时效",
      en: "Full listing detail plus address-dependent delivery estimates",
    },
  },
  {
    name: "get_amazon_reviews",
    cost: "5pt/page · ~10s",
    domain: "amazon",
    oneLiner: {
      zh: "按 ASIN 翻页拉真实买家评论",
      en: "Page-fetch real buyer reviews for an ASIN",
    },
  },
  {
    name: "list_bestsellers",
    cost: "1pt/~5s",
    domain: "amazon",
    oneLiner: {
      zh: "类目 Best Sellers Top-50 + 24h 排名变化",
      en: "Category Best Sellers Top-50 with 24h rank deltas",
    },
  },
  {
    name: "list_new_releases",
    cost: "1pt/~5s",
    domain: "amazon",
    oneLiner: {
      zh: "类目近 30 天新品热销榜",
      en: "Category New Releases ranking (last 30 days)",
    },
  },
  {
    name: "list_seller_products",
    cost: "1pt/~5s",
    domain: "amazon",
    oneLiner: {
      zh: "卖家店铺全部上架商品（分页）",
      en: "All listings under a merchant ID (paginated)",
    },
  },
  {
    name: "list_category_products",
    cost: "1pt/~5s",
    domain: "amazon",
    oneLiner: {
      zh: "按 Node ID 列类目下具体商品",
      en: "Concrete products under a category Browse Node ID",
    },
  },
  {
    name: "ai_search",
    cost: "2pt/~30s",
    domain: "google",
    oneLiner: {
      zh: "Google SERP + AI Overview 抓取",
      en: "Google SERP + AI Overview scrape",
    },
  },
  {
    name: "keyword_trends",
    cost: "1.5pt/~5s",
    domain: "google",
    oneLiner: {
      zh: "Google Trends 关键词热度对比",
      en: "Google Trends keyword popularity comparison",
    },
  },
  {
    name: "search_local_maps",
    cost: "1.5pt/~5s",
    domain: "google",
    oneLiner: {
      zh: "Google Maps 本地商家 POI、评分与地址搜索",
      en: "Google Maps local business POI, ratings and address search",
    },
  },
  {
    name: "wipo_search",
    cost: "2pt/call (+12pt if litigation matched)",
    domain: "compliance",
    oneLiner: {
      zh: "WIPO 全球外观设计专利检索（支持联动美国 PACER TRO 诉讼风控）",
      en: "WIPO global design patent search with optional US PACER TRO litigation chaining",
    },
  },
  {
    name: "pacer_search",
    cost: "12pt/call",
    domain: "compliance",
    oneLiner: {
      zh: "US PACER 美国联邦法院专利与 TRO 诉讼案件及时间线直查",
      en: "Standalone US PACER federal patent and TRO litigation case & docket search",
    },
  },
  {
    name: "scrape_url",
    cost: "1pt/~5s",
    domain: "amazon",
    oneLiner: {
      zh: "高级逃生口:传完整 Amazon URL + parserName 抓非标准页(专用工具覆盖不到时才用)",
      en: "Power-user escape hatch: scrape a raw Amazon URL + parserName for non-standard pages (use only when no purpose-built tool fits)",
    },
  },
  {
    name: "search_amazon_alexa",
    cost: "6pt/~30s",
    domain: "amazon",
    oneLiner: {
      zh: "自然语言问 Amazon Rufus AI 购物助手,拿分组商品推荐(只有场景没关键词时用)",
      en: "Ask Amazon Rufus AI assistant in natural language for grouped product picks (scene-based, no keyword)",
    },
  },
  {
    name: "get_amazon_alexa_questions",
    cost: "0/5pt discovery outcome + 20pt/answered region (max 45pt)",
    domain: "amazon",
    oneLiner: {
      zh: "Alexa Listing API：按 ASIN 提取 PDP 两区 Alexa 预设问题，可选并发获取绑定当前商品的答案",
      en: "Alexa Listing API: extract both PDP Alexa question regions by ASIN, optionally answer each in product context",
    },
  },
];


const WORKFLOWS = [
  {
    title: { zh: "🔍 从关键词到选品", en: "🔍 Keyword → product scouting" },
    steps: [
      "search_amazon",
      "list_category_products",
      "get_amazon_product",
      "get_amazon_reviews",
      "calculate_amazon_profit",
    ],
    note: {
      zh: "search_amazon 找候选 → 用候选商品的 category_id 调 list_category_products 看类目密度 → 详情、评论、利润逐步收敛。",
      en: "search_amazon for candidates → feed a candidate's category_id into list_category_products for category density → narrow down with details, reviews and profit.",
    },
  },
  {
    title: { zh: "🥊 单 ASIN 竞品深拆", en: "🥊 Single-ASIN competitor deep-dive" },
    steps: [
      "search_amazon",
      "get_amazon_product",
      "get_amazon_reviews (filterByStar='critical')",
      "list_seller_products",
    ],
    note: {
      zh: "search_amazon 拿候选 → get_amazon_product 拆详情 → get_amazon_reviews 挖痛点 → list_seller_products 看卖家铺货。",
      en: "search_amazon → get_amazon_product → get_amazon_reviews (mine pain points) → list_seller_products (storefront breadth).",
    },
  },
  {
    title: { zh: "📈 类目趋势监测", en: "📈 Category trend monitoring" },
    steps: ["list_bestsellers", "list_new_releases", "keyword_trends"],
    note: {
      zh: "Best Sellers 看长青、New Releases 看新进、Google Trends 看外部需求方向。",
      en: "Best Sellers for evergreen winners, New Releases for new entrants, Google Trends for external demand direction.",
    },
  },
  {
    title: { zh: "🌐 外部需求验证", en: "🌐 External demand validation" },
    steps: ["keyword_trends", "ai_search (mode='overview')"],
    note: {
      zh: "对一个 keyword 概念，先 trends 看热度走势，再 ai_search 看 AI Overview 引用了哪些信息源（识别内容竞争）。",
      en: "For a keyword concept, run trends for popularity trajectory, then ai_search to see which sources the AI Overview cites (content competition signal).",
    },
  },
  {
    title: { zh: "🏪 卖家/品牌画像", en: "🏪 Seller / brand profiling" },
    steps: [
      "get_amazon_product (get seller.id from a known ASIN)",
      "list_seller_products (with that sellerId)",
    ],
    note: {
      zh: "先从一个已知 ASIN 拿到 seller.id，再扫该 seller 全部铺货。",
      en: "Pull seller.id from one known ASIN, then enumerate the seller's full catalog.",
    },
  },
  {
    title: { zh: "🛒 跨平台电商搜品、同款比价与评论分析", en: "🛒 Multi-platform ecommerce search, cross-retail match & reviews" },
    steps: [
      "commerce_match_product",
      "search_ecommerce",
      "collect_ecommerce_data (operation='product-detail')",
      "collect_ecommerce_data (operation='reviews')",
    ],
    note: {
      zh: "已知品牌/UPC/型号时直接用 commerce_match_product 并发寻源比价；或用 search_ecommerce 按关键词定位目标商品，再用 collect_ecommerce_data 拉详情评分与买家评论。",
      en: "Match identical products by brand/UPC/model with commerce_match_product, or discover listings via search_ecommerce before fetching details and reviews via collect_ecommerce_data.",
    },
  },
  {
    title: { zh: "⚖️ 外观专利与美国 TRO 诉讼风控", en: "⚖️ Design patent & US TRO litigation screening" },
    steps: [
      "account_quota_status",
      "wipo_search (enableLitigation=true)",
      "pacer_search",
    ],
    note: {
      zh: "先用 0 积点 account_quota_status 确认余额与 QPS → wipo_search 查全球外观专利（可选联动美国诉讼）→ 已知专利号/公司名/案号时用 pacer_search 直查联邦诉讼时间线。",
      en: "Check balance & QPS for free via account_quota_status → screen design patents with wipo_search (optionally chaining US litigation) → drill into federal dockets with pacer_search.",
    },
  },
  {
    title: { zh: "💼 LinkedIn 发现与详情深挖", en: "💼 LinkedIn discovery → detail enrichment" },
    steps: [
      "search_linkedin (entity='people' / 'company-employees' / 'jobs' / 'discover-posts')",
      "collect_linkedin_data (entity='profile' / 'company' / 'job' / 'post')",
    ],
    note: {
      zh: "先用 search_linkedin 检索人物、公司员工、职位或帖子链接（按 max(1, count)*0.8 积点计费），再按目标调 collect_linkedin_data 获取完整详情（0.8积点/次）。",
      en: "Discover people, company employees, jobs or posts with search_linkedin (max(1, count) * 0.8 pts/call), then enrich individual records with collect_linkedin_data (0.8 pts/call).",
    },
  },
];

const TIPS = [
  {
    zh: "利润计算每次5积点；Amazon评论每页5积点，先取一页再扩大范围。电商搜索每次1积点，电商Product每商品0.8积点、Reviews按 max(1, 唯一评论数)*0.8 积点计费（空评论至少0.8积点）；LinkedIn详情0.8积点/次，LinkedIn检索按 max(1, count)*0.8 积点计费。",
    en: "Profit calculations cost 5 points; Amazon reviews cost 5 points/page. Start with one review page before scaling. Ecommerce search costs 1 point/call, Product costs 0.8 points/product, and Reviews cost max(1, unique_reviews) * 0.8 points (min 0.8 points even on empty results); LinkedIn detail costs 0.8 points/call and LinkedIn search costs max(1, count) * 0.8 points/call.",
  },
  {
    zh: "Amazon 采集工具统一返回结构化 JSON，按对应接口的 JSON 费率计费。",
    en: "Amazon scraping tools always return structured JSON and are billed at the corresponding JSON rate.",
  },
  {
    zh: "类目路径：用户给 Browse Node ID → 直接喂 list_category_products；只有关键词 → 先 search_amazon，再取结果商品 get_amazon_product 返回的 category_id。",
    en: "Category routing: user gives a Browse Node ID → feed list_category_products directly; keyword only → search_amazon first, then take category_id from get_amazon_product on a result.",
  },
];

export const pangolinfoCapabilities: Tool<typeof inputSchema> = {
  name: "pangolinfo_capabilities",
  description: t({
    zh: `[Pangolinfo MCP 自省] 一次性获取本服务的全部能力清单、典型协同链路、使用提示——无后端调用，免费。
Use when: AI 客户端第一次连上 pangolinfo-mcp，需要快速了解"有哪些工具""怎么搭配用""哪些场景该用哪条链路"；用户问"你能做什么""有哪些能力"；做 SOP 规划前的能力盘点。
Don't use: 想知道某个具体工具的完整 description（用 tools/list，本工具的 'summary' 模式只给一句话定位）；想查实时账号余额、剩余积点或 QPS 上限（请调 0 积点的 account_quota_status）。
Returns: { version, locale, liveTools[{name, domain, oneLiner, cost}], workflows[{title, steps[], note}], tips[] }。
Pair with: ↓ AI 看完决定调哪个具体 tool；不消耗下游。
Cost: 0 积点（本地数据，不走后端）。`,
    en: `[Pangolinfo MCP self-introspection] One call to get the full capability catalog, canonical workflows, and usage tips — no backend call, free.
Use when: an AI client first connects to pangolinfo-mcp and needs to quickly grasp "what tools exist" / "how do they chain" / "which workflow for which scene"; user asks "what can you do" / "what capabilities are there"; capability audit before SOP planning.
Don't use: for the full description of one specific tool (use tools/list — the 'summary' mode here gives one-liners only); for live account balance, remaining credits, or QPS limits (call zero-credit account_quota_status instead).
Returns: { version, locale, liveTools[{name, domain, oneLiner, cost}], workflows[{title, steps[], note}], tips[] }.
Pair with: ↓ AI decides which concrete tool to call next; does not consume downstream tools.
Cost: 0 points (local data, no backend round-trip).`,
  }),
  inputSchema,
  async execute(input, _ctx) {
    const locale = getLocale();
    const isZh = locale === "zh";

    const { tools } = await import("./index.js");
    const registeredNames = new Set(tools.map(tool => tool.name));
    const liveTools = TOOL_META.filter(m => registeredNames.has(m.name)).map((m) => ({
      name: m.name,
      domain: m.domain,
      cost: m.cost,
      oneLiner: isZh ? m.oneLiner.zh : m.oneLiner.en,
    }));

    const workflows = WORKFLOWS.map((w) => ({
      title: isZh ? w.title.zh : w.title.en,
      steps: w.steps,
      note: isZh ? w.note.zh : w.note.en,
    }));

    const tips = TIPS.map((tip) => (isZh ? tip.zh : tip.en));

    const summary = {
      server: "pangolinfo-mcp",
      version: SERVER_VERSION,
      locale,
      // Two distinct counts to avoid client confusion:
      //   - wireTotalCount: total tools visible via tools/list (includes
      //     this self-introspection tool itself).
      //   - businessToolCount: tools that actually call the backend
      //     (excludes pangolinfo_capabilities). Equals liveTools.length.
      wireTotalCount: tools.length,
      businessToolCount: liveTools.length,
      liveTools,
      workflows,
      tips,
    };

    if (input.detail === "summary") {
      return summary;
    }

    // 'full' mode: include the language-specific description from every
    // tool. We resolve them lazily here (rather than importing all
    // tools at top-level) to keep this file decoupled from the registry
    // — index.ts already wires the canonical list.
    const fullDescriptions = tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
    }));

    return { ...summary, fullDescriptions };
  },
};
