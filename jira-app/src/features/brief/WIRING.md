# Wiring: Scoper + Router ("brief")

From a Jira issue, the AI turns the problem into a structured brief, scores how complete it is, lists the questions
to ask the reporter, and recommends one of three routes (university researcher, solution company, open hackathon)
with a score, reason, rough cost/time and risk for each.

## Files

| File | What |
|---|---|
| `brief.js` | Pure logic (no Forge imports): prompt, tool schema, call to `agent-llm`, validation, readiness score, route pick, ADF comments, Rovo text. |
| `backend.js` | Resolver functions `({ payload, context })` and the Rovo action. Uses `lib/jira.js` (`readIssue`, `addComment`, `addLabel`). |
| `View.jsx` | Default-exported UI Kit component `BriefView` (tabs Brief / Gaps / Route). Imports `invoke` from `@forge/bridge`. |
| `brief.test.mjs` | 8 unit tests, no network. |
| `live-check.mjs` | Live call to the real backend (for GitHub Actions; the container cannot reach supabase.co). |

## Backend path and privacy

- Model call: `POST https://iobdfmahakcpimtktvbv.supabase.co/functions/v1/agent-llm/chat/completions` with the
  publishable key only (`apikey` header), already in the manifest's egress. No new egress.
- `agent-llm` (supabase/functions/_shared/agent_llm.ts) forwards **only to providers that do not train on data**
  (`agentChain()` filters `trainsOnData`; today Groq then Cloudflare), so issue text stays confidential.
- The prompt is the backend's own A1 Scoper + A2 Router prompt (`_shared/agents/bridge.ts`), extended with a 6-item
  completeness checklist and reporter questions. The route pick uses the same rule as the backend (`recommend()`: runner-up shown when within 10 points).
- The model must answer through a forced tool call (`submit_brief`); `brief.js` re-checks every field, clamps scores and
  computes the readiness % itself (stated = 1, unclear = 0.5, over 6 items), so the UI never shows unchecked model output.
- Limits come from `agent-llm`: 150 calls per caller IP a day, 40 a minute overall. A 429/503 shows a clear error.
- Nothing is invented: on any failure the panel shows the error, never a fake brief.

## Resolver keys (add to `src/index.js`)

```js
import { loadBrief, generateBrief, postBrief, applyRoute, scopeIssueAction } from './features/brief/backend.js';

resolver.define('brief.load', loadBrief);         // read only: last saved brief (issue property industrybridge-brief)
resolver.define('brief.generate', generateBrief); // read only: reads the issue, calls the AI router
resolver.define('brief.post', postBrief);         // on click: payload { brief, kind: 'brief' | 'questions' }
resolver.define('brief.route', applyRoute);       // on click: payload { route: 'research' | 'partner' | 'open' }

export { scopeIssueAction };                      // Rovo action function (below)
```

Writes (all `asUser`, all only on a click):
- **Post brief to issue** → comment with the full brief, saves the brief as issue property `industrybridge-brief`
  (other features can read it: `GET /rest/api/3/issue/{key}/properties/industrybridge-brief`), adds label `ib-scoped`.
- **Ask reporter in a comment** → comment with the open questions (numbered). No label.
- **Choose … route** → labels `ib-route-research` / `ib-route-partner` / `ib-route-open`, plus `ib-scoped`.

Issue properties and labels are covered by `write:jira-work` / `read:jira-work`. **No new scopes.**

## UI

Render `BriefView` wherever the integrator puts features (a tab in the main panel, or its own panel):

```jsx
import BriefView from '../features/brief/View.jsx';
// …
<BriefView />
```

It calls `brief.load` on mount, so a saved brief shows at once. It needs `context.extension.issue.key`, so it belongs in
an issue context (`jira:issuePanel` or `jira:issueContext`). Own panel, if wanted:

```yaml
modules:
  jira:issuePanel:
    - key: industrybridge-brief-panel
      resource: main          # or a resource whose entry renders <BriefView />
      resolver:
        function: resolver
      render: native
      title: IndustryBridge brief
      icon: resource:icons;icon.svg
```

## Rovo action (optional)

```yaml
  action:
    - key: scope-issue
      name: Scope issue
      function: scopeIssueAction
      actionVerb: GET
      description: Turns a Jira issue into a structured problem brief, lists what is missing, and recommends a route
        (university researcher, solution company or open hackathon) with reasons. Writes nothing.
      inputs:
        issueKey:
          title: Issue key
          type: string
          required: false
          description: The Jira issue key, e.g. IB-1. Leave empty to use the issue the user is viewing.
  function:
    - key: scopeIssueAction
      handler: index.scopeIssueAction
```

Add `scope-issue` to the agent's `actions` (and to `rovo:mcp` `tools` if wanted). Prompt line for the agent:
"When the user asks to scope an issue, what is missing, or which route to take, call scope-issue and summarise the
brief, the missing questions and the recommended route with its reason. Never invent fields the action did not return."

## Tests

`package.json` runs `test/*.test.mjs` only. Either add `src/features/brief/brief.test.mjs` to the test script
(`node --test test/*.test.mjs src/features/*/*.test.mjs`), or run it directly: `node --test src/features/brief/brief.test.mjs`.

Live check (Actions, where supabase.co is reachable): `node src/features/brief/live-check.mjs`.

## Timing

`agent-llm` usually answers in 3–10 s (Groq). `brief.js` gives up after 22 s with a clear error so the resolver stays
inside Forge's 25 s limit.
