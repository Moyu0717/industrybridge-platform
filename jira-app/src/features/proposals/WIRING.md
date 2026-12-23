# Proposal Analyst + partner agent trust card · wiring

Folder: `jira-app/src/features/proposals/`. No new scopes, no new egress (only `iobdfmahakcpimtktvbv.supabase.co`,
already declared), no new dependencies. Uses the shared `src/lib/jira.js` (readIssue, addComment, addLabel,
forgeFetch) and `src/lib/match.js` (publishable key, adfToText, MatchError).

| File | What |
|---|---|
| `analyst.js` | Pure logic: read proposals from comments / subtasks, read requirements from the issue, score, rank, recommend, ADF comment |
| `trust.js` | `ib-trust` `verify_agent` client (publishable key, sends only the address) + trust card shape + ADF comment |
| `service.js` | The steps with Jira / network calls injected (tested without Forge) |
| `backend.js` | Resolver functions (`{ payload, context }`) and Rovo action handlers |
| `View.jsx` | Default export `ProposalsView` (UI Kit): Compare proposals / Partner agent trust |
| `proposals.test.mjs` | 9 tests, no network: `node --test src/features/proposals/*.test.mjs` |
| `sample-proposals.mjs` | Posts 3 demo proposals (fictional partners) on the sample issue |

## Where the data comes from (and why)

IndustryBridge bids (`list_proposals`, `get_offers`, `bridge clientBids`) are visible only to the logged-in owning
client, and the app has only the public key. So the analyst compares the proposals **on the Jira issue**: comments,
or subtasks, whose first line starts with `Proposal:` (or `[Proposal]`). Fields it reads (any order, all optional):
`Price`, `Timeline`, `Approach`, `Team`, `Support`, `IP`, `Payment`, `Agent` (partner agent network URL). A later
proposal with the same name is a revision and replaces the earlier one. Our own posted comparison is ignored.

Requirements: bullets under a `Requirements:` / `Must haves:` / `Constraints:` heading, plus prose needs
("must…", "we want…", "without…"). Scoring is plain arithmetic inside the Forge function: **no proposal or issue text
goes to any AI model**. Only agent URLs go to `ib-trust`. No price floors or ceilings exist here; only prices the
team posted are shown.

Score = fit 45% + price 25% + timeline 10% + low risk 20%. Risk points are listed one by one (missing price/timeline,
price far below median, rushed timeline, no support, IP not stated, thin approach, unmet requirements, conflicts with
hard constraints such as on-premise, and the partner agent's trust verdict: red +35, amber +8). A proposal whose agent
is red is never recommended while a safe one exists.

## Resolver keys (in `src/index.js`)

```js
import * as proposals from './features/proposals/backend.js';

resolver.define('proposals.compare', proposals.compareProposals);          // read only
resolver.define('proposals.verifyAgent', proposals.verifyPartnerAgent);    // read only for Jira (ib-trust pins a new network's digests, by design)
resolver.define('proposals.postComparison', proposals.postComparison);     // click: comment + label ib-comparing
resolver.define('proposals.postTrust', proposals.postTrustCard);           // click: comment + label ib-comparing   payload { url }
resolver.define('proposals.choose', proposals.chooseProposal);             // click: comment + label ib-selected     payload { id }

export const compareProposalsAction = proposals.compareProposalsAction;
export const verifyAgentAction = proposals.verifyAgentAction;
```

"Mark as chosen" only records the team's choice in Jira (comment + `ib-selected`). It accepts no offer; the comment
says to confirm the deal in IndustryBridge.

## Frontend (in `src/frontend/index.jsx`)

```jsx
import ProposalsView from '../features/proposals/View.jsx';
// e.g. as a tab:  <Tab>Proposals</Tab> … <TabPanel><ProposalsView /></TabPanel>
```

It uses UI Kit components only: Button, ButtonGroup, DynamicTable, StackBarChart, ProgressBar, Lozenge, Icon, Tag,
Tooltip, Textfield, CodeBlock, EmptyState, SectionMessage. It has its own two-view switch (buttons), so it fits inside
one tab without nested tabs.

## Manifest snippet (`manifest.yml`)

```yaml
  action:
    - key: compare-proposals
      name: Compare proposals
      function: compareProposalsAction
      actionVerb: GET
      description: Ranks the partner proposals posted on a Jira issue (comments or subtasks starting with "Proposal:")
        by fit to the issue's requirements, price, timeline and risk, with the partner agent's trust verdict, and
        recommends one. Recommendation only; it never accepts an offer.
      inputs:
        issueKey:
          title: Issue key
          type: string
          required: false
          description: The Jira issue key, e.g. IB-1. Leave empty to use the issue the user is viewing.
    - key: verify-agent
      name: Verify partner agent
      function: verifyAgentAction
      actionVerb: GET
      description: Trust card (green / amber / red, with the checks behind it) for a partner's AI agent network
        address, from IndustryBridge ib-trust. It checks HTTPS, refused sites and whether the agent's files changed;
        it does not prove the agent is honest.
      inputs:
        url:
          title: Agent network address
          type: string
          required: true
          description: e.g. https://partner.example/network, or a URL ending in /agent-manifest.json
  function:
    - key: compareProposalsAction
      handler: index.compareProposalsAction
    - key: verifyAgentAction
      handler: index.verifyAgentAction
```

Add `compare-proposals` and `verify-agent` to the Rovo agent's `actions` (and to `rovo:mcp` `tools` if wanted).
Prompt lines for the agent:

```
When the user asks which proposal or bid to pick, call compare-proposals. Give the recommendation first with its
reasons, then the ranking with price, weeks, score and the main risks. Say it is a recommendation: the team decides
and accepts offers in IndustryBridge. Never accept an offer or claim one was accepted.
When the user asks whether a partner's agent is safe, call verify-agent with its address and show the verdict, the
checks that passed or failed, and the reasons. Say the card cannot prove the agent is honest.
```

## Tests and CI

`package.json`'s `test` script runs `test/*.test.mjs` only. To include these:
`node --test test/*.test.mjs src/features/proposals/*.test.mjs`.

## Demo

1. Create the sample issue (`scripts/sample-issue.mjs`).
2. `SITE=… FORGE_EMAIL=… FORGE_API_TOKEN=… node src/features/proposals/sample-proposals.mjs` posts 3 proposals.
   Expected: Melaka Vision Lab recommended (on-premise deep learning, meets all 4 requirements); Penang Line Automation
   second; QuickVision Cloud last with a red "conflicts with on-premise" flag. The lab's agent address is the team's own
   sponsor-scout network, so its trust card is real (green if pinned, amber the first time).
3. Open the panel's Proposals view, **Compare proposals**, then **Post comparison to issue** / **Open trust card**.

Live check not run from this container (supabase.co is blocked here); the `ib-trust` call format is the same JSON-RPC
`tools/call` as `ib-match`, and the tests pin it.
