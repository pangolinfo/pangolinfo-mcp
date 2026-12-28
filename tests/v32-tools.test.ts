import { test } from "node:test";
import assert from "node:assert/strict";
import { PangolinfoClient } from "../src/client.js";
import { PangolinfoError } from "../src/errors.js";
import { accountQuotaStatus } from "../src/tools/account_quota_status.js";
import { commerceMatchProduct } from "../src/tools/commerce_match_product.js";
import { pacerSearch } from "../src/tools/pacer_search.js";
import { wipoSearch } from "../src/tools/wipo_search.js";
import { searchLocalMaps } from "../src/tools/search_local_maps.js";

const logger = { info() {}, error() {} };

test("account_quota_status queries V3.2 usage and optionally platforms at 0 credits", async () => {
  const calls: { method: string; url: string; auth?: string }[] = [];
  const client = new PangolinfoClient({
    apiKey: "pg_sub_testkey1234567890",
    baseUrl: "https://scrape.invalid",
    fetchImpl: async (url, init) => {
      calls.push({
        method: init?.method ?? "GET",
        url: String(url),
        auth: (init?.headers as Record<string, string>)?.Authorization,
      });
      if (String(url).endsWith("/api/v3/account/usage")) {
        return new Response(JSON.stringify({ code: 0, pointCost: 0, data: { credits_remaining: 100, plan_qps: 10 } }), { status: 200 });
      }
      return new Response(JSON.stringify({ code: 0, pointCost: 0, data: { commerce: [{ platform: "etsy" }] } }), { status: 200 });
    },
  });

  const usageOnly: any = await accountQuotaStatus.execute(accountQuotaStatus.inputSchema.parse({}), { client, logger });
  assert.equal(usageOnly.data.plan_qps, 10);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].url, "https://scrape.invalid/api/v3/account/usage");
  assert.equal(calls[0].auth, "Bearer pg_sub_testkey1234567890");

  const withPlatforms: any = await accountQuotaStatus.execute(
    accountQuotaStatus.inputSchema.parse({ include_platforms: true }),
    { client, logger },
  );
  assert.equal(calls.length, 3);
  assert.equal(calls[2].url, "https://scrape.invalid/api/v3/commerce/platforms");
  assert.equal(withPlatforms.data.usage.credits_remaining, 100);
  assert.equal(withPlatforms.data.platforms.commerce[0].platform, "etsy");
});

test("commerce_match_product sends V3.2 match payload with Idempotency-Key and validates inputs", async () => {
  const calls: { url: string; body: any; headers: Record<string, string> }[] = [];
  const client = new PangolinfoClient({
    apiKey: "pg_sub_matchkey",
    baseUrl: "https://scrape.invalid",
    fetchImpl: async (url, init) => {
      calls.push({
        url: String(url),
        body: JSON.parse(init!.body as string),
        headers: init!.headers as Record<string, string>,
      });
      return new Response(JSON.stringify({ code: 0, pointCost: 2.0, data: { matches: [] } }), { status: 200 });
    },
  });

  const parsed = commerceMatchProduct.inputSchema.parse({
    source: { brand: "Sony", model: "WH-1000XM5", price: 349.99 },
    target_platforms: ["walmart", "etsy", "walmart"],
    idempotency_key: "idem-match-01",
  });
  await commerceMatchProduct.execute(parsed, { client, logger });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://scrape.invalid/api/v3/commerce/match");
  assert.deepEqual(calls[0].body.target_platforms, ["walmart", "etsy"]);
  assert.equal(calls[0].body.options.min_price_ratio, 0.35);
  assert.equal(calls[0].headers["Idempotency-Key"], "idem-match-01");

  // Validation guards
  assert.equal(commerceMatchProduct.inputSchema.safeParse({ source: {}, target_platforms: ["walmart"] }).success, false);
  assert.equal(commerceMatchProduct.inputSchema.safeParse({ source: { title: "Mug" }, target_platforms: ["shopify"] }).success, false);
  assert.equal(commerceMatchProduct.inputSchema.safeParse({ source: { title: "Mug" }, target_platforms: ["amazon"] }).success, false);
});

