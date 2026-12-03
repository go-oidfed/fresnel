<p align="center">
	<img src="static/fresnel-wordmark.svg" width="440" alt="Fresnel — Federation Admin Web UI" />
</p>

# Fresnel — Federation Admin Web UI

Dark ops-console admin UI for the Federation Admin API (`admin-spec/lighthouse-openapi.yaml`).

**Why the name.** A Fresnel lens is the stepped ring of glass at the heart of a lighthouse:
it gathers the lamp's light and throws it out as a focused, visible beam. Fresnel sits in the
same fleet the same way — **Lighthouse** is the backend API — and
Fresnel is the part you actually look at: the UI. An admin console has one thing worth doing,
shining a light on what the federation is doing so you can see it clearly; that is this lens's
job too.

## Features

- **Capability-driven**: reads `GET /api/admin/v2/info` once per session. `/info` reports a
  3-state map for each of the 33 features — `supported` (implemented + functional here),
  `disabled` (implemented by the software, not enabled on this instance), `unsupported`
  (not in this software version). Supported surfaces render fully; disabled ones stay
  greyed out in the sidebar (with a "not enabled" tag) and are fully listed on the
  Instance page; unsupported features are hidden entirely.
- **Auth**: login uses a single, config-fixed method (HTTP Basic or token header; see
  `static/config.yaml`). Credentials are validated via `GET /info` (200 = accepted, 401 =
  retry) and persisted to `sessionStorage`. Instances that answer `/info` without auth are
  reported honestly.
- Every spec route is covered, incl. PUT/PATCH merge semantics (RFC 7386), conditional
  status (compare-and-swap, 409 → "status changed under you" + reload), enroll-check 503
  handling, and `X-Audit-Message` on destructive actions.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run check      # svelte-kit sync + svelte-check
npm run build      # adapter-static SPA → build/ (fallback index.html)
```

Login targets the instance configured in `static/config.yaml` (`admin.apiBase`) — point the
config at any conforming instance (lighthouse or a mock) and sign in.

## Testing without an API implementation

`scripts/mock-server.mjs` is a dependency-free in-memory implementation of the whole API
(plain Node, no npm install). It has realistic semantics — CAS 409 on `expected_status`
mismatch, audit-log filters + pagination, enroll-check 503, CRUD on every entity — and
lets you shape the reported capabilities:

```bash
node scripts/mock-server.mjs                                        # all 33 features supported, port 8765
PORT=8766 node scripts/mock-server.mjs
PORT=8766 MOCK_FEATURES=keys,kms,trust_anchors node scripts/mock-server.mjs  # only these supported; the rest unsupported
PORT=8766 MOCK_DISABLED_FEATURES=audit_log node scripts/mock-server.mjs      # implemented but not enabled here
PORT=8766 MOCK_AUTH=1 node scripts/mock-server.mjs                  # challenges auth elsewhere
PORT=8766 MOCK_ENROLL_BUSY=1 node scripts/mock-server.mjs           # simulate enroll check 503
```

`/info` is always public (capability discovery); every other route requires
`admin:admin` (Basic) or a `Bearer secret` token when `MOCK_AUTH=1`. The UI detects the
public `/info` and validates login via an authenticated probe instead.

> Pick a browser-allowed port: 6000 and 6665–6669 are Chrome/Firefox restricted ports —
> `fetch` to them fails with `ERR_UNSAFE_PORT` / "NetworkError" while curl works fine.

Then set `admin.apiBase` in `static/config.yaml` to `http://localhost:<port>/api/admin/v2`,
run `npm run dev`, and sign in (any user/password, or `admin`/`admin` with `MOCK_AUTH=1`).

## Configuration (`static/config.yaml`)

Runtime configuration is read from a YAML file served from `static/` (so it can be edited
on an existing deployment without rebuilding). Values are parsed and merged over built-in
defaults, so the file may be partial; structured/nested options are supported — anything
that doesn't fit a flat env string belongs here. A missing file just means defaults.

| Key | Default | Meaning |
| --- | --- | --- |
| `admin.apiBase` | `http://localhost:8765/api/admin/v2` | API base URL (fixed — not user-editable on the login screen) |
| `auth.method` | `basic` | Auth method the login screen uses: `basic` (username + password) or `token` (token header) |
| `auth.tokenHeader` | `Authorization` | Token auth header name |
| `auth.tokenPrefix` | `Bearer` | Prefix prepended to the token on `Authorization`; empty = raw token |
| `theme.accent` | `#F59E0B` | Accent color (any CSS color); drives links, active nav, primary buttons, highlights |

```yaml
admin:
  apiBase: http://localhost:8765/api/admin/v2
theme:
  accent: "#F59E0B"   # any CSS color; quote it so YAML doesn't read # as a comment
auth:
  method: basic            # basic | token — fixed by config, not user-selectable
  tokenHeader: Authorization  # header name for token auth
  tokenPrefix: Bearer         # prefix on that header; empty = raw token
```

## Types

`src/lib/api/schema.d.ts` is generated straight from the spec:

```bash
npm run generate:types
```

(`scripts/generate-types.mjs` just runs openapi-typescript against
`../admin-spec/lighthouse-openapi.yaml`.)

## Layout

- `src/lib/api/` — transport (`client.ts`), auth (`auth.svelte.ts`), capability store
  (`info.svelte.ts`), types (`types.ts` + generated `schema.d.ts`).
- `src/lib/features.ts` — the 33-feature → surface map: nav entries and subordinate tabs.
- `src/lib/components/` — DataTable, RecordForm (field-config-driven), StatusBadge,
  FeatureGate, ConfirmAction, Pagination, ApiErrorBanner, JsonBlock, KvTable, JsonDocEditor,
  EligibilityEditor, KmsRotation.
- `src/routes/` — one route per feature group, all gated by the live feature set.
