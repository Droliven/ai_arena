#!/usr/bin/env node
// 命令行手动更新数据：node scripts/fetch-data.mjs
import { scrape, writeData } from "./scraper.mjs";

const payload = await scrape({
  onProgress: ({ msg, pct }) => console.log(`${pct != null ? String(Math.round(pct)).padStart(3) + "% " : "     "}${msg}`),
});
await writeData(payload);
const { modelCount, arenaCount, codexCount, codexMatched, codexOnly } = payload.meta;
console.log(`\n完成：共 ${modelCount} 个模型（Arena AI: ${arenaCount}，Codex Radar: ${codexCount}，双源合并: ${codexMatched}，仅投票: ${codexOnly}）。`);
