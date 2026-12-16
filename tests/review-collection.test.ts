import { test } from "node:test";
import assert from "node:assert/strict";
import { PangolinfoClient } from "../src/client.js";
import { collectEcommerceData, ECOMMERCE_PLATFORMS } from "../src/tools/collect_ecommerce_data.js";
import { searchEcommerce } from "../src/tools/search_ecommerce.js";
import { searchNaverCafe } from "../src/tools/search_naver_cafe.js";

test("all 19 public ecommerce routes and the archived Cafe tool forward the Java contract and customer auth", async () => {
  const calls: {url:string;body:any;headers:Record<string,string>}[] = [];
  const client = new PangolinfoClient({apiKey:"customer-key",baseUrl:"https://test.invalid",fetchImpl:async(url,init)=>{
    calls.push({url:String(url),body:JSON.parse(init!.body as string),headers:init!.headers as Record<string,string>});
    return new Response(JSON.stringify({code:0,message:"ok",pointCost:0.8,data:{results:[]}}),{status:200});
  }});
  const ctx = {client,logger:{info(){},error(){}}};
  for (const platform of ECOMMERCE_PLATFORMS) {
    const ops = platform === "loewe" ? (["product-detail"] as const) : (["reviews", "product-detail"] as const);
    for (const operation of ops) {
      await collectEcommerceData.execute(collectEcommerceData.inputSchema.parse({platform,operation,country:platform==="naver"?"KR":"US",productId:"1731028847597097308"}),ctx);
      const call=calls.at(-1)!;
      assert.equal(call.url,`https://test.invalid/api/v1/ecommerce/${platform}/${operation}`);
      assert.equal(call.body.productId,"1731028847597097308");
      assert.equal("platform" in call.body,false);
      assert.equal("operation" in call.body,false);
    }
  }
  await searchNaverCafe.execute(searchNaverCafe.inputSchema.parse({keyword:"로보락",commentPage:20,commentPages:1}),ctx);
  assert.equal(calls.length,20);
  assert.equal(calls.at(-1)!.body.country,"KR");
  assert.equal(calls.at(-1)!.body.commentPage,20);
  for(const call of calls) {
    assert.equal(call.headers.Authorization,"Bearer customer-key");
    assert.equal(call.headers["X-Timeout-Ms"],call.url.endsWith("/naver-cafe/posts") ? "230000" : "90000");
    assert.equal(call.headers["X-API-Key"],undefined);
  }
});

test("unsupported routes and TikTok pagination are rejected",()=>{
  assert.equal(collectEcommerceData.inputSchema.safeParse({platform:"coupang",country:"KR",productId:"123"}).success,false);
  assert.equal(collectEcommerceData.inputSchema.safeParse({platform:"shopify",country:"US"}).success,false);
  assert.equal(collectEcommerceData.inputSchema.safeParse({platform:"tiktok",country:"US",productId:"123",page:2}).success,false);
  assert.equal(collectEcommerceData.inputSchema.safeParse({platform:"loewe",operation:"reviews",productId:"B510PNLX20-1100"}).success,false);
  assert.equal(collectEcommerceData.inputSchema.safeParse({platform:"loewe",productId:"B510PNLX20-1100"}).success,false);
  assert.equal(collectEcommerceData.inputSchema.safeParse({platform:"loewe",operation:"product-detail",country:"DE",productId:"B510PNLX20-1100"}).success,false);
  assert.equal(collectEcommerceData.inputSchema.safeParse({platform:"homedepot",country:"CA",productId:"325480442"}).success,false);
  assert.equal(searchNaverCafe.inputSchema.safeParse({keyword:"로보락",commentPage:21}).success,false);
});

