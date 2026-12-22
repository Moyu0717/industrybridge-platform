# Codegeist 2026 submission: IndustryBridge for Jira

Copy each section into the matching Devpost field.

- **Category:** Apps for Business Teams
- **Bonus prizes:** Best Agents (rovo:agent + rovo:action), Best app with Atlassian MCP (rovo:mcp)
- **Install link:** _paste from developer console > Distribution after the production deploy_
- **Video:** _YouTube link (public)_
- **Repo:** https://github.com/Moyu0717/IndustryBridge (app in `jira-app/`)

## Tagline

Turn a Jira issue into a shortlist of university experts who can solve it.

## Inspiration

Small and mid-size companies hit hard technical problems (a defect they cannot catch, a process they cannot
optimise) and do not know which researcher could help. Universities have the experts, but finding the right one
means weeks of emails. IndustryBridge is our platform that matches company challenges with experts, students and
solution providers. Companies already track their problems in Jira, so we brought the matching to where the work is.

## What it does

- **Jira issue panel:** click **Find experts** on any issue. The app reads the issue summary and description and
  shows the top 3 experts, each with a match score and a reason (their matching research fields and a relevant
  publication).
- **Add shortlist to issue:** one click writes the shortlist back as an issue comment, so the team can discuss
  and assign follow-up. Nothing is written without the click.
- **Rovo agent, IndustryBridge Matchmaker:** in Rovo chat, ask "Who can solve this issue?" on an issue, or describe a
  problem in words. The agent calls the same action as the panel and answers with experts and reasons. It is told to
  use only returned experts and never invent contact details.
- **Rovo MCP tool:** the same find-experts action is exposed through `rovo:mcp`, so other agents can use it.

## How we built it

- **Forge:** UI Kit issue panel (`jira:issuePanel`, native render) with a Forge resolver; `rovo:agent`, an `action`
  (find-experts), and `rovo:mcp` on the Node.js 22 runtime. One shared function serves the panel, the agent and the
  MCP tool.
- **Jira:** the app reads the issue with `requestJira` as the user (so Jira permissions apply) and posts the
  shortlist comment in Atlassian Document Format. Scopes: `read:jira-work`, `write:jira-work`.
- **Backend:** Forge calls our existing IndustryBridge backend, the read-only MCP server `ib-match` (Supabase Edge
  Function, tool `search_experts`), declared under `permissions.external.fetch.backend`. It runs a vector search over
  expert research fields and publications (public OpenAlex data) and falls back to keyword search.
- **Privacy:** issue text is company-confidential, so it is sent with `confidential: true`: the backend only embeds it
  with model providers that do not train on customer data. The app uses only the public, Row-Level-Security-limited
  key, and expert contact details are never returned.
- **Honest scope:** the Forge app was built during Codegeist 2026; the IndustryBridge backend it connects to existed
  before the hackathon.

## How it meets the technology requirement

It is a Forge app (manifest + modules `jira:issuePanel`, `rovo:agent`, `action`, `rovo:mcp`, `function`) that runs on
Atlassian's Forge platform and integrates with Jira (reads issues, writes comments) and Rovo (agent + MCP tool).

## Challenges

Keeping the issue text private while still using semantic search, and making one function serve three surfaces
(panel, agent, MCP) with the same results. When the backend fails we show a clear error instead of fake results.

## What's next

Shortlists of students and solution companies too (the backend already has partner search), and inviting an expert
from Jira through IndustryBridge with their consent.

## Built with

Atlassian Forge, Forge UI Kit, Rovo, Jira Cloud REST API, Node.js, Supabase Edge Functions, PostgreSQL + pgvector,
Model Context Protocol, OpenAlex

## Testing instructions for judges

You need to be a site admin of a Jira Cloud site (Rovo enabled for the agent part).

1. Open the install link above, choose your Jira site, approve the scopes.
2. Create an issue with this text (fictional company, demo data):
   - Summary: `Cut false calls on solder joint inspection without letting defects through`
   - Description: see https://github.com/Moyu0717/IndustryBridge/blob/main/jira-app/sample-issue.md
3. Open the issue, open **IndustryBridge experts** (app icon under the issue title, or "Apps"), click
   **Find experts**. You should see 3 experts with reasons and scores.
4. Click **Add shortlist to issue**. A comment with the shortlist appears on the issue.
5. Open Rovo chat on the issue, pick **IndustryBridge Matchmaker**, ask "Who can solve this issue?".

---

# Video script (2–3 min, English)

Record the Jira demo site screen. Read the lines; actions are in brackets.

**0:00 Problem (20 s)**
"This is a factory's Jira. They track problems here, like this one: their solder joint inspection flags thousands
of good joints, and real defects still slip through. They need an expert, but which one? Finding the right
university researcher usually takes weeks."
[Show the sample issue.]

**0:20 Panel (40 s)**
"IndustryBridge for Jira fixes that. I click Find experts."
[Click Find experts, wait for results.]
"It reads the issue and searches the IndustryBridge expert index. Here are the top three, each with the reason:
their research fields and a publication that matches this problem, plus a match score."

**1:00 Comment (20 s)**
"I click Add shortlist to issue, and the shortlist is now a comment, so the whole team can discuss it and assign
follow-up."
[Click, scroll to the comment.]

**1:20 Rovo (40 s)**
"The same search is a Rovo agent. I open Rovo chat and ask: who can solve this issue?"
[Open Rovo, choose IndustryBridge Matchmaker, ask.]
"It calls the same action and answers with the same experts and reasons. It is told to use only real results and
never invent contact details. The action is also exposed as a Rovo MCP tool for other agents."

**2:00 How it works (30 s)**
"Under the hood it's a Forge app: a UI Kit issue panel, a Rovo agent, an action and an MCP module, all calling one
function. That function calls our existing IndustryBridge backend over Forge's declared egress. The issue text is
marked confidential, so it is only processed by AI providers that don't train on data."

**2:30 Close (10 s)**
"IndustryBridge for Jira: from a problem in Jira to the right expert in one click. Thanks for watching."
