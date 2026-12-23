# Codegeist 2026 submission: IndustryBridge for Jira

Copy each section into the matching Devpost field.

- **Category:** Apps for Business Teams
- **Bonus prizes:** Best Agents (rovo:agent + actions), Best app with Atlassian MCP (rovo:mcp)
- **Install link:** see `install-link.txt` in the project files (production environment, "Sharing with anyone")
- **Video:** _YouTube link (public)_
- **Repo:** https://github.com/Moyu0717/IndustryBridge (app in `jira-app/`)

## Tagline

From a problem in a Jira issue to the people who can solve it: experts, companies, students and a fair choice of bids.

## Inspiration

Malaysian manufacturers and SMEs hit hard technical problems (a defect they cannot catch, a machine that breaks
without warning) and do not know which researcher, company or student team could help. Universities and solution
companies exist, but finding and comparing them takes weeks of emails. IndustryBridge is our platform that matches
company challenges with university experts, solution companies and students, with AI agents doing the legwork.
Business teams already track their problems in Jira, so we brought the whole IndustryBridge flow into Jira.

**Image gallery:** cover.png first, then architecture.png (in `jira-app/docs/`).

## What it does

Open any Jira issue that describes a problem. The **IndustryBridge** panel has five working tabs, one per agent, plus an Agents tab:

1. **Plan:** top 3 university experts (with the fields and publication that match, h-index, profile link),
   top 3 Malaysian solution companies (services, matching terms, past projects, website) and 3 recent research papers
   with Malaysian authors. One click posts the whole plan as an issue comment.
2. **Brief:** AI turns the issue into a structured problem brief, scores how ready it is (e.g. 67%), lists
   the questions to ask the reporter, and recommends a route: university researcher, solution company, or open
   student hackathon, with reasons, rough cost and time.
3. **Team:** works out the skills the issue needs and plans a balanced 3-5 person student team, with a reason
   for every seat.
4. **Hackathon:** designs a full student hackathon from the issue (name, tracks, week-by-week timeline, judging rubric,
   prize suggestion), grounded in real past Malaysian hackathons, and saves it as a comment or a linked issue.
5. **Proposals:** reads the bids posted on the issue, ranks them against the issue's requirements, price, timeline and
   risk, flags conflicts (e.g. a cloud-only bid when the issue says on-premise), and shows a trust card for a
   partner's AI agent.

After each result, a **Next step** button opens the right tab, so first-time users are never stuck.

The **IndustryBridge overview** project page shows every challenge in the project by stage (scoped, matched,
hackathon, team, comparing, selected), key numbers and the agent flow. Stages come from labels the app adds when a
user posts a result.

**A Rovo agent team** does all of this in chat. **IndustryBridge Concierge** is the lead agent; six specialists each
own one job: Bridge Scoper, Bridge Matchmaker, Bridge Program Designer, Bridge Team Builder, Bridge Proposal Analyst
and Bridge Trust Guard. Ask "Who can solve this issue?", "Scope this issue and recommend a route", "Turn this issue
into a student hackathon" or "Which proposal should we pick?". The panel's **Agents** tab shows who does what.
The 10 actions are also exposed as a **Rovo MCP server** so other agents can use them.

Nothing is written to Jira until the user clicks (or asks the agent to post). Every result comes from the live
IndustryBridge backend; when something fails the app says so instead of showing made-up results.

## How we built it

- **Forge modules:** `jira:issuePanel` (UI Kit, native render, 6 tabs), `jira:projectPage` (overview),
  7 `rovo:agent` modules, 10 `action` modules, `rovo:mcp`, Node.js 22 functions with one resolver.
- **Jira:** reads issues and comments as the user (`requestJira` asUser, so Jira permissions apply); writes comments,
  labels, an issue property for the brief and (on click) a linked issue. Scopes: `read:jira-work`, `write:jira-work`.
- **Backend:** Forge calls our existing IndustryBridge backend on Supabase Edge Functions, declared under
  `permissions.external.fetch.backend`: the MCP servers `ib-match` (experts, companies), `ib-research` (OpenAlex
  papers), `ib-data` (past hackathon library), `ib-trust` (agent trust card) and `agent-llm`, our model router.
- **Matching:** experts are ranked by the backend's search over their research fields and publications; companies by
  their services, clients and past projects; the reason shown is the words and publication that matched.
- **Privacy:** issue text is company-confidential. The model router only sends it to providers that do not train on
  customer data. The research search never sees the issue text: it queries OpenAlex with the matched experts' public
  research topics. The app uses only the backend's public, Row-Level-Security-limited key; expert contact details are
  never returned.
- **Honest scope:** the Forge app was built during Codegeist 2026; the IndustryBridge backend it connects to existed
  before the hackathon.

## How it meets the technology requirement

A Forge app (manifest + `jira:issuePanel`, `jira:projectPage`, `rovo:agent`, `action`, `rovo:mcp`, `function`) that
runs on Atlassian Forge and integrates with Jira (reads issues, writes comments, labels, issue properties, linked
issues) and Rovo (7-agent team with 10 actions, MCP server).