test("wipo_search, pacer_search, and search_local_maps forward V3.2 contracts", async () => {
  const calls: { url: string; body: any; headers: Record<string, string> }[] = [];
  const client = new PangolinfoClient({
    apiKey: "pg_sub_v32",
    baseUrl: "https://scrape.invalid",
    fetchImpl: async (url, init) => {
      calls.push({
        url: String(url),
        body: JSON.parse(init!.body as string),
        headers: init!.headers as Record<string, string>,
      });
      return new Response(JSON.stringify({ code: 0, pointCost: 2.0, data: { total: 1, hits: [] } }), { status: 200 });
    },
  });

  await wipoSearch.execute(
    wipoSearch.inputSchema.parse({ source: "USID", hol: "Apple", num: 20, enableLitigation: true }),
    { client, logger },
  );
  assert.equal(calls[0].url, "https://scrape.invalid/api/v3/compliance/wipo");
  assert.equal(calls[0].body.SOURCE, "USID");
  assert.equal(calls[0].body.HOL, "Apple");
  assert.equal(calls[0].body.size, 20);
  assert.equal(calls[0].body.enable_litigation, true);

  await pacerSearch.execute(
    pacerSearch.inputSchema.parse({ party_name: "Apple Inc", size: 5, idempotency_key: "idem-pacer-1" }),
    { client, logger },
  );
  assert.equal(calls[1].url, "https://scrape.invalid/api/v3/compliance/pacer");
  assert.equal(calls[1].body.party_name, "Apple Inc");
  assert.equal(calls[1].body.size, 5);
  assert.equal(calls[1].headers["Idempotency-Key"], "idem-pacer-1");
  assert.equal(pacerSearch.inputSchema.safeParse({}).success, false);

  await searchLocalMaps.execute(
    searchLocalMaps.inputSchema.parse({ query: "coffee", latitude: 37.78, longitude: -122.41, zoom: 14, limit: 15 }),
    { client, logger },
  );
  assert.equal(calls[2].url, "https://scrape.invalid/api/v3/serp/maps");
  assert.equal(calls[2].body.query, "coffee");
  assert.equal(calls[2].body.ll, "37.78,-122.41,14z");
  assert.equal(calls[2].body.limit, 15);
});

test("PangolinfoClient maps V3.2 non-2xx JSON envelopes cleanly without raw JSON dumping", async () => {
  const cases: { status: number; body: Record<string, unknown>; expectedCode: string; expectedRetriable: boolean }[] = [
    {
      status: 429,
      body: { code: 4029, message: "Rate limit exceeded", error: { code: "TOO_MANY_REQUESTS", message: "Too many requests", retryable: true }, pointCost: 0 },
      expectedCode: "RATE_LIMIT",
      expectedRetriable: true,
    },
    {
      status: 404,
      body: { code: 9400, message: "Product not found", error: { code: "PRODUCT_NOT_FOUND", message: "Walmart SKU not found", retryable: false }, pointCost: 0 },
      expectedCode: "PRODUCT_NOT_FOUND",
      expectedRetriable: false,
    },
    {
      status: 403,
      body: { code: 4002, message: "IP denied", error: { code: "IP_DENIED", message: "Client IP not in allowlist", retryable: false }, pointCost: 0 },
      expectedCode: "AUTH",
      expectedRetriable: false,
    },
    {
      status: 503,
      body: { code: 9200, message: "Scrape failed", error: { code: "SCRAPE_NO_CONTENT", message: "Scrape failed after 0 attempts", retryable: true }, pointCost: 0 },
      expectedCode: "SERVER",
      expectedRetriable: true,
    },
    {
      status: 422,
      body: { code: 9210, message: "Empty HTML", error: { code: "SCRAPE_EMPTY_HTML", message: "Empty shell rejected", retryable: true }, pointCost: 0 },
      expectedCode: "SERVER",
      expectedRetriable: true,
    },
  ];

  for (const tc of cases) {
    const client = new PangolinfoClient({
      apiKey: "k",
      baseUrl: "https://scrape.invalid",
      fetchImpl: async () => new Response(JSON.stringify(tc.body), { status: tc.status, headers: { "Content-Type": "application/json" } }),
    });
    await assert.rejects(client.post("/api/v3/commerce/product", {}), (err: unknown) => {
      assert.ok(err instanceof PangolinfoError);
      assert.equal(err.code, tc.expectedCode);
      assert.equal(err.retriable, tc.expectedRetriable);
      assert.equal(err.message, (tc.body.error as { message: string }).message);
      assert.equal((err.details as { upstreamText?: boolean }).upstreamText, undefined);
      return true;
    });
  }
});
