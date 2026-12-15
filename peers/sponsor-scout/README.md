# Sponsor Scout peer site (T2.5, #27, PLAN.md 8.6)

A second, separate site that publishes one small agent network, `sponsor_scout`. The IndustryBridge agents load it as a
cross-origin peer: the visitor's browser fetches these files and runs them locally, after the visitor approves the site.

| Agent | Does | Tools |
| --- | --- | --- |
| `sponsor_ranker` (front) | ranks at most 5 likely sponsors from past Malaysian events, with evidence | `outreach_writer`, MCP `ib-data` → `search_library` (read only) |
| `outreach_writer` | drafts a first message for the organiser to edit and send | none |

## Deploy (Netlify, free)

1. Netlify → Add new site → Import from Git → this repository.
2. Site name: `ib-sponsor-scout` (the IndustryBridge `agents/links.json` points at `https://ib-sponsor-scout.netlify.app/sponsor_scout`; if you pick another name, change that one line).
3. Base directory `peers/sponsor-scout`, build command empty, publish directory `.`.
4. Deploy. Open `https://ib-sponsor-scout.netlify.app/agent-manifest.json`: it must load, with the header `Access-Control-Allow-Origin: *` (set in `netlify.toml`).

## Rules

- No router and no key of its own: it runs with the caller's router. A key is never sent to this site.
- No private fields: the caller passes no `sly_data` (the runtime sends none by default and redacts keys in traces).
- Read only: the one tool it may reach is the IndustryBridge `ib-data` MCP server (`allowed_peers`).
- Names only from past events; it never says anyone was contacted.
