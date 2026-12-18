# AI Arena

自由勾选任意多个大模型，对比 **[Arena AI 官方盲测榜单](https://arena.ai/leaderboard)** 与 **[Codex Radar 社区实时评分](https://codexradar.com/#community-vote)**，同时查看 Hacker News / Reddit 社区讨论。纯 HTML / JS，运行时零第三方依赖，Node >= 18。

## 使用

```bash
npm start               # 启动本地服务 http://localhost:5173
npm run update          # 从 Arena AI 官方数据集与 Codex Radar 抓取最新数据
npm test                # 数据合并、口径校验与社区接口无联网回归测试
```

页面右上角「更新数据」支持 SSE 进度显示，并保留仍在榜单中的选择；新增模型标记 `NEW`。服务每半小时检查快照年龄，超过 6 小时会后台自动更新（可用 `AUTO_REFRESH_HOURS=0 npm start` 关闭）。

直接打开 `index.html` 也可浏览上次快照、导出 CSV 和打开社区搜索链接；在线更新榜单与加载 HN 原评论需启动本地服务。

## 数据来源与评测口径

已全面移除 Artificial Analysis，改用以下两类公开数据源：

1. **Arena AI 盲测榜单**（[arena.ai/leaderboard](https://arena.ai/leaderboard)）
   - 网页端受 Cloudflare 校验保护，本工具直接从 Arena AI 官方维护的 Hugging Face 数据集 [`lmarena-ai/leaderboard-dataset`](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)（`split=latest`）经 Hugging Face Dataset Viewer 公开 JSON 接口同步。
   - 覆盖 17 个官方分类与专项擂台：
     - **文本总榜与细分**：Text Overall（含 95% 置信区间、总榜排名与对战票数）、Style Control（去除回答长度与排版风格偏置）、Hard Prompts、Coding、Math、Creative Writing、Instruction Following、Chinese、English、Multi-Turn、Longer Query、Expert。
     - **专项擂台**：WebDev、Vision、Search、Document、Agent（真实任务得分、中位单任务成本 P50、中位输出 Token P50）。
   - 自动计算 **Style Delta（Style Control − Text Overall）**，直观区分依赖排版/长度加分的模型与去偏置后更强的模型；同时通过 **95% 置信区间排位图** 与区间重叠检测判断领先是否统计显著。

2. **Codex Radar 社区投票**（[codexradar.com/#community-vote](https://codexradar.com/#community-vote)）
   - 直接读取公开评分接口 `https://codexradar.com/api/model-ratings`，获取近 **7 天**与近 **24 小时**的 1–10 分社区实测均分、投票数，以及近 **14 天每日评分趋势**。
   - 通过规范化模型名与推理档位（`ultra` / `max` / `xhigh` / `high` / `medium` / `low`），自动将 Codex Radar 评分合并到对应的 Arena AI 模型条目（标记「双源」）；尚未进入 Arena 榜单的档位也会保留为可选条目（标记「投票」）。
   - 对近 7 天不足 5 票的模型显式标注小样本提示，避免把偶然波动误读为长期趋势。

3. **社区讨论（Hacker News / Reddit）**
   - 点击「加载近期讨论」，经公开的 [HN Search API](https://hn.algolia.com/api) 搜索近一年标题相关的最多 4 个帖子及每帖最多 2 条顶层评论纯文本摘录；服务缓存 15 分钟，热度不计入任何榜单分数。

## 目录结构

```text
index.html  css/style.css  js/app.js    模型对比、散点图、95% CI 排位与 14 天趋势
js/community.js                         口径说明、HN 讨论与搜索入口
server.mjs                              静态服务、SSE 榜单更新、社区接口
scripts/scraper.mjs                     Arena AI 官方数据集 + Codex Radar 抓取与合并
scripts/community.mjs                   HN 搜索、评论摘录、超时与缓存
scripts/fetch-data.mjs                  命令行更新入口
data/models.{js,json}                   同一数据的离线与服务端快照
tests/                                  无联网回归测试
```
