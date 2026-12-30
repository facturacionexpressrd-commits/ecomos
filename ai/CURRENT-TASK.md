# Current Task

## Objective
Support autonomous agent orchestration for Meta Ads campaign management in EcomOS while maintaining multi-tenant isolation and data security.

## Update 2026-10-01 (Agent Configuration)
- AGENTS.md: Defines 5 autonomous agents (Campaign Manager, Budget Optimizer, Performance Monitor, Copy Generator, Audience Targeting)
- Framework: Runable AI orchestration via `/api/runable/*` webhooks + Vercel cron
- State: Published configs immutable during execution; draft configs for staging
- GitHub: Committed and pushed agent configuration to `facturacionexpressrd-commits/ecomos`

## Update 2026-10-16 (EcomOS Operator conversational agent)
- `/dashboard/agents` is now a real authenticated chat against `POST /api/agents/chat`, not a preview.
- Agent loop runs locally on the repo's existing Claude provider (`CLAUDE_MODEL`, raw fetch to Anthropic).
  Runable stays separate and untouched.
- 7 read-only, store-scoped tools in `src/lib/agents/tools.ts`; permission registry in
  `src/lib/agents/permissions.ts` (PermissionLevel union copied from the AISETTINGS `ecomos_operator`
  preset, not installed — that package is unpublished).
- Bounded tool-use loop: 5 rounds, 8 tool calls, 1600 output tokens, 6000 chars per tool result.
- Quota: `agentChatQuotaExceeded` counts `AuditLog` rows with action `agent.chat` (10/min, 200/day per
  store). Deliberately NOT the `copy`/`ideas` quotas — those count rows a chat turn never writes.
- No schema change, no migration. Write capabilities are declared `available: false` and labelled
  unavailable in the UI rather than simulated.
- Needs `ANTHROPIC_API_KEY` in the Vercel preview environment to answer; without it the endpoint
  returns 503 with a clear message.

## Update 2026-12-17 (ReStructure process screens)
- Branch `feat/restructure-missing-modules`: Brain, Creative Studio, Finance and Agent Activity pages + nav.
- Done: Finanzas on real data + real approval decisions (PR #12).
- Done: overview P&L window fix; Actividad from AuditLog.
- Done: Creative Studio on real CreativeIdea rows + human-submitted creative approvals.
- Done: Cerebro on real state; nightly job logs `nightly.completed`.
- Done: morning brief page + nightly send.
- Done: DailyFinancialMetric for days with orders but no Meta spend.
- Done: expiring Shopify tokens; 30 Deep connects through SHOPIFY_ALT_*.
- Open: restore SHOPIFY_API_KEY (main app) in Vercel; migrate fe-multi-store-dev's non-expiring token before public
  apps lose them (installs blocked 2027-01-01, API rejected 2027-04-01); ranser Vercel invoice overdue.
- Still sample: `/dashboard/voz-del-cliente` (no reviews table). 30 Deep Society (0c57uv-pt.myshopify.com) can't
  install the main Shopify app; needs a custom-distribution app + SHOPIFY_ALT_* env (only one alt app supported today). Next candidates: 7:00 brief job,
  a reviews source (Judge.me / Shopify) to feed hooks.

## Update 2026-12-26 (audit fixes)
- Done: one profit source, Order Hub, nightly failure reporting, security patches, analysis checks, creative ideas fix.
- Pending release: merge `feat/compras`; its production build applies `20261226000000_purchasing`.
- Open (owner): Shopify rejected an app client secret on 2026-12-25 (fix in Vercel); connect Meta; Resend domain; costs for
  13 variants; import reviews. 4 high npm alerts need Prisma 8.

## Update 2026-12-30 (agents)
- Branch `feat/agentes-completos`: see PROGRESS. Owner's order: every agent working first, external accounts after.
- Still partial: Pricing (needs Shopify `write_products` and an executor), Social (no publishing), Email (no campaign
  sending: needs marketing consent from Shopify and an unsubscribe list), UGC (script only).
- Still "soon": TikTok Ads and Google Ads (developer accounts), A/B Testing, P3 and Kreipt (no definition in the repo).

## Current State (verified 2026-10-01)
- Deployed: https://ecomos-omega.vercel.app, `/api/health` → 200
- Agent Dashboard: `/components/agents/agents-dashboard.tsx` ready (awaiting Runable webhook integration)
- Database: All 40 migrations applied in production
- Runable Integration: Documented in `RUNABLE_AI_INTEGRATION.md`, awaiting API key setup

## Relevant Files
`AGENTS.md` · `RUNABLE_AI_INTEGRATION.md` · `docs/DEPLOY.md` · `src/app/api/runable/route.ts`

## Next Steps (human steps marked H)
1. **H** Set `RUNABLE_API_KEY` and `RUNABLE_WEBHOOK_SECRET` in Vercel Production environment
2. **H** Configure Runable webhook in Runable dashboard pointing to `/api/runable/webhook`
3. Verify agent dashboard loads with sample agents
4. Create first autonomous campaign manager agent in Runable with test configuration
5. Monitor agent execution logs in `/api/health` metrics
6. Implement agent approval workflow for high-cost budget changes
7. Add agent performance analytics to dashboard

## Constraints
- Do not edit migrations (0001–0040). Add new numbered files.
- Agent configs must respect multi-tenant isolation (RLS enforced on `ai_agents` table)
- Runable API credentials stored encrypted in Supabase
- Published configs are immutable; only draft configs can be modified

## Update 2026-12-18 (Customer Service Agent)
- Branch `feat/soporte`: email support agent in draft mode (see PROGRESS (p)). Nothing is sent without a human click.
- To go live: apply migration `20261218010000_support_inbox`; in Resend get the receiving domain, add an
  `email.received` webhook to `/api/support/inbound/resend`; set `SUPPORT_INBOUND_DOMAIN` and `RESEND_WEBHOOK_SECRET`
  in Vercel; the store forwards its support mailbox to `soporte-<storeId>@<domain>`.
- Next: WhatsApp channel into the same `ingestInbound`; brief/Cerebro counts of pending drafts.

## Update 2026-12-18 (Voz del cliente, CRO, canales, competidores)
- Branch `feat/voz-cro-canales-competencia` (see PROGRESS (q)). Apply migration `20261218020000_voice_channels_competitors`
  before merge; after merge force one full product re-sync (null `productsSyncedAt`) so CRO gets descriptions/photos.
- Next: WhatsApp support channel; TikTok/Google spend via API once the user has developer access.

## Update 2026-12-18 (WhatsApp support channel)
- Branch `feat/soporte-whatsapp` (PROGRESS (r)). To go live: apply migration; set `WHATSAPP_VERIFY_TOKEN` in Vercel;
  add WhatsApp to the EcomOS Meta app, point its webhook at `/api/support/inbound/whatsapp`, subscribe to `messages`;
  connect the number in the Support inbox with Phone number ID + permanent system-user token.
- Not built: template messages (replies after 24 h).

## Update 2026-12-26 (Shopify data)
- Branch `feat/shopify-completo`: nightly order count check, refetch of incomplete orders, tolerant customer fields.
- Not included: orders older than 60 days (needs the `read_all_orders` scope and reconnecting the store) and Meta sales
  attribution (store revenue is still split evenly across campaigns in `src/app/api/campaigns/list/route.ts`).