test("pageSize outside the per-storefront limit is rejected locally",()=>{
  for (const input of [
    {platform:"walmart",country:"US",productId:"123",pageSize:20},
    {platform:"samsclub",productId:"123",pageSize:20},
    {platform:"target",productId:"123",pageSize:51},
    {platform:"naver",productId:"123",pageSize:31},
    {platform:"bestbuy",country:"US",productId:"123",pageSize:21},
  ] as const) assert.equal(collectEcommerceData.inputSchema.safeParse(input).success,false,JSON.stringify(input));
  for (const input of [
    {platform:"walmart",country:"CA",productId:"123",pageSize:100},
    {platform:"walmart",country:"US",productId:"123",pageSize:10},
    {platform:"samsclub",productId:"123",pageSize:10},
    {platform:"target",productId:"123",pageSize:50},
    {platform:"naver",productId:"123",pageSize:30},
    {platform:"bestbuy",country:"CA",productId:"123",pageSize:100},
    {platform:"bestbuy",country:"US",productId:"123",pageSize:20},
    {platform:"costco",country:"US",productId:"123",pageSize:100},
    {platform:"homedepot",productId:"325480442",pageSize:100},
    {platform:"tiktok",productId:"123",page:1,pageSize:5},
  ] as const) assert.equal(collectEcommerceData.inputSchema.safeParse(input).success,true,JSON.stringify(input));
});

test("Product supports ten platforms including Shopify, Home Depot and Loewe and rejects review-only or fixed parameters", async () => {
  const calls: any[] = [];
  const ctx: any = {client:{post:async (...args:any[])=>{ calls.push(args); return {code:0,pointCost:0.8}; }},logger:{info(){}}};
  for (const platform of ECOMMERCE_PLATFORMS) {
    const input = collectEcommerceData.inputSchema.parse({platform,operation:"product-detail",country:platform === "naver" ? "KR" : "US",productId:"123"});
    await collectEcommerceData.execute(input, ctx);
    assert.equal(calls.at(-1)[0], `/api/v1/ecommerce/${platform}/product-detail`);
  }
  // Loewe product-detail accepts hyphenated 32-char SKU and infers EU from /eur/ URL when country omitted
  const loeweEu = collectEcommerceData.inputSchema.parse({
    platform:"loewe",operation:"product-detail",productId:"B510PNLX20-1100-EXTRA-SKU-01234",productUrl:"https://www.loewe.com/eur/en/women/bags/puzzle/B510PNLX20-1100.html",
  });
  await collectEcommerceData.execute(loeweEu, ctx);
  assert.equal(calls.at(-1)[0], "/api/v1/ecommerce/loewe/product-detail");
  assert.equal(calls.at(-1)[1].country, "EU");
  assert.equal(calls.at(-1)[1].productId, "B510PNLX20-1100-EXTRA-SKU-01234");
  const loeweUs = collectEcommerceData.inputSchema.parse({
    platform:"loewe",operation:"product-detail",productId:"B510PNLX20-1100",
  });
  await collectEcommerceData.execute(loeweUs, ctx);
  assert.equal(calls.at(-1)[1].country, "US");
  // Shopify reviews accept Okendo nextPageKey and arbitrary brand productUrl without country
  const shopifyOkendo = collectEcommerceData.inputSchema.parse({
    platform:"shopify",operation:"reviews",productUrl:"https://colourpop.com/products/going-coconuts-eyeshadow-palette",page:2,nextPageKey:"/stores/uuid/reviews?cursor=2",
  });
  await collectEcommerceData.execute(shopifyOkendo, ctx);
  assert.equal(calls.at(-1)[0], "/api/v1/ecommerce/shopify/reviews");
  assert.equal(calls.at(-1)[1].nextPageKey, "/stores/uuid/reviews?cursor=2");
  for (const extra of [{page:1},{allowStale:true},{nextPageKey:"k"},{platform:"walmart",pricingStoreId:"3991"}])
    assert.equal(collectEcommerceData.inputSchema.safeParse({platform:"target",operation:"product-detail",country:"US",productId:"123",...extra}).success,false);
  assert.equal(collectEcommerceData.inputSchema.safeParse({platform:"target",operation:"product-detail",country:"US",productId:"123",pricingStoreId:"3991"}).success,false);
});

