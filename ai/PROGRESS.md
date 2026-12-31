# Progress

2026-12-30 — Agents that were missing or partial (`feat/agentes-completos`), no schema change:
- Trend + Competitor agents: on-request web search through Claude (`askClaudeWeb` in `src/lib/ai/ask.ts`, `src/lib/scan/`,
  `POST /api/ai/scan`, `/dashboard/tendencias` and each competitor's card). A finding is kept only if its URL came back from
  the search. Max 3 searches per run, 10 runs per day per store; Anthropic bills web searches on top of tokens. Web search
  must be allowed in the Anthropic Console.
- Social, Email and UGC drafts (`src/lib/content/drafts.ts`, `POST /api/ai/drafts`, `/dashboard/contenido`). Copy only:
  nothing is posted or sent. A number that is not on the product page rejects the draft (camera
  directions in a video script are exempt); the reason is saved as `rejected` in the `AuditLog` row.
- Ad Creative: PNG ads from the product photo and a saved idea (`GET /api/creative/image`, `next/og`, no paid service).
- Supplier Scoring (`src/lib/suppliers/scoring.ts`) and Cash Flow (`src/lib/finance/cash-flow.ts`, balance typed by hand).
- Drafts, scans and cash balances live in `AuditLog` (`draft.requested`, `scan.requested`, `cash.updated`).

2026-12-26 — The business day now runs midnight to midnight Dominican time everywhere (`src/lib/day.ts`: `dayKey`,
`calendarDay`, `dayStart`); it used to close at 00:00 UTC (8 PM), so evening sales counted on the next day. Day columns
(`DailyFinancialMetric`, `MetaSpendDaily`, `AdSpendDaily`) are calendar days; order times are instants. The nightly close
also rewrites existing rows of the last 15 days so a moved sale is never counted twice. No schema change.

2026-12-26 — Customer email is live on `mail.premothemovie.com` (Resend; `EMAIL_FROM`, `SUPPORT_INBOUND_DOMAIN`,
`RESEND_WEBHOOK_SECRET` set in Vercel Prod). Support replies show the store's name as sender (`withSenderName` in
`src/lib/email.ts`), drafts are signed in the customer's language, and an email answer to a contact-page message
continues the same ticket. No schema change.

2026-12-26 — Shopify completeness check (`src/lib/shopify/verify-orders.ts`): the nightly job compares the last 55 days
of orders with Shopify's own count, records it in `AuditLog` (`shopify.orders_checked`, shown in Activity) and refetches
all orders when some are missing or were saved without a fulfillment status. A customer field the app may not read no
longer stops the sync (`onlyHiddenFields` in `src/lib/shopify/client.ts`). No schema or scope change.

2026-12-25 — Positioning agent (`/dashboard/posicionamiento`, `POST /api/ai/positioning`): one Claude call per product on
request, audience/difference/message, quotes checked against the product page and unbacked numbers rejected. Saved in
`AuditLog` (`positioning.requested`), which is also the quota (5/min, 50/day per store). No schema change.

2026-12-25 — Returns agent (`/dashboard/devoluciones`): refunds on the last 90 days of orders by product and variant.
Read-only, no Claude calls, no schema change. Logic in `src/lib/returns/`.

2026-12-25 — Payment fees are only estimated on orders a processor charged: cash, Zelle, Cash App and other manual
payments carry none (`paidByHand` in `src/lib/finance/daily.ts`). No schema change.

2026-12-25 — Architecture page labels now come from the store's real connections (`src/lib/architecture.ts`), no
longer fixed text: live / connect (with what is missing) / partial / not built / soon. No schema change.

2026-12-25 — `listar_productos` no longer stops at 10 variants per product: it returns all that fit the tool-result
limit, the real matching totals, and says when the list is partial. No schema or permission change.

2026-12-25 — Finance has a 7/30/60-day selector (default 30) and reads the period straight from orders; units count
every order line. No schema change.

