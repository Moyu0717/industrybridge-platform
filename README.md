# IndustryBridge

**A factory adds one label to a work item in Jira. A team of AI agents writes the brief, finds university experts and
solution companies who can solve it, invites the ones a person picked, compares their bids, and brings every step back
as a comment on the same work item.**

![Front page of IndustryBridge](docs/pictures/front.webp)

- Try it, no account needed: **https://moyu0717.github.io/industrybridge-platform/** and press **Try it without an account**
- Straight to the Jira bridge: [index.html?trial=company#jira](https://moyu0717.github.io/industrybridge-platform/index.html?trial=company#jira)

## The problem

Small and mid-size factories in Malaysia have problems that a nearby university lab or a small automation company could
solve. They rarely meet. The factory writes the problem in its own issue tracker and it stays there. Researchers look
for real cases, and students look for something worth building, but neither can see that tracker.

The numbers say the same. Malaysia is 8th of 139 economies for its share of science and engineering graduates (35.1%), but
79th for research papers that public researchers and companies write together (1.1%) [[1]](#sources). Micro, small and medium
firms make 39.7% of the country's GDP and employ 8.09 million people [[2]](#sources). The talent is there, and so are the
problems. What is thin is the connection.

IndustryBridge is the bridge between them:

- **Companies** describe a problem once, where they already work, and get a shortlist with reasons.
- **Experts and solution companies** get one clear invitation and can bid without creating an account.
- **Students** find hackathons built on real problems, form teams and get feedback.
- **Organisers** turn one sentence into a full hackathon, and get a first reading of every entry.

## Try it in two minutes

The trial needs no sign-up. It uses made-up people and sample data, stays in your browser, and sends no email.

| Side | Do this | You will see |
| --- | --- | --- |
| [Company, Jira bridge](https://moyu0717.github.io/industrybridge-platform/index.html?trial=company#jira) | Open `FAC-15`, press **Add the label industrybridge**. Then follow the link in the shortlist comment and invite Dr. Lim. | Brief, shortlist and invitation arrive as comments on the work item |
| [Company, a problem nobody fits](https://moyu0717.github.io/industrybridge-platform/index.html?trial=company#jira) | Open `FAC-16` and add the label. Follow the bar at the bottom: **Open it to students**, check the text, add a prize if you like, publish. Then ask the AI jury, or switch to Student and hand in an entry yourself. | Nobody scores high enough for the shortlist, and the comment says so. The problem becomes a student hackathon, and every verdict comes back to the same work item |
| [Company, nobody on the list fits](https://moyu0717.github.io/industrybridge-platform/index.html?trial=company#jira) | Open `FAC-17`, add the label, then follow the bar at the bottom: **Let the agents look on the web**. Tick a company and press **Invite the ticked companies**. | Six agents search the web, read the companies' own websites, argue and score. Every company comes with a quote, an objection and a question to ask first. The Messenger writes the letter with that question in it; nothing is sent |
| [Company, bids](https://moyu0717.github.io/industrybridge-platform/index.html?trial=company) | Open `CH001` under **My challenges**, press **Compare the bids**, then accept one or send a counter-offer. | Three sealed bids scored against the brief, then a plan with milestones |
| Company, government money | In the same problem, scroll to **Government funding**. Switch between the bids, open a scheme, press **Write a draft**. | Nine Malaysian schemes checked against the company, the problem and the solver: what fits, whether it is open today, what the company still pays, and a first draft of the application |
| Company, your own problem | **My challenges**, **Post a new problem**, write anything. | A live brief from the public AI router, usually within seconds |
| [Organiser](https://moyu0717.github.io/industrybridge-platform/index.html?trial=organiser) | Open the draft in **Program plan** and create the program, add the dates in **Design & publish**, publish it. | One line becomes a hackathon that students can find and join |
| Organiser, judging | **Jury panel**, ask the AI jury about an entry. | Five judges who debate, with the dissent kept |
| Organiser, poster | **Manage programs**, pick the Smart Factory Sprint, **Poster**. Choose a design and approve it. | The agents write the headline and draw backgrounds. Dates and prize come from the program |
| [Student](https://moyu0717.github.io/industrybridge-platform/index.html?trial=student) | Open an event, register a team, walk into the **Meetup Hall**. In the workspace of the Smart Factory Sprint, open **Team** and let the agents find you one. | Four people who fit together, asked one by one, and time with a mentor |
| [Expert](https://moyu0717.github.io/industrybridge-platform/index.html?trial=expert) or [solution company](https://moyu0717.github.io/industrybridge-platform/index.html?trial=partner) | Answer the counter-offer, open the new invitation and bid. Then **Price talks** and **My agent**. | Two agents bargained within limits neither side can see. Only a person can accept |
| [Mentor](https://moyu0717.github.io/industrybridge-platform/index.html?trial=mentor) | Accept the invite, read an entry, offer a free hour. | A team books it and sends its question |
| [Admin](https://moyu0717.github.io/industrybridge-platform/index.html?trial=admin) | Give somebody a role, publish or reject a competition found online, open **Agent runs**. | What still needs a person, and what every agent did |

**What happened** in the bottom bar lists every agent step, and says which answers were recorded and which are live.

![A work item in the sample Jira with the agents' comments](docs/pictures/jira.webp)

## How it works

![Architecture](docs/pictures/architecture.webp)

1. A label on a work item starts an ordinary Jira Automation rule. It sends the key, title, description, link and due
   date. No attachments, comments or names cross, and there is no app to install.
2. `jira-bridge` opens an invite-only challenge. Every change of stage queues a job for the next agent.
3. Agents ask the AI router for JSON with a fixed shape.
4. Code checks the answer. What breaks a rule is dropped or held back.
5. The result goes back to Jira as a comment with a signed link.
6. A person decides: whom to invite, whether to counter-offer, who wins.

### The agents

| Agent | Job |
| --- | --- |
| Scoper, Router | Turn a rough description into a brief with a measurable goal, list what is missing, suggest research, solution company or open hackathon |
| Matchmaker | Searches experts by meaning, companies by keywords, scores each on five parts and says why, from their own record |
| Guardian, Messenger | The Guardian is plain code: opt-outs, one invitation a week, contact address. The Messenger writes the email |
| Partner hunt crew | When no listed company fits: a Hunt Lead plans, Scouts search the web side by side, a Page Reader opens the companies' own websites, a Verifier keeps only what it can quote word for word, a Skeptic on another model argues against, a Scorer scores. The Lead stops or goes round once more. It stores no address and writes to nobody: a person ticks, then Guardian and Messenger take over ([design](docs/agent-network.md)) |
| Proposal Analyst | Scores the sealed bids against the brief, lists strengths, gaps and questions to ask, and recommends one |
| Project Planner | Milestones for the bid that was accepted |
| Funding Writer | Drafts the application for a government scheme from the brief and one bid. Who qualifies, the dates and the money are plain code (`_shared/funding.js`), not AI |
| Program Designer | One line to a hackathon: plan, milestones, rubric, poster text and outreach in English and Malay |
| Jury | Five judges score alone, debate one round, and a chair writes the consensus and keeps the dissent |
| Event Scout | Searches the web for competitions that students can join and reads each page. A find waits in the review queue: nothing is published until an admin says yes |
| Team Builder, Negotiators, Poster Designer, Red-team Auditor | Balanced student teams, price talks within limits, posters, attacks on our own agents |

### The models

Agents name a kind of job, never a provider. The router tries the next model when one is busy, slow or returns broken
JSON. Company problems and bids go only to providers that do not train on them: Groq (gpt-oss, Qwen), Cloudflare Workers
AI, and ILMU, a Malaysian model. Gemini and OpenRouter see public text only.

### Rules the AI cannot talk its way around

- The model scores people taken from the database. It cannot add a name.
- Nobody is contacted until a person ticks them. Opted-out people and anyone invited in the last seven days are held back.
- A company found on the web gets a stand-in address that cannot receive mail. While the demo setting is on, its letter goes to our own inbox; with the setting off, nothing is sent at all.
- A solver's price floor and a company's private target and ceiling are applied by code and are never in a prompt.
- Government funding: a scheme that does not fit gets no draft, and a number that nobody gave is taken out of the draft. Nothing is sent to an agency.
- Row-level security: a solver sees only its own bid; a visitor sees only the public library.
- The chat agents only propose changes; the visitor confirms each one, and the server checks the role again.
- Agents from other websites are switched off in this version.

## What is real, recorded or a sample

We would rather say this here than have you wonder.

| Part | Status |
| --- | --- |
| Agents in the trial | The server's own code (`supabase/functions/_shared/agents`), bundled for the browser. Not a mock-up of it |
| Answers in the sample story | Real answers of the models named above, recorded once and replayed for exactly the same question |
| Anything you write yourself | Answered live by the public router, 150 model calls per visitor a day |
| The Jira site in the trial | A stand-in on the page, marked as such. The code between the two sides is the server's |
| The Jira bridge on the server | Deployed and covered by tests |
| People in the trial | Bidders are fictional and marked "demo". The library also lists real researchers and companies from public sources; the trial never invites them or writes in their name. For a company the crew found on the web you can read the letter it would get; it is not sent |

## Built for ForgeHacks, and what existed before

The building period of ForgeHacks started on 21 December 2026, 1:00 AM Malaysia time. The last commit before that is
[`97a306a`](https://github.com/Moyu0717/industrybridge-platform/commit/97a306ae95ddb9a0b55ffc6aca0b2bd7caa8f1c8).

We enter the **Open Innovation** track: the project joins industry, research and education.

**Built during the hackathon**

- The **Jira bridge**: the web endpoint, two database migrations, the comments and signed pages, and the page that sets it up
- **IndustryBridge for Jira**, a Forge app with an issue panel, a project page and Rovo agents ([`jira-app/`](jira-app/)). We also entered this app in Codegeist 2026
- **A problem nobody fits goes to students**: one approval turns it into a published hackathon with a rubric, and a prize if the company offers one, without the company's name. The AI jury's verdicts and the final decision return to the work item in Jira
- **The partner hunt**: when no company on the platform fits, a crew of six agents looks for one on the web, proves it with quotes and argues about it before a person decides
- The **trial without an account**: the server's agents running in the browser, the recorder and the replay
- The agents page with a live map of who is working, and permission questions in plain words
- Publishing: a program made from one line gets its dates and prize, goes live and shows up on Discover
- Pages for the server's older jobs that had none: price talks between agents and what your own agent may do, teams suggested by the agents, posters, booking a mentor
- **Government funding**: rules for nine Malaysian schemes with a link to each official page, a check for every bid, and an agent that drafts the application
- **One sign-in and a registration form**: a new account says who it is and picks a role before the site opens. Nobody can pick admin, and the database enforces that
- Invitations and an admin overview from real rows, asking an admin for a role, applying as a mentor, claiming a competition, and an email when a new competition opens
- **Event Scout**: an agent that looks for student competitions on the web and puts them in an admin's review queue
- **The project after the choice**: the solver reports a milestone, the company accepts it or sends it back, then ends the project, and both sides rate each other
- **Certificates**: an organiser issues them from Manage programs, and the student finds them under My programs
- A company can edit or delete a problem before the first invitation, move the last day for bids, or close it
- Price talks that say why a price moves. The solver's agent never asks for more than the sealed bid; only the solver can. A price that a person accepts becomes the bid price
- A step that fails three times goes back, so its owner can try again
- Thirty painted poster backgrounds, and a shorter, clearer path through a company's problem
- Search by meaning for confidential problems, quotas for Jira sites, notifications worked out from real rows, and repairs to the student, mentor and organiser pages and the phone layout

**Existed before**

- The website for students, organisers and mentors, the Meetup Hall, and the poster tool
- The Supabase database, the job queue, the AI router and the first version of the agents
- The MCP servers and the negotiation, jury and red-team jobs

AI coding assistants helped us write code. The ideas, choices and testing are ours.

## Tests

Every push runs all of this ([workflow](.github/workflows/tests.yml)):

- 152 tests of the agents, the router and the bridge
- more than 600 checks of the migrations and access rules on an in-memory Postgres
- 75 tests of the Jira app
- 111 checks of the trial, plus browser tests that play all seven sides, the Jira comments, the search for a company on the web, and a phone
- a browser test of signing in and registering, against a stand-in server
- browser tests of the agents page, including a hostile partner that must get nothing

## Limits we know about

- The AI runs on free model quotas. At a busy moment a live answer can take longer or fail; the page says so and you can try again.
- Expert data is a sample: 94 Malaysian researchers (OpenAlex, 362 papers) and 22 solution companies from public records, plus 8 fictional experts and 2 fictional companies. The real ones have not joined: the shortlist says so, and the database refuses an email address for them until they claim their profile.
- The partner hunt reads only what a company says on its own website, and the free quotas allow about 12 hunts a day. A company it finds has not joined and has not checked what we wrote.
- The AI's scores are a first reading. The page always says that a person decides.
- The funding rules were read on the official pages on 23 December 2026 and change every few months. The page shows that day, links to every source, and says "check first" where a rule leaves room. SIRIM publishes no share for Smart Tech-Up, so that amount comes from the press.
- The Proposal Analyst can see who sent a bid. It is told to judge only what the bid says, but the names are not hidden from it yet.
- A signed link in Jira works for anyone who can read that work item, so use a space only the right people can see.
- Jira Free includes 150 automation steps a month. We estimate 25 to 40 per problem.

## Sources

1. WIPO, [Global Innovation Index 2026, Malaysia](https://www.wipo.int/edocs/gii-ranking/2026/my.pdf), indicators 2.2.2 and 5.2.1. A
   survey question in the same report puts the collaboration itself higher, at 19th (indicator 5.2.2).
2. Department of Statistics Malaysia, [MSMEs Performance 2025](https://www.dosm.gov.my/portal-main/release-content/micro-small--medium-enterprises-msmes-performance-2025), released 30 July 2026.

## Run it yourself

The site is static. No build step, no key:

```
git clone https://github.com/Moyu0717/industrybridge-platform
cd industrybridge-platform
python3 -m http.server 8000      # then open http://localhost:8000
```

```
deno test --allow-all --no-check supabase/functions/tests/    # agents, router, bridge
node trial/test/world.test.mjs                                # the trial without a browser
```

Never put an API key in a page or in this repository. The server keeps its keys as Supabase secrets.

## Where things are

| Path | What |
| --- | --- |
| `index.html`, `student.js`, `organiser.js`, `staff.js`, `notices.js` | the website; its pictures are in `art/` and `landing/` |
| `solver.js`, `project.js`, `offers-room.js`, `team-help.js`, `host-tools.js`, `hunt.js`, `event-scout.js`, `register.js`, `requests.js`, `funding.js`, `bridge-admin.js` | invitations, the project after a bid was chosen, price talks, government funding, team and mentor time, posters, the search for a company on the web, the search for competitions, registering, asking for a role, the admin overview (`desk.js` holds what they share) |
| `jira-bridge.js`, `challenge.html` | the Jira bridge page, and the page behind the signed links |
| `trial.js`, `trial/` | the trial: stand-in database, stand-in Jira, bundled agents, recorded answers |
| `agents/` | the chat agents and their map. `agents/runtime/` comes from nsDeploy (Apache-2.0) |
| `supabase/functions/` | agents, AI router, MCP servers, `jira-bridge` |
| `supabase/migrations/`, `supabase/tests/` | database, access rules and their tests |
| `jira-app/` | the Forge app for Jira |
| `docs/` | the agent network, the database and the pictures on this page |

The backend is shared with our first repository and is deployed from there, so nothing in this one deploys.

## Team

[Moyu0717](https://github.com/Moyu0717) (agents, AI router, Jira), [Chong Kai Li](https://github.com/kailichong148-crypto) (database and MCP servers) and
[NEOHXY](https://github.com/NEOHXY) (website and content).
