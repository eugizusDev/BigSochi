# ADR-018: Agentic Reading, RSS/JSON Syndication, and Multi-Domain SEO/GEO/AEO Architecture

- **Status**: Accepted
- **Date**: 2026-12-23
- **Domains**: `domavoice.ru`, `app.domavoice.ru`, `pro.domavoice.ru`, `sochi.domavoice.ru`

## Context

BigSochi (`sochi.domavoice.ru`) operates as the Greater Sochi regional tourism and real-estate geo-hub within the four-domain **DomaVoice** ecosystem:

1. `domavoice.ru` — parent brand and voice/AI ecosystem portal.
2. `sochi.domavoice.ru` — BigSochi public regional atlas (elevation-aware route planner, 2,500+ POIs, field journal, 214-ФЗ developments layer, and WebGL flight "Крылья Сочи").
3. `pro.domavoice.ru` — B2B partner & developer portal.
4. `app.domavoice.ru` — authenticated client web application and user session contour.

Search discovery in 2026 spans three distinct consumers with different parsing budgets and ranking signals:

- **Traditional Search Engines (SEO — Yandex & Google)**: index canonical HTML URLs, consolidate domain mirrors via `Host:` and `<link rel="canonical">`, extract Schema.org `@graph` entities (`Organization`, `TouristDestination`, `Article`, `CollectionPage`, `ItemList`, `FAQPage`, `BreadcrumbList`), and penalize duplicate content when raw data mirrors compete with HTML pages.
- **Generative Engines (GEO — ChatGPT Search, Perplexity, Claude, Gemini, Yandex Neuro)**: reward high verifiable fact density (exact WGS-84 coordinates, elevation meters, computed distances, 214-ФЗ escrow flags, open-data provenance) and cross-domain entity authority (`parentOrganization` / `@id` linking).
- **Autonomous AI Agents & Answer Engines (AEO / Agentic Reading)**: fetch `llms.txt`, `llms-full.txt`, RSS/JSON feeds, or send `Accept: text/markdown` to retrieve clean structured Markdown without wasting context tokens on HTML layout, inline RSC scripts, or CSS classes, and synthesize actionable deep-links (`/plan?wp=...&mode=...`) directly in answers.

Furthermore, BigSochi runs on a **hybrid deployment model**: a live Next.js 15 App Router server behind Caddy (VPS) AND a static HTML/RSC + PHP 8.4 snapshot exported by `infra/shared/build.py` for REG.RU shared hosting. Every machine-readable surface must maintain strict parity across both runtimes.

## Decision

### 1. Four-Domain Knowledge Graph & Crawl Isolation

- Define canonical ecosystem constants in `apps/web/lib/ecosystem.ts` and reference manifests in `infra/domains/<domain>/`:
  - `https://domavoice.ru/#organization` is the root `Organization` (`DomaVoice`).
  - `https://sochi.domavoice.ru/#organization` (`BigSochi`) declares `parentOrganization: { "@id": "https://domavoice.ru/#organization" }` and binds every page to `https://sochi.domavoice.ru/#destination` (`TouristDestination`: Большой Сочи, bbox `43.3 38.9 44.1 40.4`).
  - `https://pro.domavoice.ru/#portal` (`DomaVoice Pro`) allows public B2B landing indexing while enforcing `Disallow` + `X-Robots-Tag: noindex, nofollow` on `/cabinet/*`, `/auth/*`, `/billing/*`, and `/api/*`. It is cross-referenced as `maintainer` on the `/developments` real-estate dataset.
  - `https://app.domavoice.ru` (`DomaVoice App`) enforces `Disallow: /` and `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet` across user sessions (152-ФЗ privacy boundary), exposing only `/llms.txt` to route AI agents to the public knowledge hubs (`domavoice.ru` and `sochi.domavoice.ru`).

### 2. Agentic Reading: Markdown Twins (`*.md`) & RFC 9110 Content Negotiation

- Every public indexable surface on `sochi.domavoice.ru` has a deterministic Markdown twin with YAML frontmatter:
  - `/` ↔ `/index.md`
  - `/plan` ↔ `/plan.md` (documents the `?wp=<lat>,<lng>_...&mode=<foot|bike|car>` URL state grammar so agents can construct working route links autonomously)
  - `/routes` ↔ `/routes.md` (includes GraphHopper-computed distance, ascent/descent, duration, and waypoint coordinates)
  - `/places` ↔ `/places.md` and `/places/<category>` ↔ `/places/<category>.md` (GPS coordinates + elevation meters)
  - `/developments` ↔ `/developments.md` (prices in RUB, legal property type, readiness, 214-ФЗ escrow flag, geo precision)
  - `/blog` ↔ `/blog.md` and `/blog/<slug>` ↔ `/blog/<slug>.md` (full text with resolved POI stop coordinates and elevations)
  - `/features` ↔ `/features.md` (capabilities, open-data licenses, and verbatim AEO FAQ)
