# Program designer: wiring

A Jira issue becomes a full student hackathon plan (name, tagline, tracks, problem statement, deliverables,
week-by-week timeline, judging rubric, prize suggestion), grounded in real past Malaysian hackathons from the
IndustryBridge library. On a click it is saved to Jira as a comment or as a new linked issue.

## Files

| File | What |
| --- | --- |
| `lib.js` | Pure logic, no Forge imports: calls to `agent-llm` and `ib-data`, the four designer agents, fact checks, the ADF document. The panel also imports `planAdf` from here for its "Jira preview" tab. |
| `backend.js` | Resolver functions `({ payload, context })` and the Rovo action function. Imports `addComment`, `addLabel` from `../../lib/jira.js` (the integrator's shared helper). |
| `View.jsx` | Default-exported UI Kit component `ProgramDesigner`. |
| `programs.test.mjs` | `node --test src/features/programs/*.test.mjs` (no network). Add the glob to `npm test` if you like. |
| `live-check.mjs` | One real run against the backend, no Jira: `node src/features/programs/live-check.mjs`. |

## Resolver keys (index.js)

```js
import { programsDesign, programsDetail, programsSaveComment, programsCreateIssue, designHackathonAction } from './features/programs/backend.js';
resolver.define('programsDesign', programsDesign);            // core plan + similar past hackathons (1 LLM call)
resolver.define('programsDetail', programsDetail);            // payload.part = timeline | rubric | prizes (1 LLM call each)
resolver.define('programsSaveComment', programsSaveComment);  // click: plan as an ADF comment + label ib-hackathon
resolver.define('programsCreateIssue', programsCreateIssue);  // click: new issue (Epic > Task > Story) linked "Relates" + label
export { designHackathonAction };                             // Rovo action handler
```

The panel calls `programsDesign`, then the three `programsDetail` parts in parallel, so each resolver call is one
model call (a few seconds) and stays well under Forge's 25 s limit, and the UI fills in part by part.

## Manifest snippet

Panel: if the app keeps one issue panel with tabs, render `<ProgramDesigner />` in it. As its own panel:

```yaml
  jira:issuePanel:
    - key: industrybridge-program-designer
      resource: main            # or its own resource if the entry file differs
      resolver:
        function: resolver
      render: native
      title: IndustryBridge hackathon designer
      icon: resource:icons;icon.svg
```

Rovo action (add `design-hackathon` to the agent's `actions`, and to `rovo:mcp` tools if wanted):

```yaml
  action:
    - key: design-hackathon
      name: Design hackathon
      function: designHackathonAction
      actionVerb: GET
      description: Designs a student hackathon (tracks, timeline, rubric, prize suggestion) that would solve a Jira
        issue, grounded in similar past Malaysian hackathons. Reads only; never writes to Jira.
      inputs:
        issueKey:
          title: Issue key
          type: string
          required: false
          description: The Jira issue key, e.g. IB-1. Leave empty to use the issue the user is viewing.
        idea:
          title: Hackathon idea
          type: string
          required: false
          description: One-sentence idea, used when there is no issue.
  function:
    - key: designHackathonAction
      handler: index.designHackathonAction
```

Agent prompt line: "When the user asks to turn the issue into a hackathon or program, call design-hackathon and
summarise name, tracks, timeline and rubric weights. Say that prize amounts are AI suggestions. To save it, tell the
user to use the IndustryBridge hackathon designer panel."

## Scopes and egress

No new ones. `read:jira-work` (read issue, create metadata), `write:jira-work` (comment, create issue, issue link,
label). Egress: only `iobdfmahakcpimtktvbv.supabase.co` (`/functions/v1/agent-llm/chat/completions` and
`/functions/v1/ib-data`), publishable key only.

## Backend paths and why

- **Plan text: `agent-llm`** (OpenAI-compatible). The platform's own program designer (`request_program_design`)
  needs a logged-in organiser, which the public key can't be, so the app calls `agent-llm` instead. That router
  sends only to non-training providers (Groq, Cloudflare), so confidential issue text stays there. It limits each
  caller IP to 150 calls a day; one full plan is 4 calls.
- **Similar past programs: `ib-data` tool `search_library`** (public table, RLS read for anon). Keyword query first,
  then the whole (small) library ranked locally if fewer than 3 matched.
- **Same rules as `program_designer.ts`:** no invented dates, sponsors or venues. Calendar dates are computed in code
  from the issue's due date (none without one). Rubric = the platform's criteria innovation / creativity /
  functionality, weights forced to 100 in code. Prize amounts are always labelled "AI suggestion" with the real past
  prizes they were sized against. Money or dates in the plan that neither the issue nor the library supplied are
  listed as "Check before publishing" warnings.

## Writes (only on a click)

- `programsSaveComment`: `addComment(issueKey, adf)`, then `addLabel(issueKey, 'ib-hackathon')` (best effort).
- `programsCreateIssue`: `POST /rest/api/3/issue` in the same project (labels `industrybridge`, `hackathon`; retried
  without labels if the create screen lacks them), `POST /rest/api/3/issueLink` "Relates", then the label on the
  source issue. The server re-reads the issue and recomputes warnings before writing.