## Challenges

Forge functions stop at 25 seconds, so each agent call is split into small steps with timeouts and partial results.
Keeping confidential issue text away from models that train on data while still using AI. Making five agents share
one data layer so the panel, the Rovo agent and the MCP tools always give the same answer.

## Accomplishments

Five working agents in one Jira panel, an overview page and a seven-agent Rovo team, all on live data, built in one evening by a
student team.

## What's next

Inviting an expert or company straight from Jira through IndustryBridge with their consent, logged-in student
matching for real teams, and better matching for issues written in Malay or Chinese.

## Built with

Atlassian Forge, Forge UI Kit, Rovo, Jira Cloud REST API, Node.js, Supabase Edge Functions, PostgreSQL,
Model Context Protocol, OpenAlex, Groq / Cloudflare Workers AI (via our router)

## Testing instructions for judges

You need to be a site admin of a Jira Cloud site.

The Rovo agents need a Jira Standard, Premium or Enterprise site with Rovo on (a free trial works). On Jira Free, all six
IndustryBridge tabs and the overview page still work; only the Rovo chat is unavailable.

1. Open the install link, choose your Jira site, approve the scopes.
2. Create an issue with this text (fictional company, demo data):
   - Summary: `Cut false calls on solder joint inspection without letting defects through`
   - Description: copy from https://github.com/Moyu0717/IndustryBridge/blob/main/jira-app/sample-issue.md
3. On the issue, open **IndustryBridge** (app icon under the issue title, or "Apps"):
   - **Plan** tab: click **Build Bridge plan** (about 10 s). Look at the Experts, Companies and Evidence tabs,
     then click **Post plan to issue**: a comment appears and the issue gets the label `ib-matched`.
   - **Brief**: **Generate brief**, then look at Gaps and Route.
   - **Team**: **Suggest a team**.
   - **Hackathon**: **Design hackathon from this issue** (about 20 s, fills in part by part).
   - **Proposals**: to try it, paste the three comments from the "Sample proposals" section of
     https://github.com/Moyu0717/IndustryBridge/blob/main/jira-app/sample-issue.md, then click **Compare proposals**.
   - **Agents**: the seven Rovo agents and what each one does.
4. Project sidebar or the project's tab bar: **IndustryBridge overview**.
5. Rovo chat on the issue (not on Jira Free): pick **IndustryBridge Concierge**, ask "Who can solve this issue?" or "Scope this issue
   and recommend a route".

Plan, Team, Proposals and the overview page do not use our AI budget, so try those first. Brief
and Hackathon use AI on a shared daily free-tier budget; if they say the AI is busy, wait a minute and retry.

---

# Video script (about 3 min, English)

Record on a **production** install (no DEV tag), in project IBD "IndustryBridge Demo", issue IBD-1. Read the lines;
actions are in brackets.

**0:00 Problem (15 s)**
"This is a factory's Jira. They track problems here, like this one: their solder joint inspection flags thousands of
good joints, and real defects still slip through. Who can solve it? Finding out usually takes weeks."
[Show IBD-1.]

**0:15 Brief (30 s)**
[Open IndustryBridge, Brief tab, Generate brief. Then click the Next step button: it opens Plan.]
"IndustryBridge for Jira starts by scoping the problem. The AI writes a structured brief, scores it 67 percent ready,
lists what's missing, like budget and timeline, and recommends a route, with the alternatives and why."
[Say the route shown on screen; it can differ between runs.]

**0:45 Bridge plan (40 s)**
[Plan tab, Build Bridge plan, click through Experts, Companies, Evidence.]
"Bridge plan finds who can do it: university experts with the publication that matches, Malaysian companies that
already build inspection systems, and recent research by Malaysian authors. The research search only uses the
experts' public topics, never the confidential issue text."
[Post plan to issue, scroll to the comment.]
"One click and it's on the issue for the team."

**1:25 Hackathon and team (30 s)**
[Hackathon tab, Design hackathon; then click Next step: it opens Team. Suggest a team.]
"Or open it to students: it designs a full hackathon, tracks, timeline, rubric, based on real past Malaysian
hackathons, and plans a balanced student team with a reason for every seat."

**1:55 Proposals (25 s)**
[Proposals tab, Compare proposals.]
"When bids come in, the Proposal Analyst ranks them against the issue's requirements, price and timeline, and flags
conflicts: this cheap cloud bid breaks the on-premise rule."

**2:20 Rovo (25 s)**
[Rovo chat, IndustryBridge Concierge, "Who can solve this issue?"]
"Everything is also a Rovo agent team, a concierge and six specialists with ten actions, and an MCP server, so you can just ask."

**2:45 Overview and close (15 s)**
[Project tab IndustryBridge overview.]
"The overview shows every challenge by stage. IndustryBridge for Jira: from a problem in Jira to the people who can
solve it. Thanks for watching."
