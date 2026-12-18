#!/usr/bin/env node
/**
 * Arena AI (official lmarena-ai/leaderboard-dataset on Hugging Face) +
 * Codex Radar (#community-vote public API) snapshot builder.
 * Zero third-party dependencies, Node >= 18.
 */
import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const ARENA_SITE = "https://arena.ai/leaderboard";
export const ARENA_DATASET = "lmarena-ai/leaderboard-dataset";
export const ARENA_DATASET_URL = `https://huggingface.co/datasets/${ARENA_DATASET}`;
export const CODEX_SITE = "https://codexradar.com/#community-vote";
export const CODEX_API = "https://codexradar.com/api/model-ratings";
const HF_API = "https://datasets-server.huggingface.co";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const decode = (s) => s.replace(/&(?:amp|lt|gt|quot|apos|nbsp);|&#(?:x[\da-f]+|\d+);/gi, (m) => {
  const named = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&nbsp;": " " };
  if (named[m.toLowerCase()]) return named[m.toLowerCase()];
  const n = m.slice(2, -1);
  const code = n[0].toLowerCase() === "x" ? parseInt(n.slice(1), 16) : parseInt(n, 10);
  return code <= 0x10ffff ? String.fromCodePoint(code) : m;
});
export const text = (html) => decode(String(html || "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

const ORG_DISPLAY = {
  openai: "OpenAI",
  google: "Google",
  anthropic: "Anthropic",
  deepseek: "DeepSeek",
  alibaba: "Alibaba (Qwen)",
  qwen: "Alibaba (Qwen)",
  xai: "xAI",
  meta: "Meta",
  mistral: "Mistral",
  zhipu: "Zhipu AI (GLM)",
  "z.ai": "Zhipu AI (GLM)",
  zai: "Zhipu AI (GLM)",
  moonshot: "Moonshot (Kimi)",
  minimax: "MiniMax",
  bytedance: "ByteDance",
  baidu: "Baidu",
  tencent: "Tencent",
  amazon: "Amazon",
  microsoft: "Microsoft",
  nvidia: "NVIDIA",
  cohere: "Cohere",
  perplexity: "Perplexity",
  yi: "01.AI",
  "01ai": "01.AI",
  stepfun: "StepFun",
  allenai: "AllenAI",
  reka: "Reka",
  ibm: "IBM",
  xiaomi: "Xiaomi",
  inception: "Inception",
  primeintellect: "Prime Intellect",
};

export function normalizeOrg(org, fallbackName = "") {
  const raw = String(org || "").trim();
  if (raw) {
    const key = raw.toLowerCase().replace(/\s+/g, "");
    if (ORG_DISPLAY[key]) return ORG_DISPLAY[key];
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }
  if (/^gpt[- ]/i.test(fallbackName)) return "OpenAI";
  if (/^(?:dsv4|deepseek)/i.test(fallbackName)) return "DeepSeek";
  if (/^claude/i.test(fallbackName)) return "Anthropic";
  if (/^gemini/i.test(fallbackName)) return "Google";
  return "Other";
}

export function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Canonical matching key to link Arena AI model names with Codex Radar entries.
 * Examples:
 *   "GPT-6 Astra (Max)"      -> "gpt-6-astra::max"
 *   "GPT-6 Astra max"        -> "gpt-6-astra::max"
 *   "GPT-5.6 Sol (xHigh)"    -> "gpt-5.6-sol::xhigh"
 *   "GPT-6.1 Sol (Max)"      -> "gpt-6.1-sol::max"
 *   "DeepSeek-V4-Pro"        -> "deepseek-v4-pro::"
 *   "DSV4 Pro"               -> "deepseek-v4-pro::"
 */
const EFFORT_RE = /\b(ultra|max|xhigh|high|medium|low|minimal)\b/i;
export function canonicalKey(name) {
  let s = String(name || "").trim();
  let effort = "";
  const paren = s.match(/\(([^)]+)\)\s*$/);
  if (paren) {
    const inner = paren[1].trim();
    const em = inner.match(EFFORT_RE);
    if (em && inner.replace(EFFORT_RE, "").replace(/[,/\s]+/g, "") === "") {
      effort = em[1].toLowerCase();
      s = s.slice(0, paren.index).trim();
    } else {
      // Non-pure effort suffix like "(High, 20260813)" — keep date to avoid false merges
      return slugify(s) + "::raw";
    }
  } else {
    const tail = s.match(/\s+(ultra|max|xhigh|high|medium|low|minimal)$/i);
    if (tail) {
      effort = tail[1].toLowerCase();
      s = s.slice(0, tail.index).trim();
    }
  }
  s = s.replace(/^dsv4\b/i, "DeepSeek-V4");
  const base = s.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "");
  return `${base}::${effort}`;
}

