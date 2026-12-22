# Teams feature: wiring

"Suggest a team" for a Jira issue: works out the skills the issue needs, plans a balanced 3-5 seat team (core and
supporting roles, each with a reason, duty and skills to look for), and fills seats with real students when the
IndustryBridge backend returns them. Writes to Jira only from the panel's buttons.

## Files
- `plan.js`: pure logic. Roles and team score copied from `supabase/functions/_shared/agents/team_builder.ts`, so teams
  read like Meetup Hall teams. No model call: the issue text is analysed in code.
- `students.js`: calls `ib-data` tool `find_teammates` with the publishable key. Sends only the derived skill words and
  the program code, never the issue text.
- `backend.js`: resolver functions `teamsSuggest`, `teamsAddPlan` and Rovo action function `suggestTeamAction`.
  Uses `addComment`, `addLabel` from `src/lib/jira.js` (integrator's shared helper). It still reads the issue itself
  with `requestJira` + `issueQuery` from `lib/match.js`; swap to `readIssue`/`issueText` from `lib/jira.js` if you prefer.
- `View.jsx`: default-exported UI Kit component (`TeamsView`), no `ForgeReconciler.render`.
- `teams.test.mjs`: `cd jira-app && node --test src/features/teams/teams.test.mjs` (8 tests, no network).
  Add `src/features/teams/*.test.mjs` to the `test` script if you want it in `npm test`.

## Resolver keys (in src/index.js)
```js
import { teamsSuggest, teamsAddPlan, suggestTeamAction } from './features/teams/backend.js';
resolver.define('teamsSuggest', teamsSuggest);   // payload { program? }  -> { ok, plan, team, studentsNote, loginRequired }
resolver.define('teamsAddPlan', teamsAddPlan);   // payload { plan, team?, choose? } -> comment + label ib-team (+ ib-selected if choose)
export { suggestTeamAction };
```

## Manifest snippet (optional Rovo action)
```yaml
  action:
    - key: suggest-team
      name: Suggest a team
      function: suggestTeamAction
      actionVerb: GET
      description: Plans a balanced student team for a Jira issue (roles, reasons, skills to look for), with real
        students from IndustryBridge only when the backend returns them.
      inputs:
        issueKey:
          title: Issue key
          type: string
          required: false
          description: The Jira issue key, e.g. IB-1. Leave empty to use the issue in view.
        program:
          title: Program code
          type: string
          required: false
          description: IndustryBridge program code to match students in.
  function:
    - key: suggestTeamAction
      handler: index.suggestTeamAction
```
Add `suggest-team` to the agent's `actions` (and the `rovo:mcp` tools if wanted). Agent prompt line: "To plan a team,
call suggest-team; list roles with their reason; name students only if the result lists them; never invent people."

## Scopes and egress
None new: `read:jira-work` (read the issue), `write:jira-work` (comment, labels), egress
`iobdfmahakcpimtktvbv.supabase.co` (already declared).

## Backend behaviour (checked against the code, not live)
`find_teammates` calls `mcp_find_teammates`, which starts with `mcp_need_login()`. With only the publishable key it
answers `isError: "Log in to use this tool."`, so in this app students never appear; the panel shows the team
blueprint and a "Roles only" note. That is the backend's consent/login rule and the app does not work around it. If a
logged-in user's JWT is ever forwarded, students from the program who are still on their own appear in the seats.
