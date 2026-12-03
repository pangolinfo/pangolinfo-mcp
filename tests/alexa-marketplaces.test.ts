import { test } from "node:test";
import assert from "node:assert/strict";
import { searchAmazonAlexa } from "../src/tools/search_amazon_alexa.js";

test("Alexa forwards the marketplace and omits the retired screenshot option", async () => {
  const calls: any[] = [];
  const ctx = { logger: { info() {} }, client: { post: async (...args: any[]) => { calls.push(args); return {}; } } } as any;
  await searchAmazonAlexa.execute(searchAmazonAlexa.inputSchema.parse({ prompts: ["question"] }), ctx);
  assert.equal(calls[0][0], "/api/v2/scrape");
  assert.equal(calls[0][1].site, "us");
  await searchAmazonAlexa.execute(searchAmazonAlexa.inputSchema.parse({ prompts: ["question"], site: "jp", screenshot: true }), ctx);
  assert.equal(calls[1][1].site, "jp");
  assert.equal(Object.hasOwn(searchAmazonAlexa.inputSchema.shape, "screenshot"), false);
  assert.equal(Object.hasOwn(calls[1][1], "screenshot"), false);
  assert.equal(Object.hasOwn(calls[1][1], "scrapeContext"), false);
  assert.throws(() => searchAmazonAlexa.inputSchema.parse({ prompts: ["question"], site: "de" }));
});

test("Alexa forwards an optional book ASIN and product URL without dropping leading zeroes", async () => {
  let body: any;
  const ctx = { logger: { info() {} }, client: { post: async (_path: string, input: any) => { body = input; return {}; } } } as any;
  await searchAmazonAlexa.execute(searchAmazonAlexa.inputSchema.parse({ prompts: ["Who wrote this book?"], asin: "0008610673", url: "https://www.amazon.com/dp/0008610673" }), ctx);
  assert.equal(body.asin, "0008610673");
  assert.equal(body.url, "https://www.amazon.com/dp/0008610673");
});
