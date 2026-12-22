# Overview page (dashboard) · wiring

A Jira project page, **IndustryBridge overview**: the project's challenges by stage, five key numbers, an agent
flow graph and two trend charts. It only reads Jira (`read:jira-work`, already in the manifest). No new scopes, no
new egress, no model calls, no writes.

## Files

- `overview.js` · pure logic: stage rules, numbers, chart rows, agent graph (no Forge imports).
- `backend.js` · `dashboardOverview({ payload, context })`: one or two `POST /rest/api/3/search/jql` calls as the user.
- `View.jsx` · default export `DashboardView` (UI Kit). Also exports `OverviewPage({ d })` for tests.
- `dashboard.test.mjs` · `node --test src/features/dashboard/dashboard.test.mjs` (8 tests, no network).
  To run it with `npm test`, widen the script to `node --test test/*.test.mjs src/features/*/*.test.mjs`.

## manifest.yml

```yaml
modules:
  jira:projectPage:
    - key: industrybridge-overview
      resource: dashboard
      resolver:
        function: resolver          # the existing resolver function
      render: native
      title: IndustryBridge overview
      icon: resource:icons;icon.svg
resources:
  - key: dashboard
    path: src/frontend/dashboard.jsx
```

`src/frontend/dashboard.jsx` (new entry, integrator's folder):

```jsx
import React from 'react';
import ForgeReconciler from '@forge/react';
import DashboardView from '../features/dashboard/View.jsx';
ForgeReconciler.render(<React.StrictMode><DashboardView /></React.StrictMode>);
```

## Resolver key

In `src/index.js`:

```js
import { dashboardOverview } from './features/dashboard/backend.js';
resolver.define('dashboardOverview', dashboardOverview);
```

`context.extension.project.key` scopes the page to the project. Without a project (if it is ever mounted as a
`jira:globalPage`) it lists every issue carrying an `ib-*` label instead.

## Stage convention (agreed with the integrator)

Furthest stage wins. Labels, added by a feature only when the user clicks its write button:

| Label | Stage | Added by |
|---|---|---|
| (none) | Posted | |
| `ib-scoped` | Scoped | brief |
| `ib-matched` | Matched | expert / company shortlist, Bridge plan comment |
| `ib-hackathon` | Hackathon | programs |
| `ib-team` | Teams | teams |
| `ib-comparing` | Comparing | proposals + trust card |
| `ib-selected` | Selected | a proposal or team chosen |

Fallback: a comment whose first line starts with "IndustryBridge" is read by keyword (shortlist/experts/companies →
matched, brief/route → scoped, hackathon/program → hackathon, team → teams, proposal/trust card → comparing,
selected → selected). So the panel's existing "IndustryBridge expert shortlist" comment already counts as matched.

## What the numbers are

All counted from the project's Jira issues (latest 200 by update time; the tile says so if there are more):
challenges, % through IndustryBridge, shortlisted or further, expert suggestions (list items in shortlist
comments), median time from issue created to the first IndustryBridge comment.

The agent graph is the **design** from the backend's agent registry (`supabase/functions/_shared/agents/registry.ts`,
`agents/industrybridge.network.json`), and the page labels it so. The live run log (`agent_runs`) is admin-only and the
app uses the public key, so it is not read. The counts on each agent node are real: issues in this project carrying
that agent's output. Agents that only run on the website (messenger, procurement, poster, jury) are marked so.
