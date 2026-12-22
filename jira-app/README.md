# IndustryBridge for Jira

A Forge app that turns a Jira issue into an expert search. A company writes its technical problem as a Jira issue;
IndustryBridge finds the university experts best placed to solve it.

- **Issue panel (UI Kit):** "Find experts" reads the issue summary and description and shows the top 3 experts,
  each with a reason (matched fields, a relevant publication) and a match score.
- **Add shortlist to issue:** one click writes the shortlist back to the issue as a comment, so the team can discuss it.
  Nothing is written until the user clicks.
- **Rovo agent "IndustryBridge Matchmaker":** ask "Who can solve this issue?" in Rovo chat on an issue, or describe a
  problem in words. It calls the same `find-experts` action the panel uses.
- **Rovo MCP server (`rovo:mcp`):** the `find-experts` action is also exposed as an MCP tool, so any MCP-aware
  agent in Rovo can look up experts.

The app calls the existing IndustryBridge backend: the read-only MCP server `ib-match` (Supabase Edge Function),
tool `search_experts`, which runs a vector search over expert fields and publications and falls back to keywords.
The issue text is sent with `confidential: true`, so the backend only embeds it with model providers that do not
train on customer data. The app uses only the public publishable key; Row Level Security on the backend decides
what it can read. Expert contact details are never returned.

The Forge app was built during Codegeist 2026; the IndustryBridge backend it connects to existed before.

## Install (for judges)

You need to be a site admin of a Jira Cloud site.

1. Open the install link from the Devpost submission and pick your Jira site.
2. Approve the scopes (read and write Jira issues; the app calls `iobdfmahakcpimtktvbv.supabase.co`).
3. Create an issue, e.g. with the text in [sample-issue.md](sample-issue.md).
4. On the issue, open the **IndustryBridge experts** panel (the app icon under the issue title, or the "Apps" button),
   click **Find experts**, then **Add shortlist to issue**.
5. Rovo: open Rovo chat on the issue, choose the agent **IndustryBridge Matchmaker**, and ask
   "Who can solve this issue?". (Needs Rovo enabled on the site.)

## Develop

```
cd jira-app
npm ci
npm test                    # unit tests (no network)
node scripts/live-check.mjs # one real call to the IndustryBridge backend
```

Deploying runs in GitHub Actions (`.github/workflows/jira-forge.yml`, "Run workflow"), with repository secrets
`FORGE_EMAIL` and `FORGE_API_TOKEN`. The first run registers the app, provisions a Forge demo site (Jira + Rovo),
deploys to development and installs there, then deploys to production.
