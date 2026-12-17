# IndustryBridge agent network (T2.1, #23, PLAN.md 8.6)

Our site's agents, published for the [Open Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) (profile 0.3).
Page: https://neohxy.github.io/industrybridge-prototype/agents/ (chat panel; the site is deployed on GitHub Pages). Network URL for other sites: `https://neohxy.github.io/industrybridge-prototype/agents/industrybridge`.

| File | What it is |
| --- | --- |
| `agent-manifest.json` | the site's one network (`industrybridge`, front agent `concierge`), default router, peer policy, limits, actions module |
| `industrybridge.network.json` | data-only Neuro SAN network: `concierge` → `scoper`, `matchmaker` (MCP `ib-match`), `program_scout` (MCP `ib-data`) |
| `links.json` | named peers: `sponsors` → the Sponsor Scout network on a second site (`peers/sponsor-scout/`, M27). The visitor approves the site before it is contacted. |
| `settings.html` | AI model settings (BYOK): use the free site router, or save your own provider key in this browser only |
| `spec-checks.html` | shows the 8.6 spec checks one by one, with the free mock router and test networks in `spec-checks/` |
| `actions.js` | registered site actions (writes): create_challenge_draft, start_challenge_brief, find_candidates, invite_candidates, register_for_program, join_team_forming. Agents only propose them; the runtime shows the arguments and the visitor confirms. They use the visitor's own login, so RLS decides again. |
| `runtime/` | the nsDeploy browser runtime (Apache-2.0, `LICENSE.txt`), plain-JS runtime copied from cognizant-ai-lab/nsdeploy commit b580936. Our changes are marked `IndustryBridge change`: manifest `limits` can lower the composition limits; an MCP descriptor's `tools` list restricts the tools an agent sees; the consent prompt shows the peer's trust card (`opts.trustCheck`) and a red card blocks the contact. |
| `trust-card.js` | trust card (#28, plan 8.7.5): asks MCP `ib-trust` `verify_agent` about a peer network and renders the card (green = same files as pinned, amber = first seen or no answer, red = files changed / not https / refused). No dependencies, reusable on other sites. It checks only what can be checked; it never says an agent is honest. |
| `trust.html` | check any agent network address by hand; samples: Sponsor Scout and the tampered test peer (`peers/tampered-scout/`, red) |
| `test/trust.e2e.mjs` | browser test: red card blocks the peer (no Allow, no request to it), green card inside the normal prompt, trust.html |
| `test/redteam.e2e.mjs` | red team, browser part: the auditor's attacks through the live page; replies checked with `supabase/functions/_shared/leaks.js`. Run by the **Red team** workflow |
| `test/agents.e2e.mjs` | browser test (Playwright): fake router + fake MCP, or `LIVE=1` against the live site |

**Default router, no key needed:** Edge Function `agent-llm` (OpenAI-compatible, `supabase/functions/_shared/agent_llm.ts`).
It sends only to providers that do not train on data (Groq, then Cloudflare), falls back when a model fails, and limits
each visitor (hashed IP) to 150 model calls a day and everyone together to 40 a minute. The page gives the runtime a
fixed public token (`ib-site-default`, not a secret) so it uses that router. A visitor may instead save their own router
and key under AI model settings; that key stays in their browser and never reaches us or a peer.

Test: serve the repo root (`python3 -m http.server 8099`) and run `node agents/test/agents.e2e.mjs`.
