import { test } from "node:test";
import assert from "node:assert/strict";
import { PangolinfoClient } from "../src/client.js";
import { collectLinkedinData } from "../src/tools/collect_linkedin_data.js";
import { searchLinkedin } from "../src/tools/search_linkedin.js";

test("all 8 LinkedIn routes forward exact paths, payloads, auth, and 90s timeout header", async () => {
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
      return new Response(JSON.stringify({ code: 0, message: "ok", pointCost: 0.8, data: {} }), { status: 200 });
    },
  });
  const ctx = { client, logger: { info() {}, error() {} } };

  const detailCases: { input: Record<string, unknown>; expectedPath: string; expectedBody: Record<string, unknown> }[] = [
    {
      input: { entity: "company", slug: "openai", refresh: true },
      expectedPath: "/api/v1/linkedin/company",
      expectedBody: { slug: "openai", refresh: true },
    },
    {
      input: { entity: "profile", url: "https://www.linkedin.com/in/satyanadella" },
      expectedPath: "/api/v1/linkedin/profile",
      expectedBody: { url: "https://www.linkedin.com/in/satyanadella" },
    },
    {
      input: { entity: "post", url: "https://www.linkedin.com/posts/openai_update-12345" },
      expectedPath: "/api/v1/linkedin/post",
      expectedBody: { url: "https://www.linkedin.com/posts/openai_update-12345" },
    },
    {
      input: { entity: "job", jobId: "3912345678", preferFullView: true },
      expectedPath: "/api/v1/linkedin/job",
      expectedBody: { jobId: "3912345678", preferFullView: true },
    },
  ];

  for (const tc of detailCases) {
    const parsed = collectLinkedinData.inputSchema.parse(tc.input);
    await collectLinkedinData.execute(parsed, ctx);
    const call = calls.at(-1)!;
    assert.equal(call.url, `https://test.invalid${tc.expectedPath}`);
    assert.deepEqual(call.body, tc.expectedBody);
    assert.equal("entity" in call.body, false);
  }

  const searchCases: { input: Record<string, unknown>; expectedPath: string; expectedBody: Record<string, unknown> }[] = [
    {
      input: { entity: "jobs", keywords: "staff engineer", location: "San Francisco", start: 25, refresh: false },
      expectedPath: "/api/v1/linkedin/jobs",
      expectedBody: { keywords: "staff engineer", location: "San Francisco", start: 25, refresh: false },
    },
    {
      input: { entity: "people", company: "OpenAI", role: "Researcher", country: "us", num: 10 },
      expectedPath: "/api/v1/linkedin/people",
      expectedBody: { company: "OpenAI", role: "Researcher", country: "US", num: 10 },
    },
    {
      input: { entity: "company-employees", company: "Stripe", roles: "Engineering,Product", maxShards: 4 },
      expectedPath: "/api/v1/linkedin/company-employees",
      expectedBody: { company: "Stripe", roles: "Engineering,Product", maxShards: 4 },
    },
    {
      input: { entity: "discover-posts", slug: "openai", type: "posts", num: 5 },
      expectedPath: "/api/v1/linkedin/discover-posts",
      expectedBody: { slug: "openai", type: "posts", num: 5 },
    },
  ];

  for (const tc of searchCases) {
    const parsed = searchLinkedin.inputSchema.parse(tc.input);
    await searchLinkedin.execute(parsed, ctx);
    const call = calls.at(-1)!;
    assert.equal(call.url, `https://test.invalid${tc.expectedPath}`);
    assert.deepEqual(call.body, tc.expectedBody);
    assert.equal("entity" in call.body, false);
  }

  assert.equal(calls.length, 8);
  for (const call of calls) {
    assert.equal(call.headers.Authorization, "Bearer customer-key");
    assert.equal(call.headers["X-Timeout-Ms"], "90000");
    assert.equal(call.headers["X-API-Key"], undefined);
  }
});

