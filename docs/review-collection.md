# Ecommerce Search, Product and Reviews

## Keyword Search (`search_ecommerce`)

`search_ecommerce` exposes keyword product search across all 10 open platforms (`shopify`, `walmart`, `costco`, `bestbuy`, `samsclub`, `target`, `naver`, `tiktok`, `homedepot`, `loewe`). Requests use the customer's Pangolinfo Bearer key and post to `/api/v1/ecommerce/{platform}/search`.

- **Billing:** Fixed **1 point per successful call**. Local validation errors, timeouts, and service failures are free.
- **Timeout:** 45-second upstream search deadline (`X-Timeout-Ms: 45000`), with a 60-second local client abort budget (45s + 15s margin).
- **Parameters:** `platform`, `keyword` (1–200 printable characters, no control chars), optional `limit` (1–50, defaults to 20), plus platform-specific `country`, `domain`, and `page` rules below. Unknown parameters (such as `callbackUrl`, `format`, `pageSize`) are rejected locally.

### Platform Parameter & Pagination Matrix

| Platform | `country` | `domain` | `page` (1–20) | `limit` |
| --- | --- | --- | --- | --- |
| `shopify` | Forbidden | **Required** (public HTTPS hostname/URL; no localhost/private/IP/port/userinfo) | Forbidden | 1–50 (default 20) |
| `walmart` | **Required** (`US` or `CA`) | Forbidden | `US`: 1–20; `CA`: `1` only (`page != 1` rejected) | 1–50 (default 20) |
| `bestbuy` | **Required** (`US` or `CA`) | Forbidden | 1–20 (`US` & `CA`) | 1–50 (default 20) |
| `costco` | **Required** (`US` or `CA`) | Forbidden | 1–20 (`US` & `CA`) | 1–50 (default 20) |
| `target` | Optional (defaults to `US`; only `US`) | Forbidden | 1–20 (`US`) | 1–50 (default 20) |
| `samsclub` | Optional (defaults to `US`; only `US`) | Forbidden | Forbidden | 1–50 (default 20) |
| `naver` | Optional (defaults to `KR`; only `KR`) | Forbidden | Forbidden | 1–50 (default 20) |
| `tiktok` | Optional (defaults to `US`; only `US`) | Forbidden | Forbidden | 1–50 (default 20) |
| `homedepot` | Optional (defaults to `US`; only `US`) | Forbidden | 1–20 (`US`) | 1–50 (default 20) |
| `loewe` | Optional (defaults to `US`; `US`/`EU`/`DE`/`FR`/`ES`/`IT`/`GB`, `UK`→`GB`) | Forbidden | 1–20 | 1–50 (default 20) |

Returned items include `productId` / `productUrl` ready to chain into `collect_ecommerce_data`.

---

## Product and Reviews (`collect_ecommerce_data`)

`collect_ecommerce_data` exposes `product-detail` and `reviews` across 10 open platforms: Shopify, Walmart, Costco, Best Buy, Sam's Club, Target, Naver Shopping, TikTok Shop, Home Depot, and Loewe (Loewe has no public review system and supports `product-detail` only). Requests use the customer's Pangolinfo Bearer key and post to `/api/v1/ecommerce/{platform}/{operation}`.

Product combines `data.product` details with `data.productSummary` ratings (except Loewe, which returns `data.product` only), at 0.8 points/product. Reviews returns `data.results`, at 0.8 points/unique review. Product has no pagination, `nextPageKey`, or `allowStale`. For any Shopify brand storefront, pass `productUrl` to auto-detect major review plugins (Judge.me, Okendo, Yotpo, Bazaarvoice, Stamped, Loox); Okendo `page > 1` uses `nextPageKey`. The legacy `product-summary` operation stays outside this MCP catalog; use Product (`operation="product-detail"`) for ratings. REST backends remain unchanged.

Provide `productId` or `productUrl` (Loewe accepts SKUs up to 32 characters such as `B510PNLX20-1100`). Walmart/Costco/Best Buy require `country`. Sam's Club/Target/TikTok Shop/Home Depot default to `US`, Naver Shopping defaults to `KR`, Loewe accepts `US` or `EU` (inferred as `EU` when `productUrl` contains `/eur/`, otherwise `US`), and Shopify brand `productUrl` defaults to `US`. Fixed-country callers can omit `country`. Only Naver accepts `originProductId`/`merchantId`/`storeSlug`. TikTok Shop returns five recommended reviews; omit sort and pagination. Home Depot reviews support `pageSize` 1–100 (default 10). Other pagination follows the corresponding platform REST API.

Explicitly confirmed invalid IDs/URLs or missing products cost 0.8 points and remain errors. Local validation errors, timeouts, service failures and valid empty reviews are free. Separate requests are billed separately. Inspect `pointCost`, `error`, `ratingMeta`, `ratingWarnings` and `missingFields` rather than inferring missing data.

The client allows the 90-second ecommerce deadline plus 15 seconds for delivery (`X-Timeout-Ms: 90000`, 105-second local abort). There are no callback or asynchronous task parameters. Social and Naver Cafe tools are not registered in this MCP.

Verification: `npm run typecheck`, `npm run build`, `node --import tsx --test tests/*.test.ts`.
