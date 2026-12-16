# LinkedIn Collection and Search

Two synchronous MCP tools expose the 8 LinkedIn gateway endpoints under `/api/v1/linkedin/{entity}` using the customer's Pangolinfo Bearer key. Both tools use a 90-second upstream deadline (`X-Timeout-Ms: 90000`) with a 105-second local client abort budget (90s + 15s margin). Unknown parameters and asynchronous/callback parameters are rejected locally.

## Billing

- **`collect_linkedin_data` (detail entities):** **0.8 points per call**. Confirmed 404 / missing resources still cost 0.8 points. Local validation errors, timeouts, and service failures are free.
- **`search_linkedin` (list/discovery entities):** **`max(1, count) * 0.8` points per call**. Valid empty results bill the **0.8-point** minimum. Local validation errors, timeouts, and service failures are free.

---

## Detail Collection (`collect_linkedin_data`)

Posts to `POST /api/v1/linkedin/{entity}` for the 4 detail entities:

| `entity` | Route | Required | Optional | Forbidden |
| --- | --- | --- | --- | --- |
| `company` | `/api/v1/linkedin/company` | `url` or `slug` | `refresh` | `jobId`, `preferFullView` |
| `profile` | `/api/v1/linkedin/profile` | `url` or `slug` | `refresh` | `jobId`, `preferFullView` |
| `post` | `/api/v1/linkedin/post` | `url` | `refresh` | `slug`, `jobId`, `preferFullView` |
| `job` | `/api/v1/linkedin/job` | `url` or `jobId` | `preferFullView`, `refresh` | `slug` |

### Parameter Constraints

- `url`: valid HTTPS LinkedIn entity URL (`https://...linkedin.com/...`, max 2048 chars; no non-HTTPS scheme, userinfo, or port).
- `slug`: 1–200 chars, no control characters (`company` and `profile` only).
- `jobId`: 6–15 numeric digits (`^[0-9]{6,15}$`, `job` only).
- `preferFullView`: boolean (`job` only).
- `refresh`: boolean (all 4 entities).

### Examples

```json
{"entity":"company","slug":"openai"}
```

```json
{"entity":"profile","url":"https://www.linkedin.com/in/satyanadella"}
```

```json
{"entity":"post","url":"https://www.linkedin.com/posts/openai_example-123456"}
```

```json
{"entity":"job","jobId":"3912345678","preferFullView":true}
```

---

## List & Discovery Search (`search_linkedin`)

Posts to `POST /api/v1/linkedin/{entity}` for the 4 discovery entities:

| `entity` | Route | Required | Allowed Optional Fields |
| --- | --- | --- | --- |
| `jobs` | `/api/v1/linkedin/jobs` | `keywords` or `companyId` | `keywords` (1–200), `companyId` (`^[0-9]{1,15}$`), `location` (1–200), `start` (0–990), `refresh` |
| `people` | `/api/v1/linkedin/people` | At least one of `name`, `company`, `role` | `name` (1–120), `company` (1–120), `role` (1–120), `location` (1–120), `country` (`^[A-Za-z]{2,3}$`), `num` (1–20), `refresh` |
| `company-employees` | `/api/v1/linkedin/company-employees` | `company` (1–120) | `roles` (1–400), `maxShards` (1–10), `refresh` |
| `discover-posts` | `/api/v1/linkedin/discover-posts` | `type="articles"` → `name`; `type="posts"` → `slug`; `type` omitted → `slug` or `name` | `slug` (1–120), `name` (1–120), `type` (`posts` \| `articles`), `num` (1–20), `refresh` |

All fields not listed for a given `entity` are rejected locally.

### Examples

```json
{"entity":"jobs","keywords":"machine learning engineer","location":"San Francisco","start":0}
```

```json
{"entity":"people","company":"OpenAI","role":"Product Manager","country":"US","num":10}
```

```json
{"entity":"company-employees","company":"Stripe","roles":"Engineering,Product","maxShards":3}
```

```json
{"entity":"discover-posts","slug":"openai","type":"posts","num":10}
```

---

## Verification

```bash
npm run typecheck
npm run build
node --import tsx --test tests/*.test.ts
```