2026-12-24 — Legacy Shopify tokens migrate themselves: the nightly job exchanges a non-expiring offline token for an
expiring pair (token exchange, no user session; `migrateLegacyToken` in `src/lib/shopify/token.ts`). No schema change.

2026-12-24 — Ported PR #29 onto master (with i18n): morning brief now covers support drafts, conversion, ad spend by
channel and voice of customer; Cerebro counts support, reviews, competitors and other channels; a skipped nightly run
shows after 26 h; WhatsApp token fields no longer trigger password managers. No schema change.

2026-12-24 — Operator write actions, approval-gated: `src/lib/agents/write-tools.ts` (campaign pause/activate/budget,
variant cost, price as a recorded decision, CJ supplier link). New executors `campaign_pause`, `cost_update`,
`supplier_add` in `src/lib/approval/decide.ts`. No schema change. Inventory adjustments and supplier orders are not built.

2026-12-23 — i18n: the Orchestrator home page follows the chosen language.

2026-12-23 — i18n: Brain, Activity, Brief and Architecture follow the chosen language. The nightly notification and
email keep Spanish (no per-user language stored).

2026-12-23 — i18n: Creative Studio, Finance, the approval queue and the status bar follow the chosen language.
Text stored in the database (approval titles, ideas) is not translated.

2026-12-23 — i18n: Support inbox and Voice of customer follow the chosen language. AI-written text and API errors are not translated.

2026-12-23 — i18n: Conversion (including the rule findings) and Competitors follow the chosen language.

2026-12-23 — i18n: Channels (`/dashboard/canales`) and product costs (`/dashboard/products/costos`) now follow the
chosen language. API error messages are still Spanish.

2026-12-23 — Demand (`/dashboard/demanda`), Retention (`/dashboard/retencion`), QC + Negotiation
(`/dashboard/proveedores`): rule-based, read-only, drafts only (nothing is sent). No schema change.

2026-12-23 — Offer Builder (`/dashboard/ofertas`) and SEO + UX agents (`/dashboard/seo`): rule-based, read-only,
no Claude calls, no schema change. Logic in `src/lib/offers/` and `src/lib/storefront/`.

2026-12-23 — Riesgo y Cumplimiento: `/dashboard/riesgo` (fraud signals on 90 days of orders, wording checks on the
catalog, chargeback evidence text per order; read-only, no schema change). Logic in `src/lib/risk/`, tests in
`tests/risk.test.ts`. No dispute sync: that needs a Shopify disputes scope.


## Completed

All 19 build phases + agent integration framework (detail per phase: `docs/ROADMAP.md`).

| Area | What exists (VERIFIED in code) |
|---|---|
| Foundation | Next.js 16 app, design system, 40 SQL migrations, RLS on all tenant tables, demo seed |
| Auth & tenancy | Supabase Auth, multi-tenant per user, roles owner/manager/employee, invitations by token |
| Product Management | Shopify OAuth, product catalog sync, variant tracking, bulk operations |
| Storefront | Website dashboard, live store widget, product display, inventory management |
| Admin | Super-admin panel, business suspension/reactivation, audit logs, health monitoring |
| CRM | Contacts, lead scoring, tags, notes, follow-ups, customer history |
| Inbox | 3-column real-time inbox, customer message thread, admin takeover, manual replies |
| Meta Ads | Campaign creation/editing, budget management, audience targeting, performance tracking, pixel integration |
| Shopify Integration | OAuth flow, product/order sync, webhook handling, order tracking in EcomOS |
| Analytics | Revenue by date, profit analysis, product performance, customer cohorts, store summary KPIs |
| AI & Automation | Chat orchestrator, guardrails, knowledge base, product copy generation, campaign recommendations |
| Alerts | Revenue thresholds, low inventory, campaign performance alerts, email notifications |
| Dashboard | Custom dashboard builder, metric widgets, real-time data, export functionality |
| Deployments | Vercel (Hobby plan, daily cron), migrations on Supabase, CI workflow, health checks |
| Agent Framework | Runable AI integration (documented), webhook routes, execution tracking, draft/published configs |
| EcomOS Operator | Authenticated chat at `/dashboard/agents` + `POST /api/agents/chat`: bounded Anthropic tool-use loop, 7 read-only store-scoped tools, permission registry, per-store chat quota. Read-only; no write tools. |

