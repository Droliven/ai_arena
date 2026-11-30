#!/usr/bin/env node
/** Public-page snapshot, Node >=18, no third-party dependencies. */
import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://artificialanalysis.ai";
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const METHOD = "/methodology/intelligence-benchmarking";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(path, { retries = 2 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(BASE + path, {
        headers: { "user-agent": "AI-Arena/2.0 (local public leaderboard reader)" },
        signal: AbortSignal.timeout(30000),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (error) {
      if (attempt === retries) throw new Error(`GET ${path} failed: ${error.message}`);
      await sleep(800 * (attempt + 1));
    }
  }
}

export const decode = (s) => s.replace(/&(?:amp|lt|gt|quot|apos|nbsp);|&#(?:x[\da-f]+|\d+);/gi, (m) => {
  const named = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&nbsp;": " " };
  if (named[m.toLowerCase()]) return named[m.toLowerCase()];
  const n = m.slice(2, -1);
  const code = n[0].toLowerCase() === "x" ? parseInt(n.slice(1), 16) : parseInt(n, 10);
  return code <= 0x10ffff ? String.fromCodePoint(code) : m;
});
export const text = (html) => decode(html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const clean = (v) => !v || /^(?:--|\\--|—|N\/A)$/.test(v) ? null : v.trim();

/** Read JSON records in Next's public RSC stream. Never evaluate page scripts. */
export function pageRecords(html = "") {
  let stream = "";
  for (const match of html.matchAll(/self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g)) {
    try {
      const [type, chunk] = JSON.parse(match[1]);
      if (type === 1 && typeof chunk === "string") stream += chunk;
    } catch { /* Ignore non-JSON chunks, fail at schema validation below. */ }
  }
  const records = [];
  for (const line of stream.split("\n")) {
    try { records.push(JSON.parse(line.slice(line.indexOf(":") + 1))); } catch {}
  }
  return records;
}
function findProps(records, predicate) {
  let found;
  function walk(value) {
    if (found || !value || typeof value !== "object") return;
    if (!Array.isArray(value) && predicate(value)) { found = value; return; }
    for (const child of Object.values(value)) walk(child);
  }
  for (const record of records) walk(record);
  return found;
}

export function parseLeaderboard(html) {
  const props = findProps(pageRecords(html), (p) => Array.isArray(p.initialModels) && p.initialModels.some((m) => m.modelCreatorName));
  if (!props || props.initialModels.length < 20 || props.initialModels.some((m) => !m.id || !m.release?.slug || !m.name)) {
    throw new Error("排行榜模型结构变化，已放弃更新并保留旧数据");
  }
  return props.initialModels;
}
export function parseReleases(html) {
  const props = findProps(pageRecords(html), (p) => Array.isArray(p.releases) && p.releases.some((r) => Number.isInteger(r.modelCount)));
  if (!props || props.releases.length < 20) throw new Error("模型目录结构变化，已放弃更新并保留旧数据");
  return props.releases.filter((r) => !r.isDeprecated);
}

export function parseMethodology(html) {
  const version = text(html || "").match(/Artificial Analysis Intelligence Index (v\d+(?:\.\d+)+)/)?.[1];
  const table = (html || "").match(/<table\b[\s\S]*?<\/table>/)?.[0];
  const evaluations = [];
  let category;
  for (const row of (table || "").match(/<tr\b[\s\S]*?<\/tr>/g) || []) {
    const cells = (row.match(/<td\b[\s\S]*?<\/td>/g) || []).map(text);
    if (!cells.length) continue;
    if (cells.length === 9) category = cells.shift();
    if (cells.length !== 8 || !/^\d+(?:\.\d+)?%$/.test(cells[5])) throw new Error("评测权重表结构变化，已保留旧数据");
    evaluations.push({ label: cells[0], category, weight: parseFloat(cells[5]) });
  }
  if (!version || !evaluations.length || evaluations.reduce((sum, e) => sum + e.weight, 0) !== 100) {
    throw new Error("无法核对评测版本与权重，已放弃更新并保留旧数据");
  }
  return { version, url: BASE + METHOD, evaluations };
}

const canonicalLabel = (s) => s === "End-to-End Time" ? "End-to-End Response Time" : s;
export function parseComparison(html) {
  const props = findProps(pageRecords(html), (p) => Array.isArray(p.models) && p.models.some((m) => m.slug && m.release && m.intelligenceIndexEvaluations));
  const table = html?.match(/<table\b[\s\S]*?<\/table>/)?.[0];
  if (!props || !table) return null;
  const head = table.match(/<thead\b[\s\S]*?<\/thead>/)?.[0] || "";
  const cols = [...head.matchAll(/<th\b[^>]*>\s*<a\b[^>]*href="\/models\/([^"/]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((match) => {
    const name = text(match[2]);
    // Since the route migration, every effort links to the SAME release URL.
    // Join with structured model identities, never use that URL as the variant key.
    const matches = props.models.filter((m) => m.release.slug === match[1] && [m.shortName, m.name].includes(name));
    if (matches.length !== 1) throw new Error(`无法唯一识别模型档位：${name}`);
    const raw = matches[0];
    return { slug: raw.slug, id: raw.id, name: raw.name, releaseSlug: raw.release.slug,
      releaseDate: raw.releaseDate, effort: raw.effort?.slug || "", creator: raw.creator?.name || "" };
  });
  if (!cols.length || new Set(cols.map((c) => c.slug)).size !== cols.length) throw new Error("对比页模型身份重复或缺失");
  const rows = [];
  let section = "";
  for (const row of table.match(/<tr\b[\s\S]*?<\/tr>/g) || []) {
    if (/<th\b[^>]*colspan=/i.test(row)) { section = text(row.match(/<th\b[\s\S]*?<\/th>/)[0]); continue; }
    const th = row.match(/<th\b[^>]*scope="row"[\s\S]*?<\/th>/)?.[0];
    if (!th) continue;
    const spans = [...th.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/g)].map((m) => text(m[1]));
    const label = canonicalLabel(spans[0]);
    if (!label) continue;
    const cells = (row.match(/<td\b[\s\S]*?<\/td>/g) || []).map((cell) => {
      if (label === "Providers") {
        const names = [...cell.matchAll(/<img\b[^>]*alt="([^"]*)"/g)].map((m) => decode(m[1]));
        return names.length ? [...new Set(names)].join(", ") : clean(text(cell));
      }
      return clean(text(cell));
    });
    if (cells.length !== cols.length) throw new Error(`对比页指标列数异常：${label}`);
    rows.push({ section, label, unit: spans[1] || "", cells });
  }
  if (!rows.some((r) => r.label === "Intelligence Index")) throw new Error("对比页缺少智能指数");
  return { cols, rows };
}

export async function scrape({ onProgress = () => {}, fetchPage = get } = {}) {
  const log = (msg, pct) => onProgress({ msg, pct });
  log("核对排行榜、模型目录与当前评测协议 ...", 2);
  const [lbHtml, releaseHtml, methodHtml] = await Promise.all([
    fetchPage("/leaderboards/models"), fetchPage("/models/releases"), fetchPage(METHOD),
  ]);
  const leaderboard = parseLeaderboard(lbHtml);
  const releases = parseReleases(releaseHtml);
  const methodology = parseMethodology(methodHtml);
  const knownReleases = new Set(releases.map((r) => r.slug));
  if (leaderboard.some((m) => !knownReleases.has(m.release.slug))) throw new Error("模型目录与排行榜不一致，请稍后重试");
  log(`${methodology.version} · ${releases.length} 个当前系列 · ${leaderboard.length} 个模型档位`, 10);

  const models = new Map(), metrics = new Map(), covered = new Set();
  function ingest(parsed) {
    for (const row of parsed.rows) {
      const previous = metrics.get(row.label);
      if (previous && previous.unit !== row.unit) throw new Error(`同次抓取指标单位不一致：${row.label}`);
      metrics.set(row.label, { label: row.label, section: row.section, unit: row.unit });
    }
    parsed.cols.forEach((col, i) => {
      const values = Object.fromEntries(parsed.rows.filter((r) => r.cells[i] != null).map((r) => [r.label, r.cells[i]]));
      const index = values["Intelligence Index"];
      const estimated = !!index?.includes("*");
      if (estimated) values["Intelligence Index"] = index.replace(/\*/g, "").trim();
      models.set(col.slug, { ...col, sourceUrl: `${BASE}/models/${col.releaseSlug}`, metrics: values, detailed: true, ...(estimated ? { estimated: true } : {}) });
      covered.add(col.releaseSlug);
    });
  }
  const pairs = [];
  for (let i = 0; i < releases.length; i += 2) pairs.push([releases[i].slug, releases[i + 1]?.slug || releases[0].slug]);
  let cursor = 0, done = 0;
  const failed = [];
  // Three bounded workers; page requests have timeouts and retries.
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (cursor < pairs.length) {
      const [a, b] = pairs[cursor++];
      let parsed;
      for (const [x, y] of [[a, b], [b, a]]) {
        const html = await fetchPage(`/models/comparisons/${x}-vs-${y}`);
        parsed = html ? parseComparison(html) : null;
        if (parsed) break;
      }
      if (parsed) ingest(parsed);
      else failed.push(a, b);
      done++;
      log(`已读取 ${done}/${pairs.length} 个对比页 · ${models.size} 个模型`, 10 + done / pairs.length * 82);
      await sleep(150);
    }
  }));
  const byId = new Set([...models.values()].map((m) => m.id));
  const missing = leaderboard.filter((m) => !byId.has(m.id));
  if (failed.length || missing.length || releases.some((r) => !covered.has(r.slug))) {
    throw new Error(`数据不完整（${missing.length} 个模型未匹配，${new Set(failed).size} 个系列详情失败），已保留旧快照`);
  }
  for (const evaluation of methodology.evaluations) {
    if (!metrics.has(evaluation.label)) throw new Error(`新协议指标尚未接入：${evaluation.label}，已保留旧快照`);
  }
  // Do not silently carry old scores into a new methodology snapshot.
  const list = [...models.values()].filter((m) => knownReleases.has(m.releaseSlug));
  list.sort((a, b) => (parseFloat(b.metrics["Intelligence Index"]) || 0) - (parseFloat(a.metrics["Intelligence Index"]) || 0) || a.name.localeCompare(b.name));
  log(`核对完成：${list.length} 个模型，协议 ${methodology.version}`, 100);
  return {
    meta: { schemaVersion: 2, source: BASE + "/leaderboards/models", fetchedAt: new Date().toISOString(),
      modelCount: list.length, detailedCount: list.filter((m) => m.detailed).length,
      releaseCount: releases.length, failedReleases: [], methodology },
    metrics: [...metrics.values()], models: list,
  };
}

/** Each cache file is replaced atomically; an interrupted write keeps valid JSON. */
export async function writeData(payload) {
  const dir = join(ROOT, "data");
  await mkdir(dir, { recursive: true });
  for (const [name, content] of [["models.json", JSON.stringify(payload, null, 1)], ["models.js", "window.AA_DATA = " + JSON.stringify(payload) + ";\n"]]) {
    const tmp = join(dir, `${name}.${process.pid}.tmp`);
    await writeFile(tmp, content);
    await rename(tmp, join(dir, name));
  }
}