test("Cafe client accepts 140-second responses and aborts at 245 seconds", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let signal: AbortSignal | undefined;
  let delay = 140_000;
  const client = new PangolinfoClient({ apiKey: "test", baseUrl: "https://test.invalid", fetchImpl: async (_url, init) => {
    signal = init!.signal as AbortSignal;
    return new Promise<Response>((resolve, reject) => {
      signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      setTimeout(() => resolve(new Response(JSON.stringify({ code: 0, data: { results: [] } }))), delay);
    });
  } });
  const ctx = { client, logger: { info() {}, error() {} } };
  const input = searchNaverCafe.inputSchema.parse({ keyword: "test" });
  const response = searchNaverCafe.execute(input, ctx);
  t.mock.timers.tick(139_999);
  assert.equal(signal!.aborted, false);
  t.mock.timers.tick(1);
  assert.deepEqual(await response, { code: 0, data: { results: [] } });
  delay = 300_000;
  const timeout = assert.rejects(searchNaverCafe.execute(input, ctx), /245s/);
  t.mock.timers.tick(244_999);
  assert.equal(signal!.aborted, false);
  t.mock.timers.tick(1);
  await timeout;
});

test("search_ecommerce forwards all 10 platforms with exact payloads, defaults, and 45s timeout header", async () => {
  const calls: { url: string; body: any; headers: Record<string, string> }[] = [];
  const client = new PangolinfoClient({
    apiKey: "customer-key",
    baseUrl: "https://test.invalid",
    fetchImpl: async (url, init) => {
      calls.push({
        url: String(url),
        body: JSON.parse(init!.body as string),
        headers: init!.headers as Record<string, string>,
      });
      return new Response(JSON.stringify({ code: 0, message: "ok", pointCost: 1, data: { results: [] } }), { status: 200 });
    },
  });
  const ctx = { client, logger: { info() {}, error() {} } };

  const cases: { input: Record<string, unknown>; expectedPath: string; expectedBody: Record<string, unknown> }[] = [
    {
      input: { platform: "shopify", keyword: "  eyeshadow  ", domain: "https://ColourPop.com/collections/all", limit: 10 },
      expectedPath: "/api/v1/ecommerce/shopify/search",
      expectedBody: { keyword: "eyeshadow", domain: "colourpop.com", limit: 10 },
    },
    {
      input: { platform: "walmart", keyword: "wireless mouse", country: "us", page: 20, limit: 50 },
      expectedPath: "/api/v1/ecommerce/walmart/search",
      expectedBody: { keyword: "wireless mouse", country: "US", page: 20, limit: 50 },
    },
    {
      input: { platform: "walmart", keyword: "laptop", country: "CA", page: 1 },
      expectedPath: "/api/v1/ecommerce/walmart/search",
      expectedBody: { keyword: "laptop", country: "CA", page: 1 },
    },
    {
      input: { platform: "bestbuy", keyword: "ssd", country: "ca", page: 5 },
      expectedPath: "/api/v1/ecommerce/bestbuy/search",
      expectedBody: { keyword: "ssd", country: "CA", page: 5 },
    },
    {
      input: { platform: "costco", keyword: "coffee", country: "US", page: 3 },
      expectedPath: "/api/v1/ecommerce/costco/search",
      expectedBody: { keyword: "coffee", country: "US", page: 3 },
    },
    {
      input: { platform: "target", keyword: "pillow", page: 2 },
      expectedPath: "/api/v1/ecommerce/target/search",
      expectedBody: { keyword: "pillow", country: "US", page: 2 },
    },
    {
      input: { platform: "samsclub", keyword: "paper towels" },
      expectedPath: "/api/v1/ecommerce/samsclub/search",
      expectedBody: { keyword: "paper towels", country: "US" },
    },
    {
      input: { platform: "naver", keyword: "로보락" },
      expectedPath: "/api/v1/ecommerce/naver/search",
      expectedBody: { keyword: "로보락", country: "KR" },
    },
    {
      input: { platform: "tiktok", keyword: "lip gloss", limit: 15 },
      expectedPath: "/api/v1/ecommerce/tiktok/search",
      expectedBody: { keyword: "lip gloss", country: "US", limit: 15 },
    },
    {
      input: { platform: "homedepot", keyword: "cordless drill", page: 2, limit: 24 },
      expectedPath: "/api/v1/ecommerce/homedepot/search",
      expectedBody: { keyword: "cordless drill", country: "US", page: 2, limit: 24 },
    },
    {
      input: { platform: "loewe", keyword: "puzzle bag", country: "uk", page: 3, limit: 12 },
      expectedPath: "/api/v1/ecommerce/loewe/search",
      expectedBody: { keyword: "puzzle bag", country: "GB", page: 3, limit: 12 },
    },
    {
      input: { platform: "loewe", keyword: "flamenco" },
      expectedPath: "/api/v1/ecommerce/loewe/search",
      expectedBody: { keyword: "flamenco", country: "US" },
    },
  ];

  for (const tc of cases) {
    const parsed = searchEcommerce.inputSchema.parse(tc.input);
    await searchEcommerce.execute(parsed, ctx);
    const call = calls.at(-1)!;
    assert.equal(call.url, `https://test.invalid${tc.expectedPath}`);
    assert.deepEqual(call.body, tc.expectedBody);
    assert.equal("platform" in call.body, false);
    assert.equal(call.headers.Authorization, "Bearer customer-key");
    assert.equal(call.headers["X-Timeout-Ms"], "45000");
    assert.equal(call.headers["X-API-Key"], undefined);
  }
});