## In Progress

Runable API integration (agent execution layer):
- Webhook authentication and processing
- Agent execution logging and metrics
- Draft/published config state management
- Agent approval workflows for high-cost decisions

## Pending

1. Runable API key setup (Vercel Production)
2. Webhook endpoint configuration in Runable dashboard
3. First autonomous agent deployment (Campaign Manager)
4. Performance analytics for agent execution
5. Multi-channel campaign support (beyond Meta)
6. Agent training examples and knowledge base
7. Predictive ROI forecasting

## Known Issues

- Hobby plan: Vercel cron runs daily (6-hour batches necessary for agent tasks)
- Agent dashboard awaiting Runable webhook integration (components ready, API pending)
- No approval queue yet for high-budget decisions (manual review required)

## Last Updated
2026-12-18 (r) — WhatsApp channel for the support agent (Cloud API). Migration `20261218030000_support_whatsapp`:
`SupportTicket.customerPhone` (customerEmail now nullable) + `WhatsAppChannel` (one per store, token encrypted via
`src/lib/crypto.ts`). Webhook `/api/support/inbound/whatsapp`: GET verify with `WHATSAPP_VERIFY_TOKEN`, POST signed with
`META_APP_SECRET` (X-Hub-Signature-256), store found by phone_number_id, fed to the same `ingestInbound` (one open
thread per customer, chat-style drafts). Send enforces Meta's 24 h window (no template sending yet). Connect/disconnect
at `/api/support/whatsapp` (store:connect; token verified against Graph before saving). Order lookup now also matches
the customer by phone (Shopify customer sync pulls `phone`; needs protected-data approval). Tests: whatsapp.