test("collect_linkedin_data enforces entity requirements, URL rules, and strict unknown-field rejection", () => {
  const valid: Record<string, unknown>[] = [
    { entity: "company", url: "https://linkedin.com/company/openai" },
    { entity: "company", slug: "openai" },
    { entity: "profile", url: "https://uk.linkedin.com/in/alice-smith" },
    { entity: "profile", slug: "alice-smith" },
    { entity: "post", url: "https://www.linkedin.com/feed/update/urn:li:activity:123456" },
    { entity: "job", url: "https://www.linkedin.com/jobs/view/3912345678" },
    { entity: "job", jobId: "123456" },
    { entity: "job", jobId: "123456789012345", preferFullView: false, refresh: true },
  ];
  for (const ok of valid) {
    assert.equal(collectLinkedinData.inputSchema.safeParse(ok).success, true, JSON.stringify(ok));
  }

  const invalid: Record<string, unknown>[] = [
    // Missing required identifiers
    { entity: "company" },
    { entity: "profile" },
    { entity: "post" },
    { entity: "job" },
    // Cross-field rejections
    { entity: "company", slug: "openai", jobId: "123456" },
    { entity: "company", slug: "openai", preferFullView: true },
    { entity: "profile", slug: "alice", jobId: "123456" },
    { entity: "profile", slug: "alice", preferFullView: true },
    { entity: "post", slug: "openai" },
    { entity: "post", url: "https://www.linkedin.com/posts/1", slug: "openai" },
    { entity: "post", url: "https://www.linkedin.com/posts/1", jobId: "123456" },
    { entity: "post", url: "https://www.linkedin.com/posts/1", preferFullView: true },
    { entity: "job", jobId: "123456", slug: "openai" },
    // Invalid jobId
    { entity: "job", jobId: "12345" },
    { entity: "job", jobId: "1234567890123456" },
    { entity: "job", jobId: "abc12345" },
    // Invalid LinkedIn URLs
    { entity: "profile", url: "http://www.linkedin.com/in/alice" },
    { entity: "profile", url: "https://example.com/in/alice" },
    { entity: "profile", url: "https://notlinkedin.com/in/alice" },
    { entity: "profile", url: "https://linkedin.com.evil.com/in/alice" },
    { entity: "profile", url: "https://www.linkedin.com/" },
    { entity: "profile", url: "https://user:pass@www.linkedin.com/in/alice" },
    { entity: "profile", url: "https://www.linkedin.com:8443/in/alice" },
    { entity: "profile", url: "https://www.linkedin.com:443/in/alice" },
    // Control chars / unknown params
    { entity: "company", slug: "open\nai" },
    { entity: "company", slug: "openai", callbackUrl: "https://example.com/cb" },
    { entity: "job", jobId: "123456", format: "json" },
  ];
  for (const bad of invalid) {
    assert.equal(collectLinkedinData.inputSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test("search_linkedin enforces per-entity required fields, bounds, cross-field rules, and strict mode", () => {
  const valid: Record<string, unknown>[] = [
    { entity: "jobs", keywords: "ml" },
    { entity: "jobs", companyId: "1441", location: "a".repeat(200), start: 0 },
    { entity: "jobs", keywords: "ml", start: 990 },
    { entity: "people", name: "Alice" },
    { entity: "people", company: "OpenAI" },
    { entity: "people", role: "CTO", location: "a".repeat(120), country: "USA", num: 20 },
    { entity: "company-employees", company: "Stripe" },
    { entity: "company-employees", company: "Stripe", roles: "a".repeat(400), maxShards: 10 },
    { entity: "discover-posts", type: "articles", name: "Satya Nadella", num: 1 },
    { entity: "discover-posts", type: "posts", slug: "openai", num: 20 },
    { entity: "discover-posts", slug: "openai" },
    { entity: "discover-posts", name: "OpenAI" },
  ];
  for (const ok of valid) {
    assert.equal(searchLinkedin.inputSchema.safeParse(ok).success, true, JSON.stringify(ok));
  }

  const invalid: Record<string, unknown>[] = [
    // jobs required & bounds & cross-field
    { entity: "jobs" },
    { entity: "jobs", location: "US" },
    { entity: "jobs", keywords: "ml", start: -1 },
    { entity: "jobs", keywords: "ml", start: 991 },
    { entity: "jobs", companyId: "abc" },
    { entity: "jobs", companyId: "1".repeat(16) },
    { entity: "jobs", keywords: "ml", num: 10 },
    { entity: "jobs", keywords: "ml", company: "OpenAI" },
    // people required & bounds & cross-field
    { entity: "people" },
    { entity: "people", location: "NYC", country: "US" },
    { entity: "people", name: "Alice", location: "a".repeat(121) },
    { entity: "people", name: "Alice", country: "U" },
    { entity: "people", name: "Alice", country: "USAA" },
    { entity: "people", name: "Alice", num: 0 },
    { entity: "people", name: "Alice", num: 21 },
    { entity: "people", name: "Alice", keywords: "ml" },
    { entity: "people", name: "Alice", maxShards: 2 },
    // company-employees required & bounds & cross-field
    { entity: "company-employees" },
    { entity: "company-employees", roles: "Engineering" },
    { entity: "company-employees", company: "Stripe", maxShards: 0 },
    { entity: "company-employees", company: "Stripe", maxShards: 11 },
    { entity: "company-employees", company: "Stripe", num: 10 },
    { entity: "company-employees", company: "Stripe", role: "Engineer" },
    // discover-posts conditional required & cross-field
    { entity: "discover-posts" },
    { entity: "discover-posts", type: "articles", slug: "openai" },
    { entity: "discover-posts", type: "posts", name: "OpenAI" },
    { entity: "discover-posts", slug: "openai", num: 21 },
    { entity: "discover-posts", slug: "openai", company: "OpenAI" },
    { entity: "discover-posts", slug: "openai", start: 10 },
    // Control chars & unknown fields
    { entity: "jobs", keywords: "ml\nops" },
    { entity: "people", name: "Alice", callbackUrl: "https://example.com/cb" },
    { entity: "company-employees", company: "Stripe", format: "json" },
  ];
  for (const bad of invalid) {
    assert.equal(searchLinkedin.inputSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test("LinkedIn client survives 90s and aborts at 105s", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let signal: AbortSignal | undefined;
  let delay = 90_000;
  const client = new PangolinfoClient({
    apiKey: "test",
    baseUrl: "https://test.invalid",
    fetchImpl: async (_url, init) => {
      signal = init!.signal as AbortSignal;
      return new Promise<Response>((resolve, reject) => {
        signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        setTimeout(() => resolve(new Response(JSON.stringify({ code: 0, pointCost: 0.8, data: {} }))), delay);
      });
    },
  });
  const ctx = { client, logger: { info() {}, error() {} } };
  const input = collectLinkedinData.inputSchema.parse({ entity: "company", slug: "openai" });
  const ok = collectLinkedinData.execute(input, ctx);
  t.mock.timers.tick(89_999);
  assert.equal(signal!.aborted, false);
  t.mock.timers.tick(1);
  assert.deepEqual(await ok, { code: 0, pointCost: 0.8, data: {} });

  delay = 120_000;
  const timedOut = assert.rejects(collectLinkedinData.execute(input, ctx), /105s/);
  t.mock.timers.tick(104_999);
  assert.equal(signal!.aborted, false);
  t.mock.timers.tick(1);
  await timedOut;
});