export function formatCodexDisplayName(m) {
  const group = String(m.group || "").replace(/^DSV4\b/i, "DeepSeek-V4").trim();
  const label = String(m.label || "").trim();
  const tail = label.match(/\s+(ultra|max|xhigh|high|medium|low|minimal)$/i);
  if (group && tail) {
    const eff = tail[1].toLowerCase() === "xhigh" ? "xHigh" : tail[1][0].toUpperCase() + tail[1].slice(1).toLowerCase();
    return `${group} (${eff})`;
  }
  return label.replace(/^DSV4\b/i, "DeepSeek-V4");
}

/* -------------------------- Arena AI 抓取配置 -------------------------- */
export const ARENA_SOURCES = [
  { key: "Arena Text", config: "text", category: "overall", section: "Arena Text", unit: "Elo", kind: "elo", primary: true },
  { key: "Arena Style Control", config: "text_style_control", category: "overall", section: "Arena Text", unit: "Elo", kind: "elo" },
  { key: "Arena Hard Prompts", config: "text", category: "hard_prompts", section: "Arena Text", unit: "Elo", kind: "elo" },
  { key: "Arena Coding", config: "text", category: "coding", section: "Arena Text", unit: "Elo", kind: "elo" },
  { key: "Arena Math", config: "text", category: "math", section: "Arena Text", unit: "Elo", kind: "elo" },
  { key: "Arena Creative Writing", config: "text", category: "creative_writing", section: "Arena Text", unit: "Elo", kind: "elo" },
  { key: "Arena Instruction Following", config: "text", category: "instruction_following", section: "Arena Text", unit: "Elo", kind: "elo" },
  { key: "Arena Chinese", config: "text", category: "chinese", section: "Arena Language", unit: "Elo", kind: "elo" },
  { key: "Arena English", config: "text", category: "english", section: "Arena Language", unit: "Elo", kind: "elo" },
  { key: "Arena Multi-Turn", config: "text", category: "multi_turn", section: "Arena Text", unit: "Elo", kind: "elo" },
  { key: "Arena Longer Query", config: "text", category: "longer_query", section: "Arena Text", unit: "Elo", kind: "elo" },
  { key: "Arena Expert", config: "text", category: "expert", section: "Arena Text", unit: "Elo", kind: "elo" },
  { key: "Arena WebDev", config: "webdev", category: "overall", section: "Arena Specialized", unit: "Elo", kind: "elo" },
  { key: "Arena Vision", config: "vision", category: "overall", section: "Arena Specialized", unit: "Elo", kind: "elo" },
  { key: "Arena Search", config: "search", category: "overall", section: "Arena Specialized", unit: "Elo", kind: "elo" },
  { key: "Arena Document", config: "document", category: "overall", section: "Arena Specialized", unit: "Elo", kind: "elo" },
  { key: "Arena Agent", config: "agent", category: "overall", section: "Arena Specialized", unit: "%", kind: "agent" },
];

export const METRIC_DEFS = [
  ...ARENA_SOURCES.map((s) => ({ label: s.key, section: s.section, unit: s.unit })),
  { label: "Arena Style Delta", section: "Arena Text", unit: "Elo" },
  { label: "Arena Text Votes", section: "Arena Meta", unit: "votes" },
  { label: "Arena Agent Cost P50", section: "Arena Specialized", unit: "USD" },
  { label: "Arena Agent Output Tokens P50", section: "Arena Specialized", unit: "tokens" },
  { label: "Codex 7d Rating", section: "Codex Community", unit: "/ 10" },
  { label: "Codex 7d Votes", section: "Codex Community", unit: "votes" },
  { label: "Codex 24h Rating", section: "Codex Community", unit: "/ 10" },
  { label: "Codex 24h Votes", section: "Codex Community", unit: "votes" },
  { label: "License", section: "Features", unit: "" },
  { label: "Sources", section: "Features", unit: "" },
];

async function fetchJson(url, { retries = 3, fetchImpl = fetch } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(url, {
        headers: { "user-agent": "AI-Arena/3.0 (local public leaderboard reader)" },
        signal: AbortSignal.timeout(25000),
      });
      if (res.status === 429 || res.status >= 500) {
        if (attempt === retries) throw new Error(`HTTP ${res.status}`);
        await sleep(1000 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      if (attempt === retries) throw new Error(`GET ${url} failed: ${error.message}`);
      await sleep(800 * (attempt + 1));
    }
  }
}