2026-12-18 (q) — Voice of Customer, Conversion agent, ad channels, competitors (one PR). Migration
`20261218020000_voice_channels_competitors` adds `CustomerReview`, `VoiceInsight`, `AdSpendDaily`, `Competitor`,
`CompetitorAd` (RLS on, no policies). Voz del cliente: CSV review import (`src/lib/voice/reviews.ts`, no emails stored,
dedupe by store+source+id/hash) + Claude theme/hook analysis over reviews and support messages with quotes verified
verbatim (`src/lib/voice/analyze.ts`). `/dashboard/conversion`: rule-based CRO checks (`src/lib/cro/checks.ts`) on
description, media, SEO, stock, margin, compare-at, 30-day sales; product sync now also pulls handle, descriptionHtml,
seo, mediaCount, compareAtPrice into `raw` (existing products need one full product re-sync). `/dashboard/canales`:
TikTok/Google/other spend by hand or CSV (`src/lib/finance/ad-spend.ts`); `loadAdSpend` (`load-ad-spend.ts`) feeds
overview, Finanzas and the brief P&L with all channels; Spend Guard and spend anomalies stay Meta-only. Competitors:
real tracker with public Ad Library / Google Transparency links (Meta's API only covers EU-delivered commercial ads),
saved ads, days running, Claude angle classification (`src/lib/competitors/links.ts`). Cerebro: CRO module live.
Tests: cro, voice, support.

2026-12-18 (p) — Customer Service Agent, email first, draft mode. New tables `SupportTicket` + `SupportMessage`
(migration `20261218010000_support_inbox`, RLS on with no policies like other tenant tables). Channel-agnostic core
`src/lib/support/ingest.ts` (`ingestInbound`): rule-based intent (`classify.ts`), store-scoped order lookup that only
shares status/tracking when the sender's email matches the order's customer (`lookup.ts`/`facts.ts`), Claude draft that
may not promise refunds/returns/cancellations (`draft.ts`, fallback text without a key). Refund/return/cancel/address/
complaint open a `support_escalation` ApprovalAction (no executor) and notify approvers. Inbound: `POST
/api/support/inbound/resend` (svix signature via `signature.ts`, body fetched from Resend's receiving API, store from
`soporte-<storeId>@SUPPORT_INBOUND_DOMAIN`). Send/discard/close routes require approvals:decide; send claims the draft
first (no double send). `/dashboard/soporte` inbox with a simulated-email test (channel "test", never emailed). Needs
env `SUPPORT_INBOUND_DOMAIN` + `RESEND_WEBHOOK_SECRET`. Tests: `tests/support.test.ts`.

2026-12-18 (o) — Spend Guard cap: `Store.dailyAdSpendCap` (migration `20261218000000_store_daily_ad_spend_cap`, applied via
Supabase). Set on Finanzas (`SpendCapForm` → `POST /api/stores/spend-cap`, campaigns:manage, audited). Nightly
`runSpendGuard` (`src/lib/risk/`): alert `anomaly.detected` type over_cap when yesterday's Meta spend exceeds the cap,
and proportional `budget_update` approvals (createdBy system:spend-guard) when active single-ad-set budgets sum above
it. The budget recommender no longer proposes increases that would break the cap. Nothing is cut without approval.

2026-12-18 (n) — Risk + Intelligence (no schema change): nightly `runAnomalyChecks` (`src/lib/intelligence/`) compares
yesterday with the previous 7-day average — sales drop / no sales, refund spike, ad-spend spike, spend with no sales,
plus a positive sales spike — and writes `anomaly.detected` (one per type per day; read-only, never pauses anything).
Alerts surface in Actividad (Spend Guard / Anomaly Agent), the morning brief (as problems) and El Cerebro's Alert Inbox.
Finanzas shows a 14-day projection from the last 14 complete days (`src/lib/finance/projection.ts`), hidden when fewer
than 3 days had sales. Not built yet: a per-store daily ad-spend cap (needs a Store column — ask first).

2026-12-18 (m) — No more invented numbers on module pages: `LiveTicker` is now an async server component reading the
store's real state (Shopify status + missing permissions, active Meta campaigns, pending approvals, open exceptions,
7:00 job health) via `src/lib/live-status.ts` (tested). `/dashboard/operations` reads real orders/supplier
orders/exceptions for the RD day with a 7-day fallback timeline (`src/lib/operations-day.ts`, tested); customer support
automation is shown as not built yet. Competitors and Voz del cliente keep sample content with an explicit banner.

2026-12-18 (l) — Costs: product sync reads Shopify `inventoryItem.unitCost` ("Cost per item") and fills a variant's cost
only when EcomOS has none (never overwrites a manual cost). New bulk editor `/dashboard/products/costos` (missing-cost
filter, per-product "same cost for all", live margin) saving through `POST /api/variants/cost/bulk` (products:manage,
store-owned variants only, max 500, validated by `src/lib/variant-costs.ts`, tested). Setup checklist and Products
header link to it. SHOPIFY_API_KEY could not be restored from Vercel history (it keeps no old values).

2026-12-17 (k) — Sync survives missing Shopify permissions: `syncStoreDetailed` skips a resource Shopify denies
(ACCESS_DENIED / "not approved to access", e.g. protected customer data not yet approved) and continues; the handler
keeps the store connected and logs `shopify.access_denied` at most once a day (shown in Actividad / brief). When
customers arrive for the first time, previously synced orders are re-fetched once to link them. 30 Deep's protected
customer data request is pending the owner's Shopify account verification.

