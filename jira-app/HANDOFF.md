# IndustryBridge for Jira：交接（12 月 22 日 7 PM 马来西亚时间）

## 截止

- Codegeist 2026：**12 月 23 日 4:00 AM**（目标 1:00 AM 前交），celine 自己按 Submit
- 组别 Apps for Business Teams；加报 Best Agents、Best app with Atlassian MCP
- 英文说明、评审测试步骤、视频脚本：`jira-app/SUBMISSION.md`
- 安装链接：celine 手上的 install-link.txt（装到的是 production 版）

## 做了什么（全部是比赛期间新写的 Forge 应用，后台之前就有）

Issue 面板 **IndustryBridge**，6 个分页：
- **Bridge plan**：前 3 位大学专家、3 家马来西亚方案公司、3 篇论文，一键写成留言并加标签 `ib-matched`
- **Brief & route**：AI 整理难题、列缺的资料、推荐路线（用 AI 额度）
- **Student team**：建议 3 到 5 人的团队角色（不显示学生名字）
- **Hackathon**：从 issue 生成比赛方案，存成留言或新 issue（用 AI 额度）
- **Proposals**：比较留言里的方案（按钮「Compare bids」），检查对方 AI 代理的信任卡
- **Agent team**：7 个 Rovo 代理各做什么

另外：项目页 **IndustryBridge overview**（各阶段进度和代理流程图）；Rovo 代理团队（IndustryBridge Concierge 带 6 个专员）、10 个 action、Rovo MCP 服务器。

## production 现在是哪一版

- 12 月 22 日 6:51 PM 部署，main `d71c5ef`，Actions run 51038371353
- 包含 PR 6 到 11：Compare bids 改名、超时和 AI 额度修复、7 个代理、隐私说明重写、「0.5 mm pitch」不再当成演讲
- 还包含：AI 额度按 Jira 网站计算（每个网站每天 200 次）；乱打的字不会配出专家；没有匹配的公司不显示；**虚构的 demo 专家不再出现**
- 第一版备份在分支 `release/v1-working`

## 测过的和没测过的

测过：
- 自动测试 70 个全过；评审式线上检查 11 项全过（最慢 5.6 秒）
- 测试网站 MOBL-58 上 5 个分页、总览页、单个 Rovo 代理都实测过（早一版）
- 队友在自己的 Jira 网站用安装链接从头装过，没有 DEV 标签（6:32 PM 那版）

还没测：
- [ ] 6:51 PM 这版装好后，MOBL-58 的专家前 3 名是否都是真人、还是 3 位
- [ ] 7 个 Rovo 代理在真的 Jira 里聊过
- [ ] Agent team 分页的样子
- [ ] 录视频前再跑一次 Brief 和 Hackathon（用 AI 额度，别多跑）

## 已知限制

- Brief 和 Hackathon 靠免费 AI 额度，网站和 Jira 共用，每天约 350 到 450 次。用完会显示 AI busy，第二天自动恢复
- Bridge plan、Student team、Proposals、总览页不用 AI 额度，评审步骤里先写这几个
- 马来文和中文的 issue 配对比较弱（英文最好）；马来文 brief 会用英文回
- 学生名字要登录 IndustryBridge 才看得到，Jira 里只显示角色

## 怎么部署

GitHub repo Moyu0717/IndustryBridge → Actions →「Jira app (Forge)」→ Run workflow → task 选：
- `production`：部署到 production（评审用的版本）
- `development`：部署到测试网站 one-atlas-c6r9l
- `review-live`：线上检查（会用 1 次以上 AI 额度）
需要 repo secrets `FORGE_EMAIL` 和 `FORGE_API_TOKEN`（已设好）。token 不要贴到群里。
push 到 `jira-app/` 时只跑自动测试和专家搜索检查，不用 AI 额度。

## 注意

- 评审期间（1 月 5 日起）不要卸载应用、不要删 MOBL-58、不要乱动 Supabase 后台
- 只写真的有的功能；只用 demo 数据，不放真实公司机密或个人联系方式
- 写的东西不要留 Claude 署名