test("search_ecommerce validates country, domain, pagination, keyword, limit, and unknown fields", () => {
  // Valid bare hostname for shopify
  assert.equal(
    searchEcommerce.inputSchema.safeParse({ platform: "shopify", keyword: "shoes", domain: "allbirds.com" }).success,
    true,
  );
  // Valid explicit fixed countries
  assert.equal(searchEcommerce.inputSchema.safeParse({ platform: "samsclub", keyword: "tea", country: "us" }).success, true);
  assert.equal(searchEcommerce.inputSchema.safeParse({ platform: "target", keyword: "tea", country: "US" }).success, true);
  assert.equal(searchEcommerce.inputSchema.safeParse({ platform: "tiktok", keyword: "tea", country: "US" }).success, true);
  assert.equal(searchEcommerce.inputSchema.safeParse({ platform: "naver", keyword: "차", country: "kr" }).success, true);
  // Valid pagination bounds on paged platforms
  for (const ok of [
    { platform: "walmart", keyword: "k", country: "US", page: 1 },
    { platform: "walmart", keyword: "k", country: "US", page: 20 },
    { platform: "walmart", keyword: "k", country: "CA", page: 1 },
    { platform: "bestbuy", keyword: "k", country: "US", page: 20 },
    { platform: "bestbuy", keyword: "k", country: "CA", page: 20 },
    { platform: "costco", keyword: "k", country: "US", page: 20 },
    { platform: "costco", keyword: "k", country: "CA", page: 20 },
    { platform: "target", keyword: "k", page: 20 },
    { platform: "homedepot", keyword: "drill", country: "US", page: 20 },
    { platform: "loewe", keyword: "puzzle", country: "EU", page: 20 },
    { platform: "loewe", keyword: "puzzle", country: "DE", page: 1 },
    { platform: "loewe", keyword: "puzzle", country: "FR", page: 2 },
    { platform: "loewe", keyword: "puzzle", country: "ES", page: 1 },
    { platform: "loewe", keyword: "puzzle", country: "IT", page: 1 },
    { platform: "loewe", keyword: "puzzle", country: "GB", page: 1 },
    { platform: "loewe", keyword: "puzzle", country: "UK", page: 1 },
  ]) {
    assert.equal(searchEcommerce.inputSchema.safeParse(ok).success, true, JSON.stringify(ok));
  }

  // Invalid cases
  const invalid: Record<string, unknown>[] = [
    // Shopify missing domain / forbidden country / forbidden page / bad domains
    { platform: "shopify", keyword: "shoes" },
    { platform: "shopify", keyword: "shoes", domain: "allbirds.com", country: "US" },
    { platform: "shopify", keyword: "shoes", domain: "allbirds.com", page: 1 },
    { platform: "shopify", keyword: "shoes", domain: "http://allbirds.com" },
    { platform: "shopify", keyword: "shoes", domain: "ftp://allbirds.com" },
    { platform: "shopify", keyword: "shoes", domain: "localhost" },
    { platform: "shopify", keyword: "shoes", domain: "sub.localhost" },
    { platform: "shopify", keyword: "shoes", domain: "store.local" },
    { platform: "shopify", keyword: "shoes", domain: "store.internal" },
    { platform: "shopify", keyword: "shoes", domain: "store.invalid" },
    { platform: "shopify", keyword: "shoes", domain: "127.0.0.1" },
    { platform: "shopify", keyword: "shoes", domain: "192.168.1.1" },
    { platform: "shopify", keyword: "shoes", domain: "https://[::1]/" },
    { platform: "shopify", keyword: "shoes", domain: "https://allbirds.com:8443" },
    { platform: "shopify", keyword: "shoes", domain: "allbirds.com:443" },
    { platform: "shopify", keyword: "shoes", domain: "https://user:pass@allbirds.com" },
    { platform: "shopify", keyword: "shoes", domain: "notahost" },
    // Non-shopify passing domain
    { platform: "walmart", keyword: "k", country: "US", domain: "walmart.com" },
    { platform: "target", keyword: "k", domain: "target.com" },
    // Required country missing or unsupported
    { platform: "walmart", keyword: "k" },
    { platform: "walmart", keyword: "k", country: "GB" },
    { platform: "walmart", keyword: "k", country: "UK" },
    { platform: "bestbuy", keyword: "k" },
    { platform: "bestbuy", keyword: "k", country: "DE" },
    { platform: "costco", keyword: "k" },
    { platform: "costco", keyword: "k", country: "KR" },
    // Fixed country mismatch
    { platform: "samsclub", keyword: "k", country: "CA" },
    { platform: "target", keyword: "k", country: "CA" },
    { platform: "tiktok", keyword: "k", country: "GB" },
    { platform: "naver", keyword: "k", country: "US" },
    { platform: "homedepot", keyword: "k", country: "CA" },
    { platform: "loewe", keyword: "k", country: "JP" },
    { platform: "loewe", keyword: "k", country: "KR" },
    // Pagination restrictions
    { platform: "walmart", keyword: "k", country: "CA", page: 2 },
    { platform: "walmart", keyword: "k", country: "US", page: 0 },
    { platform: "walmart", keyword: "k", country: "US", page: 21 },
    { platform: "samsclub", keyword: "k", page: 1 },
    { platform: "naver", keyword: "k", page: 1 },
    { platform: "tiktok", keyword: "k", page: 1 },
    // Keyword & limit validation
    { platform: "target", keyword: "   " },
    { platform: "target", keyword: "a".repeat(201) },
    { platform: "target", keyword: "bad\nkeyword" },
    { platform: "target", keyword: "bad\x00keyword" },
    { platform: "target", keyword: "ok", limit: 0 },
    { platform: "target", keyword: "ok", limit: 51 },
    { platform: "target", keyword: "ok", limit: 1.5 },
    // Unknown parameters rejected (.strict())
    { platform: "target", keyword: "ok", callbackUrl: "https://example.com/cb" },
    { platform: "target", keyword: "ok", format: "json" },
    { platform: "target", keyword: "ok", pageSize: 20 },
  ];

  for (const bad of invalid) {
    assert.equal(searchEcommerce.inputSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test("search_ecommerce client survives 45s and aborts at 60s", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let signal: AbortSignal | undefined;
  let delay = 45_000;
  const client = new PangolinfoClient({
    apiKey: "test",
    baseUrl: "https://test.invalid",
    fetchImpl: async (_url, init) => {
      signal = init!.signal as AbortSignal;
      return new Promise<Response>((resolve, reject) => {
        signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        setTimeout(() => resolve(new Response(JSON.stringify({ code: 0, pointCost: 1, data: { results: [] } }))), delay);
      });
    },
  });
  const ctx = { client, logger: { info() {}, error() {} } };
  const input = searchEcommerce.inputSchema.parse({ platform: "target", keyword: "chair" });
  const ok = searchEcommerce.execute(input, ctx);
  t.mock.timers.tick(44_999);
  assert.equal(signal!.aborted, false);
  t.mock.timers.tick(1);
  assert.deepEqual(await ok, { code: 0, pointCost: 1, data: { results: [] } });

  delay = 90_000;
  const timedOut = assert.rejects(searchEcommerce.execute(input, ctx), /60s/);
  t.mock.timers.tick(59_999);
  assert.equal(signal!.aborted, false);
  t.mock.timers.tick(1);
  await timedOut;
});