2026-12-17 (j) — Shopify expiring offline tokens. Shopify rejects non-expiring tokens for apps created on/after
2026-12-01 (and for public apps from 2027). OAuth now sends `expiring=1`; Store gained `refreshTokenEncrypted`,
`accessTokenExpiresAt`, `refreshTokenExpiresAt` (migration `20261217000000_shopify_expiring_tokens`, applied to the
Supabase DB via its migration history like earlier ones). `src/lib/shopify/token.ts#getStoreAccessToken` is the only
way to get a Shopify token: it refreshes within 5 min of expiry and saves the new pair. Sync, nightly webhooks, the CJ
address lookup and product-copy publish use it (publish previously sent the ENCRYPTED token — fixed). Legacy
non-expiring tokens (fe-multi-store-dev) keep working until migrated. 30 Deep (0c57uv-pt) now uses the first private
slot SHOPIFY_ALT_* (the old holder ffn9tx-ff was never connected). SHOPIFY_API_KEY (main app) was overwritten in Vercel
on 2026-12-17 and must be restored from Vercel history / the main app's Client ID.

2026-12-17 (i) — Several private Shopify apps: `appForShop` / `webhookSecrets` now read SHOPIFY_ALT_* and SHOPIFY_ALT2_* …
SHOPIFY_ALT9_* (each with _API_KEY, _API_SECRET, _SHOPS); tests in `tests/shopify-apps.test.ts`. The first slot is used
by another store; 30 Deep Society (0c57uv-pt.myshopify.com) uses SHOPIFY_ALT2_* with the "EcomOS" app in the
30 Deep Society Dev Dashboard org (app URL ecomos-omega, redirect /api/shopify/callback, legacy install flow).

2026-12-26 (b) — Purchasing & shipping without CJ: `/dashboard/compras`, `src/lib/purchasing/`, `/api/purchasing/*`. New tables
`Vendor`, `PurchaseOrder`, `PurchaseOrderItem`, `OrderDispatch` (migration `20261226000000_purchasing`, additive, RLS on with no
policies). `scripts/apply-release-sql.mjs` applies it in the production build, before the code that needs it goes live: Brain, Operations, the support order lookup and `/dashboard/compras` read these tables.
Shipping state = Shopify `displayFulfillmentStatus`/`cancelledAt` (now synced into `Order.raw`) + `OrderDispatch` + CJ. EcomOS
never writes Shopify stock or fulfilment. Variant cost only changes on arrival when the user ticks it. Note: replaying
`prisma/migrations` on an empty DB does not rebuild the full schema (some tables, e.g. CreativeIdea, were created outside it).

2026-12-26 — Audit fixes (PRs #53–#56 + this one). Every screen that shows profit reads `loadPeriodMetrics` (orders +
current costs); `DailyFinancialMetric` is only for anomaly alerts, the Meta rollup and the Brain's day count. Order Hub uses
`order.name`, RD time and `orderProfit` (null = cost missing). Nightly status lives in `src/lib/jobs/nightly-status.ts`
(`issues`: token/sync/job). Next 16.4.6. Conversion checks real selling price vs list and cost; Demand flags variants about
to sell out; SEO groups storewide notices. One-shot Claude calls go through `askClaude`/`readJson` (`src/lib/ai/ask.ts`):
thinking disabled, text read by block type, JSON tolerated with prose around it. Creative ideas use the product page and
reviews (`src/lib/ai/creative-brief.ts`) and drop ideas with unbacked numbers or quotes. No migrations.

2026-12-17 (h) — Profit closes without Meta: `src/lib/finance/order-days.ts` (`rollupOrderDays`, called by `runDaily()` for
every connected store) upserts DailyFinancialMetric for every UTC day with orders in the last 14 days. The Meta rollup
now uses the same `upsertDailyMetric`, so both paths compute identically; ad spend is still subtracted separately from
MetaSpendDaily. Fixes the gap noted in (f).

2026-12-17 (g) — Cron moved to `0 11 * * *` (11:00 UTC = 07:00 RD) so the morning brief lands at 7 AM; the store sync
now also runs at 7 AM RD.