## 队友可以接着做的

- 加 ILMU 当 AI 备用（见下一节）
- 同一个 issue 没改过就直接用上次的 AI 结果，不再叫 AI（省额度）
- AI busy 时自动重试一次，提示写清楚「稍后再试，Bridge plan / Student team / Proposals 照常可用」
- 改善马来文和中文 issue 的配对
- rovo:mcp：Atlassian 文档说 2027 年 1 月 5 日起，有 rovo:mcp 的应用要加 `app.rovo`（tag、description、keywords），否则**之后的部署**会被挡。已部署的版本文档没说会受影响。现在最新的 Forge CLI（16.2.0）还不接受这个设定（会报错），所以今晚加不了。1 月 5 日前如果要再部署，先升级 CLI 再加：
  `app: rovo: { tag: ibridge, description: "Match Jira issues with Malaysian university experts, solution companies and research", keywords: [expert-matching, industry, research] }`

## AI 额度和 ILMU 备用（交给队友）

**现在的真实容量**：Groq 免费版每个模型每天 100 次，我们用 3 个，共 300 次；后面的 Cloudflare 每天大约 60 到 150 次。合计每天约 350 到 450 次 AI 调用，网站和 Jira app 共用。一次对话约 3 到 8 次调用，所以每天大约能撑 50 到 100 次对话。Jira 的 1000 次/天上限比这个高，真正先用完的是免费额度。12/22 当天网站已用掉 256 次。

**要改的地方**：只改 `supabase/functions/_shared/llm/config.ts` 第 79 行的 `"ib:agent"` 链，在最后加上 `M.ilmuBig`（模型 `ilmu-v3.1`，已在 M 里定义）：
`"ib:agent": [M.groqBig, M.groqSmall, M.groqQwen, M.cfBig, M.cfSmall, M.ilmuBig],`
放在最后，只有前面全部失败才会用到，正常路径不变。ILMU 不拿数据训练，可以处理机密内容。顺手把同文件 PROVIDERS 里 groq 的 rpm 30 / rpd 1000 改成 10 / 100（已过时）。还没有建分支，从 main 开始就行。

**先测工具调用（brief 和 hackathon）**：已经合并了测试模式（PR #88，已部署）。去 GitHub Actions 手动运行「Supabase setup」，勾选 only_ping，ping_body 填：
`{"agent_try":[{"provider":"ilmu","model":"ilmu-v3.1"}]}`
它会用 agent-llm 自己的代码，只用这一个模型，流式 + 工具，跑两条请求：公司 brief（应调用 scoper）和找黑客松（应调用 program_scout）。看日志里两条都是 status 200、right_tool: true 才算通过。不通过就别加，可以换 `ilmu-mini-v3.3` 再测一次。

**怎么上线**：改动合并到 main 后，「Supabase deploy」workflow 会自动部署函数。如果 setup-cli 那步因为 GitHub 限流失败，点一次 Re-run failed jobs 就好。上线后可再跑一次「AI quota check」确认 HTTP 200。

**怎么撤回**：revert 那个 commit（或把 `M.ilmuBig` 删掉）再合并，deploy 会自动重新部署。

**每日额度检查**：workflow「AI quota check」每天早上 8:07（马来西亚时间）自动跑。出问题时会开一个 label 为 ai-quota 的 issue 并指派给 Moyu0717，GitHub 会发邮件；之后再出问题在同一 issue 下评论。收到后：
1. 打开 issue 看是哪一项：AI 调用失败、用量超过 250（网站+Jira）、Jira 超过 700，或某个模型大多失败。
2. 只是用量高：额度每天会自动恢复，评审期间尽量少做大量测试。
3. 调用失败或某个模型一直失败：看 issue 里的模型列表，必要时用上面的 agent_try 测试替换模型，在 config.ts 的链里换掉。
4. 处理完把 issue 关掉；下次有问题会开新的。
