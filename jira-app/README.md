# IndustryBridge for Jira

![IndustryBridge for Jira](docs/cover.png)

**Turn a Jira issue into a plan: the experts, companies and student teams who can solve it.**

Companies already track their hardest technical problems in Jira: a defect they cannot catch, a process they cannot
optimise. IndustryBridge for Jira is an Atlassian Forge app that reads such an issue and answers the question that
usually takes weeks of emails: *who can solve this, and how?*

It brings the IndustryBridge network (university experts, Malaysian solution companies, student teams and research)
into Jira, as an issue panel, a project page, a Rovo agent and Rovo MCP tools.

> **Built during Codegeist 2026:** this Forge app (everything in `jira-app/`).
> **Existed before:** the IndustryBridge platform and backend it connects to (Supabase Edge Functions and database).

## What it does

### Issue panel: one tab per agent

| Tab | What you get | Writes to Jira (only on your click) |
|---|---|---|
| **Plan** | Top university experts, Malaysian solution companies and recent research papers, each with the reason it fits. | **Post plan to issue**: the plan as a comment |
| **Brief** | An AI problem brief, a readiness score, the questions to ask the reporter, and a recommended route: university researcher, solution company or open hackathon. | Brief as a comment, questions as a comment, route label |
| **Team** | A balanced 3 to 5 seat student team: roles, the reason for each, and the skills to look for. | Team plan as a comment |
| **Hackathon** | A student hackathon designed around the issue: tracks, timeline, judging rubric and a prize suggestion, grounded in past Malaysian hackathons. | Plan as a comment, or a new linked issue |
| **Proposals** | **Compare bids**: ranks the partner proposals posted on the issue by fit, price, timeline and risk, and recommends one. **Agent trust**: a green, amber or red trust card for a partner's AI agent address. | Comparison or trust card as a comment; the team's choice as a label |

Every write also adds a stage label (`ib-scoped`, `ib-matched`, `ib-team`, `ib-hackathon`, `ib-comparing`,
`ib-selected`), so the team can see where each challenge stands. After each result, a **Next step** button opens the
right tab.

### Project page: IndustryBridge overview

A read-only page in the project sidebar: challenges by stage, key numbers, the agent flow and trends, built from the
project's issues and their `ib-*` labels.

### Rovo agent team: IndustryBridge Concierge and six specialists

In Rovo chat, ask *"Who can solve this issue?"*, *"Scope this issue and recommend a route"* or *"Turn this issue into a
student hackathon"*. The Concierge leads six specialists (Bridge Scoper, Matchmaker, Program Designer,
Team Builder, Proposal Analyst and Trust Guard); the **Agents** tab opens each one. Together they have 10 actions: `bridge-plan`, `find-experts`, `find-companies`, `find-research`,
`scope-issue`, `suggest-team`, `design-hackathon`, `compare-proposals`, `verify-agent` and `post-plan`. They use only
what the actions return and never invent people, companies or contact details. They post to the issue only when you
ask them to.

### Rovo MCP tools

The 9 read-only actions are also exposed through `rovo:mcp` as the **IndustryBridge** MCP server, so other agents in
Rovo can use them.

## Try it (for judges)

You need site admin on a Jira Cloud site. The Rovo agents need Jira Standard, Premium or Enterprise (a free trial
works); everything else also works on Jira Free.

1. Open the install link from the Devpost submission, choose your site and approve the scopes.
2. Create an issue with the text in [sample-issue.md](sample-issue.md) (a fictional PCB assembler).
3. Open the issue and the **IndustryBridge** panel (app icon under the issue title, or **Apps**).
   - **Plan**: experts, companies and papers with reasons. Click **Post plan to issue**.
   - **Brief**: generate the brief, see what is missing and the recommended route.
   - **Team** and **Hackathon**: a team plan and a hackathon design for the same issue.
   - **Proposals**: add a comment whose first line is `Proposal: <partner name>`, with lines such as
     `Price: RM 52,000` and `Timeline: 4 months`. Add two or three, then **Compare bids**.
     [sample-issue.md](sample-issue.md) has three ready to paste.
4. Open **IndustryBridge overview** in the project sidebar.
5. Open Rovo chat on the issue, pick **IndustryBridge Concierge** and ask *"Who can solve this issue?"*.

## How it works

![Architecture](docs/architecture.png)

- **Forge, UI Kit:** the issue panel (`jira:issuePanel`) and project page (`jira:projectPage`) render natively with
  Forge UI Kit and call one resolver function on the Node.js 22 runtime.
- **Rovo:** seven `rovo:agent` modules with 10 shared `action` modules, and `rovo:mcp` exposing 9 of them as MCP tools.
- **One shared core:** the panel, the agent and the MCP tools call the same code in `src/lib`, so every surface gives
  the same answer.
- **Jira as the user:** the app reads and writes with `requestJira` as the signed-in user, so Jira's own permissions
  apply. Scopes: `read:jira-work` and `write:jira-work`, nothing more.
- **One declared backend:** the only egress in the manifest is the IndustryBridge backend
  (`iobdfmahakcpimtktvbv.supabase.co`). The app calls its MCP servers over JSON-RPC:

| Backend service | Used for | What the app sends |
|---|---|---|
| `ib-match` | `search_experts`, `search_partners`: experts and solution companies, matched on research fields, publications and past projects | Issue text, marked confidential |
| `agent-llm` | Brief, route and hackathon design | Issue text; forwarded only to model providers that do not train on data |
| `ib-research` | `search_papers`: recent papers with Malaysian authors (OpenAlex) | Public topic words taken from the experts' fields, never issue text |
| `ib-data` | `search_library`: past Malaysian hackathons | Derived skill words, never issue text |
| `ib-trust` | `verify_agent`: partner agent trust card | The agent address only |

## Privacy and trust

- **Confidential by default.** Issue text stays inside IndustryBridge. When an AI model reads it, it is one from a
  provider that does not train on customer data. Public services such as OpenAlex get public topic words only.
- **No silent writes.** Comments, labels and new issues are created only when a user clicks, or asks the agent to post.
- **No fake results.** If the backend fails or times out, the app says what failed instead of guessing.
- **Public key only.** The app holds only IndustryBridge's public key; Row Level Security on the backend decides what
  it can read. Expert contact details are never returned. Student lists need an IndustryBridge sign-in, so in Jira
  the Team tab plans roles and skills rather than naming students.
- **The team decides.** Prize amounts are labelled as AI suggestions, and the proposal comparison never accepts an
  offer. Proposal ranking is plain arithmetic in the Forge function and sends no proposal text to any model.

See [PRIVACY.md](PRIVACY.md).

## Project layout

```
jira-app/
  manifest.yml              modules, scopes, egress
  src/index.js              resolver + Rovo action handlers
  src/frontend/             UI Kit entry points (issue panel, project page)
  src/lib/                  shared core: Jira helpers, IndustryBridge MCP client
  src/features/<name>/      brief, teams, programs (hackathon), proposals, dashboard (overview)
  test/, src/features/*/*.test.mjs   unit tests, no network
  docs/                     cover, architecture, video frames and their HTML sources
```

## Develop

```bash
cd jira-app
npm install
npm test                    # unit tests, no network
forge deploy -e development
forge install -e development --site <your-site>.atlassian.net --product jira
```

The images in `docs/` are made from the HTML in `docs/visuals/`: `node docs/visuals/render.mjs docs` (needs
Playwright).

## Team

Built for Codegeist 2026 by the IndustryBridge team. The IndustryBridge platform: https://github.com/Moyu0717/IndustryBridge
