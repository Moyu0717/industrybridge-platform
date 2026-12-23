# IndustryBridge prototype

Clickable single-page prototype of IndustryBridge, an AI-powered challenge-management LMS for students and organizers.

The app is `index.html` with the scripts and pages next to it. It is a static site: serve the folder with any web server (for example `npx serve .`) and open `index.html`.

## AI (Program plan and poster)

Pages never call Gemini or the old Cloudflare relay. AI work (program plans, poster style and artwork, Bridge Match agents) runs on the server through the LLM router and the agents (PLAN.md, M22). Until those are live, the organiser studio uses its built-in templates and Bridge Match uses its prepared answers.

Never put an API key in a page or in this repo.
