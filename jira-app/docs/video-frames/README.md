# Video frames

1920×1080 PNGs for the demo video.

- `video-00-open.png`, `video-99-close.png`: opening and closing frames.
- `video-NN-card.png`: a full-screen section card, shown for 2–3 s before each part of the demo.
- `lower-NN.png`: the same section as a caption bar on a transparent background. Put it on a track above the screen
  recording.

| # | Section | Caption |
|---|---|---|
| 01 | The problem | A real problem, tracked as a Jira issue |
| 02 | Bridge plan | Experts, companies and evidence, with reasons |
| 03 | Brief & route | What is missing, and who should solve it |
| 04 | Student team | Roles and skills for this issue |
| 05 | Hackathon | Tracks, timeline, rubric |
| 06 | Proposals | Ranking and partner agent trust card |
| 07 | Overview | Project page: IndustryBridge overview |
| 08 | Rovo | Matchmaker agent, plus Rovo MCP tools |
| 09 | Under the hood | Forge app + existing IndustryBridge backend |

Text lives in `../visuals/frames.json`; re-render with `node ../visuals/render.mjs ..`.