2026-12-17 (f) — Morning brief: `/dashboard/brief` (yesterday's sales from orders, 7-day net profit when metric rows
exist, problems from the last 24 h via `describeActivity`, open exceptions, pending approvals via `ApprovalQueue`).
`runDaily()` ends with `sendDailyBriefs()` (`src/lib/brief/`): one notification + email per approver per store, skipped
when the store is quiet. `NotificationService.notify` gained an optional `link` (stored + email button), escapes
title/message in the email, and only skips a type when its preference column is explicitly false (new type
`daily_brief`). Known gap: DailyFinancialMetric rows are only written for days with Meta spend (`src/lib/meta/rollup.ts`),
so stores without Meta show sales but no closed profit. Cron is 06:00 UTC (02:00 RD), so the brief lands ~2 AM.

2026-12-17 (e) — `/dashboard/cerebro` on real state: connections (Shopify via count, never selecting the token; Meta;
CJ; AI key presence), nightly job health, pending approvals, open fulfillment exceptions, and per-module live/setup/soon
with a reason (`src/lib/brain.ts`, tested in `tests/brain.test.ts`). `runDaily()` now writes one `nightly.completed`
AuditLog row per store (`storeOk`, `jobFailed`), shown in Actividad. SampleBadge removed: no sample pages remain
except `/dashboard/voz-del-cliente`.

2026-12-17 (d) — `/dashboard/estudio-creativo` on real data: lists CreativeIdea rows (30 days), generates via the existing
`/api/ai/creative/concepts` (ai:generate + "ideas" quota), and `POST /api/creative/submit` turns an idea into a
`creative_approval` ApprovalAction (no executor: approving records the decision only, nothing goes to Meta; one
approval per idea; audited as `creative.submitted`). ApprovalCenter hides confidence for creative_approval
(confidenceScore stored as 0, not a forecast). Removed GreenLightQueue. No reviews table exists, so hooks come from
product title/description only — the page says so.

2026-12-17 (c) — Overview P&L fixed: revenue, costs and Meta spend now share one 7-day window via `buildPeriodPnl`
(card relabelled "P&L · últimos 7 días"). `/dashboard/actividad` reads real `AuditLog` rows for the store (7 days,
RD time, module filter via `?modulo=`), mapped by `src/lib/activity.ts` from known safe metadata fields only
(tested in `tests/activity.test.ts`; never shows raw metadata or invitation emails).

2026-12-17 (b) — `/dashboard/finanzas` now reads real data: 7-day P&L from DailyFinancialMetric + MetaSpendDaily over the
SAME window (`src/lib/finance/period-pnl.ts`, tested in `tests/period-pnl.test.ts`), gross margin per product from
OrderLineItem × variant cost (flags missing costs), and pending ApprovalAction rows decided through
`/api/approvals/decide` via the new `ApprovalQueue` client component (per-item confirm, no approve-all, honours
`approvals:decide`). 
2026-12-17 — Missing ReStructure modules added as reviewable screens (sample data, labelled "Datos de ejemplo"):
`/dashboard/cerebro` (Brain command center: 4 brain agents, 12-module agent graph, end-to-end daily process),
`/dashboard/estudio-creativo` (voice of customer → hooks → angles → UGC scripts → variations → green-light queue),
`/dashboard/finanzas` (one-page daily P&L, true margin per SKU, 14-day cash, approve-next-actions),
`/dashboard/actividad` (Data & Observability + agent activity log). New client component `GreenLightQueue`
(local state only, not yet wired to /api/approvals). No schema change.

2026-10-16 — EcomOS Operator conversational agent (Product Scout) added: read-only tool layer,
bounded Claude tool-use loop, chat UI with source labels and data-processing notice. No migration.

2026-10-01 — Agent configuration added to AGENTS.md; Runable orchestration framework documented; GitHub updated.

## Orquestador sin datos de muestra

- "Qué hacer ahora" lee las `ApprovalAction` pendientes; "Actividad reciente" lee `AuditLog`.
- Se quitó el contador fijo "12 agentes en línea" del menú.

## Enlaces e inventario

- Variantes sin seguimiento de inventario en Shopify ya no guardan nivel (no salen como agotadas).
- Se quitó el enlace a `/dashboard/analytics` (la página no existe).
