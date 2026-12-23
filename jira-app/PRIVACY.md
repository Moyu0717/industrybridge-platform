# IndustryBridge for Jira: privacy policy

Last updated: 22 December 2026

**What the app reads.** Only when a user opens an IndustryBridge tab and clicks a button, or asks an IndustryBridge
Rovo agent, the app reads that Jira issue with the user's own Jira permissions: summary, description, type, priority,
due date, labels, and (for the Proposals tab) its comments and subtasks. The overview page lists the project's issues
(summary, status, labels, dates, assignee, comments) to count stages. Nothing is read in the background.

**Where it goes.** Everything goes to one backend, the IndustryBridge Supabase Edge Functions at
`iobdfmahakcpimtktvbv.supabase.co` (the only external address the app may call):

| Feature | What is sent | Who processes it |
| --- | --- | --- |
| Bridge plan (experts, companies) | Issue summary and description, marked confidential | IndustryBridge search; the backend sends confidential text only to AI providers that do not train on it |
| Research evidence | Public research-field words of the matched experts, never the issue text | IndustryBridge, then the public OpenAlex API |
| Brief & route, Hackathon designer | Issue summary, description and the fields above | IndustryBridge AI router, which forwards only to providers that do not train on data (currently Groq and Cloudflare Workers AI) |
| Student team | Skill words derived from the issue in code, never the issue text | IndustryBridge student search |
| Proposals | Nothing: proposals are compared inside the app, in code. Only partner agent addresses (URLs) go to the IndustryBridge trust check | IndustryBridge trust check, which fetches the partner's public agent files |

The app keeps no database of its own. It does not store issue text, account IDs or other personal data outside Jira.
The backend logs each AI call (model, time, a one-way hash of the calling server's address) to enforce free-tier
limits, not the text.

**What it writes, and only on a click.** Comments on the issue (plan, brief, questions, team plan, hackathon plan,
proposal comparison, trust card, chosen proposal), IndustryBridge stage labels (`ib-scoped`, `ib-matched`,
`ib-hackathon`, `ib-team`, `ib-comparing`, `ib-selected`, `ib-route-*`), one issue property with the saved brief
(`industrybridge-brief`), and, from the Hackathon tab, a new issue linked to the source issue. Rovo actions that
write (posting the plan) ask the user to confirm first.

**Expert and company data.** Expert results come from public research profiles (e.g. OpenAlex) and partner listings
on IndustryBridge. No contact details are returned. Students are shown only to logged-in IndustryBridge members, so
the Jira app plans team roles without naming students.

**AI output.** Briefs, hackathon plans and prize amounts are AI suggestions and say so. Check them before sharing
outside your company.

**Contact.** Questions: open an issue at https://github.com/Moyu0717/IndustryBridge/issues