- **Strict `Accept` Negotiation (`prefersMarkdown`)**: Both Next.js `middleware.ts` and REG.RU `infra/shared/public/index.php` serve the Markdown twin directly on the canonical path when `Accept` explicitly lists `text/markdown` or `text/x-markdown` with `q > 0` and strictly higher priority than `text/html` (never matching browser `*/*` wildcards or Next.js `RSC: 1` requests).
- **Discovery Headers**: Public HTML responses emit `Vary: Accept` and RFC 8288 `Link` headers advertising the page's `.md` twin, `/llms.txt`, `/llms-full.txt`, `/feed.xml`, and `/feed.json`, mirrored by `<link rel="alternate">` tags in `<head>` via `publicPageAlternates()`.

### 3. Canonical Deduplication (`X-Robots-Tag: noindex, follow` on Machine Views)

- All Markdown twins (`*.md`), `/llms.txt`, `/llms-full.txt`, `/feed.xml`, and `/feed.json` return:
  - `X-Robots-Tag: noindex, follow`
  - `Link: <https://sochi.domavoice.ru/...>; rel="canonical"; type="text/html"`
- This prevents Yandex and Google from indexing raw `.md` or `.xml` files in place of rich HTML pages while keeping all machine endpoints open in `robots.txt` for AI retrieval and feed readers.

### 4. Dual Syndication Feeds (`/feed.xml` & `/feed.json`)

- Serve full-content syndication from one shared loader (`apps/web/lib/machine/feedLoader.ts`):
  - **RSS 2.0 (`/feed.xml`, with `/rss.xml` → 308 `/feed.xml`)**: full semantic HTML in `<content:encoded>` including resolved stop coordinates and planner links, plus valid Media RSS (`<media:content>`) cover imagery.
  - **JSON Feed 1.1 (`/feed.json`)**: includes both `content_html` and Markdown `content_text`, plus a spec-compliant `_bigsochi` extension carrying `markdown_url`, `planner_url`, and `reading_minutes`.

### 5. AEO & GEO Structured Data Completeness

- Explicit `robots.txt` opt-in for `Yandex`, `Googlebot`, `OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `ClaudeBot`, `Claude-SearchBot`, `PerplexityBot`, `Google-Extended`, `Applebot-Extended`, and `DuckAssistBot`.
- Single-source AEO FAQ (`apps/web/lib/faqContent.ts`) rendered visibly on `/features` and emitted 1:1 as Schema.org `FAQPage` + `SpeakableSpecification`.
- Every public route (`/`, `/plan`, `/routes`, `/places`, `/places/[category]`, `/developments`, `/blog`, `/blog/[slug]`, `/features`) emits a complete Schema.org `@graph` with `BreadcrumbList` and factual geo/telemetry attributes (`GeoCoordinates`, `elevation`, `TouristTrip` metrics, `ApartmentComplex` 214-ФЗ & RUB `AggregateOffer`, Article `mentions` `Place` nodes).

### 6. Hybrid Runtime Parity

- `infra/shared/build.py` snapshots `pages/<name>.md` alongside `.html` and `.rsc`, plus root `llms.txt`, `.well-known/llms.txt`, `llms-full.txt`, `feed.xml`, `feed.json`, and `robots.txt`.
- `infra/shared/public/index.php` and `.htaccess` mirror Next.js `middleware.ts` behavior (Russian `/places/<alias>` 308 redirects, `.md` twin routing, `Accept: text/markdown` negotiation, `Vary` and `Link` headers).

## Consequences

- AI agents can discover the entire Greater Sochi knowledge base in 1–2 HTTP requests (`/llms.txt` → `<page>.md` or `/llms-full.txt`) and generate valid interactive `/plan?wp=...` route links for users.
- Zero duplicate-content risk in Yandex/Google SERPs thanks to `X-Robots-Tag: noindex, follow` + canonical `Link` headers on all non-HTML representations.
- Adding a new public route pattern requires registering it in `matchPublicHtmlRoute` (`negotiation.ts`), `renderMarkdownTwinBySegments` (`pageMarkdown.ts`), and the route regex in `infra/shared/public/index.php`.