export async function fetchArenaCategory(source, { fetchImpl = fetch } = {}) {
  const rows = [];
  let offset = 0;
  const pageSize = 100;
  let total = Infinity;
  while (offset < total) {
    const params = new URLSearchParams({
      dataset: ARENA_DATASET,
      config: source.config,
      split: "latest",
      where: `"category"='${source.category}'`,
      offset: String(offset),
      length: String(pageSize),
    });
    const data = await fetchJson(`${HF_API}/filter?${params}`, { fetchImpl });
    if (!Array.isArray(data.rows)) throw new Error(`Arena ${source.config}/${source.category} 返回结构异常`);
    total = Number.isFinite(data.num_rows_total) ? data.num_rows_total : data.rows.length;
    for (const item of data.rows) if (item && item.row) rows.push(item.row);
    if (data.rows.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

export async function fetchCodexRadar({ fetchImpl = fetch } = {}) {
  const [r7d, r24h, rHist] = await Promise.all([
    fetchJson(`${CODEX_API}?view=public&window=7d`, { fetchImpl }),
    fetchJson(`${CODEX_API}?view=public&window=24h`, { fetchImpl }),
    fetchJson(`${CODEX_API}?view=public&history=14&window=7d`, { fetchImpl }),
  ]);
  if (!r7d?.ok || !Array.isArray(r7d.models) || r7d.models.length < 5) {
    throw new Error("Codex Radar 7 天评分接口返回结构异常");
  }
  if (!r24h?.ok || !Array.isArray(r24h.models)) {
    throw new Error("Codex Radar 24 小时评分接口返回结构异常");
  }
  return { r7d, r24h, rHist: rHist?.ok ? rHist : null };
}

const round1 = (v) => (Number.isFinite(v) ? String(Math.round(v * 10) / 10) : null);
const round2 = (v) => (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : null);

export function mergeDatasets({ arenaRowsByKey, codex }) {
  const modelsByName = new Map();
  const arenaDates = {};

  function ensureModel(name, { organization, license, releaseSlug, effort, sourceUrl }) {
    let m = modelsByName.get(name);
    if (!m) {
      const slug = slugify(name);
      const fam = name.replace(/\s*\([^)]*\)\s*$/, "").trim();
      const effMatch = name.match(/\(([^)]*)\)\s*$/);
      const effStr = effort || (effMatch ? effMatch[1].trim() : "");
      m = {
        slug,
        name,
        releaseSlug: releaseSlug || slugify(fam),
        creator: normalizeOrg(organization, name),
        effort: EFFORT_RE.test(effStr) ? effStr.match(EFFORT_RE)[1].toLowerCase() : "",
        sources: [],
        sourceUrl: sourceUrl || ARENA_SITE,
        metrics: {},
        ci: {},
        arenaRank: null,
        arenaPublishDate: null,
        codex: null,
      };
      modelsByName.set(name, m);
    }
    if (license && !m.metrics.License) m.metrics.License = license;
    return m;
  }

  for (const src of ARENA_SOURCES) {
    const rows = arenaRowsByKey[src.key] || [];
    for (const r of rows) {
      if (!r.model_name) continue;
      if (r.leaderboard_publish_date && (!arenaDates[src.config] || r.leaderboard_publish_date > arenaDates[src.config])) {
        arenaDates[src.config] = r.leaderboard_publish_date;
      }
      const m = ensureModel(r.model_name, {
        organization: r.organization,
        license: r.license,
        sourceUrl: ARENA_SITE,
      });
      if (!m.sources.includes("arena")) m.sources.push("arena");
      if (r.leaderboard_publish_date && (!m.arenaPublishDate || r.leaderboard_publish_date > m.arenaPublishDate)) {
        m.arenaPublishDate = r.leaderboard_publish_date;
      }

      if (src.kind === "elo" && Number.isFinite(r.rating)) {
        m.metrics[src.key] = round1(r.rating);
        if (Number.isFinite(r.rating_lower) && Number.isFinite(r.rating_upper)) {
          m.ci[src.key] = [Math.round(r.rating_lower * 10) / 10, Math.round(r.rating_upper * 10) / 10];
        }
        if (src.primary) {
          if (Number.isFinite(r.rank)) m.arenaRank = Math.round(r.rank);
          if (Number.isFinite(r.vote_count)) m.metrics["Arena Text Votes"] = String(Math.round(r.vote_count));
        }
      } else if (src.kind === "agent" && Number.isFinite(r.score)) {
        m.metrics[src.key] = round1(r.score * 100);
        if (Number.isFinite(r.score_ci_lower) && Number.isFinite(r.score_ci_upper)) {
          m.ci[src.key] = [Math.round(r.score_ci_lower * 1000) / 10, Math.round(r.score_ci_upper * 1000) / 10];
        }
        if (Number.isFinite(r.cost_per_task_p50)) m.metrics["Arena Agent Cost P50"] = "$" + round2(r.cost_per_task_p50);
        if (Number.isFinite(r.output_tokens_per_task_p50)) m.metrics["Arena Agent Output Tokens P50"] = String(Math.round(r.output_tokens_per_task_p50));
      }
    }
  }

  // Compute Style Control Delta (Style Control Elo - Raw Text Elo)
  for (const m of modelsByName.values()) {
    const raw = parseFloat(m.metrics["Arena Text"]);
    const sc = parseFloat(m.metrics["Arena Style Control"]);
    if (Number.isFinite(raw) && Number.isFinite(sc)) {
      const delta = Math.round((sc - raw) * 10) / 10;
      m.metrics["Arena Style Delta"] = (delta > 0 ? "+" : "") + delta;
    }
  }

  // Index existing Arena models by canonicalKey for Codex Radar linking
  const byCanon = new Map();
  for (const m of modelsByName.values()) {
    const ck = canonicalKey(m.name);
    if (!byCanon.has(ck)) byCanon.set(ck, m);
  }

  // Build 14-day history map per Codex model id
  const historyById = new Map();
  if (Array.isArray(codex.rHist?.history)) {
    for (const dayEntry of codex.rHist.history) {
      if (!dayEntry?.day || !Array.isArray(dayEntry.models)) continue;
      for (const cm of dayEntry.models) {
        if (!historyById.has(cm.id)) historyById.set(cm.id, []);
        historyById.get(cm.id).push({
          day: dayEntry.day,
          average: Number.isFinite(cm.average) ? cm.average : null,
          count: Number.isFinite(cm.count) ? cm.count : 0,
        });
      }
    }
  }

  const r24ById = new Map(codex.r24h.models.map((x) => [x.id, x]));
  let codexMatched = 0;
  let codexOnly = 0;

  for (const cm of codex.r7d.models) {
    if (!cm?.id || !cm?.label) continue;
    const m24 = r24ById.get(cm.id);
    const ck = canonicalKey(cm.label);
    let target = byCanon.get(ck);
    if (target) {
      codexMatched++;
    } else {
      const displayName = formatCodexDisplayName(cm);
      const eff = (cm.label.match(EFFORT_RE)?.[1] || "").toLowerCase();
      target = ensureModel(displayName, {
        organization: "",
        license: "Proprietary",
        releaseSlug: slugify(String(cm.group || displayName).replace(/^DSV4\b/i, "DeepSeek-V4")),
        effort: eff,
        sourceUrl: CODEX_SITE,
      });
      codexOnly++;
    }
    if (!target.sources.includes("codexradar")) target.sources.push("codexradar");
    if (Number.isFinite(cm.average)) target.metrics["Codex 7d Rating"] = round1(cm.average);
    if (Number.isFinite(cm.count) && cm.count > 0) target.metrics["Codex 7d Votes"] = String(cm.count);
    if (m24 && Number.isFinite(m24.average)) target.metrics["Codex 24h Rating"] = round1(m24.average);
    if (m24 && Number.isFinite(m24.count) && m24.count > 0) target.metrics["Codex 24h Votes"] = String(m24.count);

    target.codex = {
      id: cm.id,
      label: cm.label,
      group: cm.group,
      avg7d: Number.isFinite(cm.average) ? cm.average : null,
      count7d: Number.isFinite(cm.count) ? cm.count : 0,
      avg24h: m24 && Number.isFinite(m24.average) ? m24.average : null,
      count24h: m24 && Number.isFinite(m24.count) ? m24.count : 0,
      history: historyById.get(cm.id) || [],
    };
  }

  const list = [...modelsByName.values()].map((m) => {
    m.metrics.Sources = m.sources.map((s) => (s === "arena" ? "Arena AI" : "Codex Radar")).join(" + ");
    return m;
  });

  // Sort: Arena Text Elo descending first, then Codex 7d rating, then name
  list.sort((a, b) => {
    const ea = parseFloat(a.metrics["Arena Text"]);
    const eb = parseFloat(b.metrics["Arena Text"]);
    const ha = Number.isFinite(ea), hb = Number.isFinite(eb);
    if (ha && hb && eb !== ea) return eb - ea;
    if (ha !== hb) return hb - ha;
    const ca = parseFloat(a.metrics["Codex 7d Rating"]) || -1;
    const cb = parseFloat(b.metrics["Codex 7d Rating"]) || -1;
    if (cb !== ca) return cb - ca;
    return a.name.localeCompare(b.name);
  });

  // Deduplicate slugs if any collision
  const usedSlugs = new Set();
  for (const m of list) {
    let s = m.slug || "model";
    let i = 2;
    while (usedSlugs.has(s)) s = `${m.slug}-${i++}`;
    m.slug = s;
    usedSlugs.add(s);
  }

  return {
    list,
    arenaDates,
    codexMatched,
    codexOnly,
  };
}

export async function scrape({ onProgress = () => {}, fetchImpl = fetch } = {}) {
  const log = (msg, pct) => onProgress({ msg, pct });
  log("正在读取 Codex Radar 社区投票与 14 天趋势 ...", 3);
  const codex = await fetchCodexRadar({ fetchImpl });
  log(`Codex Radar 已获取 ${codex.r7d.models.length} 个模型档位 · 开始读取 Arena AI 官方榜单 ...`, 12);

  const arenaRowsByKey = {};
  let cursor = 0;
  let done = 0;
  const totalTasks = ARENA_SOURCES.length;

  await Promise.all(Array.from({ length: 4 }, async () => {
    while (cursor < totalTasks) {
      const src = ARENA_SOURCES[cursor++];
      const rows = await fetchArenaCategory(src, { fetchImpl });
      if (src.primary && rows.length < 50) {
        throw new Error(`Arena Text 主榜返回模型数过少（${rows.length}），已放弃更新并保留旧快照`);
      }
      arenaRowsByKey[src.key] = rows;
      done++;
      log(`已读取 Arena AI ${done}/${totalTasks}：${src.key}（${rows.length} 条）`, 12 + (done / totalTasks) * 82);
    }
  }));

  log("正在合并 Arena AI 榜单与 Codex Radar 社区评分 ...", 96);
  const { list, arenaDates, codexMatched, codexOnly } = mergeDatasets({ arenaRowsByKey, codex });
  if (list.length < 50) throw new Error("合并后模型数量异常，已保留旧快照");

  const arenaCount = list.filter((m) => m.sources.includes("arena")).length;
  const codexCount = list.filter((m) => m.sources.includes("codexradar")).length;
  const latestArenaDate = Object.values(arenaDates).sort().pop() || null;

  log(`核对完成：共 ${list.length} 个模型（Arena ${arenaCount} · Codex 投票 ${codexCount}）`, 100);
  return {
    meta: {
      schemaVersion: 3,
      fetchedAt: new Date().toISOString(),
      modelCount: list.length,
      arenaCount,
      codexCount,
      codexMatched,
      codexOnly,
      sources: {
        arena: {
          name: "Arena AI Leaderboard",
          siteUrl: ARENA_SITE,
          dataset: ARENA_DATASET,
          datasetUrl: ARENA_DATASET_URL,
          latestPublishDate: latestArenaDate,
          publishDates: arenaDates,
          boards: ARENA_SOURCES.map((s) => ({ key: s.key, config: s.config, category: s.category, unit: s.unit })),
        },
        codexradar: {
          name: "Codex Radar Community Vote",
          siteUrl: CODEX_SITE,
          apiUrl: CODEX_API,
          day: codex.r7d.day || null,
          updatedAt: codex.r7d.updated_at || null,
          window7d: codex.r7d.window || "rolling_7d",
          window24h: codex.r24h.window || "rolling_24h",
          historyDays: Array.isArray(codex.rHist?.history) ? codex.rHist.history.length : 0,
        },
      },
    },
    metrics: METRIC_DEFS,
    models: list,
  };
}

/** Each cache file is replaced atomically; an interrupted write keeps valid JSON. */
export async function writeData(payload) {
  const dir = join(ROOT, "data");
  await mkdir(dir, { recursive: true });
  for (const [name, content] of [
    ["models.json", JSON.stringify(payload, null, 1)],
    ["models.js", "window.ARENA_DATA = " + JSON.stringify(payload) + ";\n"],
  ]) {
    const tmp = join(dir, `${name}.${process.pid}.tmp`);
    await writeFile(tmp, content);
    await rename(tmp, join(dir, name));
  }
}
