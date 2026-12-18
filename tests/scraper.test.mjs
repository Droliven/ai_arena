import test from "node:test";
import assert from "node:assert/strict";
import {
  ARENA_SOURCES,
  canonicalKey,
  formatCodexDisplayName,
  mergeDatasets,
  normalizeOrg,
  scrape,
} from "../scripts/scraper.mjs";

test("canonicalKey and formatCodexDisplayName match Arena and Codex Radar tiers accurately", () => {
  assert.equal(canonicalKey("GPT-6 Astra (Max)"), canonicalKey("GPT-6 Astra max"));
  assert.equal(canonicalKey("GPT-5.6 Sol (xHigh)"), canonicalKey("GPT-5.6 Sol xhigh"));
  assert.equal(canonicalKey("DeepSeek-V4-Pro"), canonicalKey("DSV4 Pro"));
  assert.notEqual(canonicalKey("DeepSeek-V4-Pro (High, 20260813)"), canonicalKey("DSV4 Pro high"));
  assert.equal(formatCodexDisplayName({ group: "GPT-6.2 Sol", label: "GPT-6.2 Sol xhigh" }), "GPT-6.2 Sol (xHigh)");
  assert.equal(formatCodexDisplayName({ group: "DSV4 Pro", label: "DSV4 Pro max" }), "DeepSeek-V4 Pro (Max)");
  assert.equal(normalizeOrg("zai"), "Zhipu AI (GLM)");
  assert.equal(normalizeOrg("", "GPT-6.2 Sol ultra"), "OpenAI");
  assert.equal(normalizeOrg("", "DSV4 Flash"), "DeepSeek");
});

test("mergeDatasets unifies dual-source models, computes Style Delta, keeps 95% CI and 14d history", () => {
  const arenaRowsByKey = {
    "Arena Text": [
      {
        model_name: "GPT-6.2 Sol (Max)", organization: "openai", license: "Proprietary",
        rating: 1414.74, rating_lower: 1405.12, rating_upper: 1424.36, vote_count: 3200, rank: 12,
        category: "overall", leaderboard_publish_date: "2026-12-15",
      },
      {
        model_name: "Gemini 4 Carbon (High)", organization: "google", license: "Proprietary",
        rating: 1538.4, rating_lower: 1531.7, rating_upper: 1545.1, vote_count: 11605, rank: 2,
        category: "overall", leaderboard_publish_date: "2026-12-15",
      },
    ],
    "Arena Style Control": [
      {
        model_name: "GPT-6.2 Sol (Max)", organization: "openai", license: "Proprietary",
        rating: 1420.0, rating_lower: 1410.0, rating_upper: 1430.0, vote_count: 3200, rank: 10,
        category: "overall", leaderboard_publish_date: "2026-12-15",
      },
      {
        model_name: "Gemini 4 Carbon (High)", organization: "google", license: "Proprietary",
        rating: 1528.0, rating_lower: 1521.0, rating_upper: 1535.0, vote_count: 11605, rank: 2,
        category: "overall", leaderboard_publish_date: "2026-12-15",
      },
    ],
    "Arena Agent": [
      {
        model_name: "GPT-6.2 Sol (Max)", organization: "openai", license: "Proprietary",
        score: 0.3452, score_ci_lower: 0.3223, score_ci_upper: 0.368,
        cost_per_task_p50: 10.986, output_tokens_per_task_p50: 158359,
        category: "overall", leaderboard_publish_date: "2026-12-17",
      },
    ],
  };

  const codex = {
    r7d: {
      ok: true, day: "2026-12-18", updated_at: "2026-12-18T08:00:00Z", window: "rolling_7d",
      models: [
        { id: "gpt-6.2-sol-max", label: "GPT-6.2 Sol max", group: "GPT-6.2 Sol", average: 6.5, count: 41 },
        { id: "gpt-6.2-sol-ultra", label: "GPT-6.2 Sol ultra", group: "GPT-6.2 Sol", average: 7.2, count: 18 },
      ],
    },
    r24h: {
      ok: true, day: "2026-12-18", window: "rolling_24h",
      models: [
        { id: "gpt-6.2-sol-max", label: "GPT-6.2 Sol max", group: "GPT-6.2 Sol", average: 7.0, count: 8 },
        { id: "gpt-6.2-sol-ultra", label: "GPT-6.2 Sol ultra", group: "GPT-6.2 Sol", average: null, count: 0 },
      ],
    },
    rHist: {
      ok: true,
      history: [
        { day: "2026-12-17", models: [{ id: "gpt-6.2-sol-max", average: 6.2, count: 10 }] },
        { day: "2026-12-18", models: [{ id: "gpt-6.2-sol-max", average: 6.5, count: 12 }] },
      ],
    },
  };

  const { list, codexMatched, codexOnly } = mergeDatasets({ arenaRowsByKey, codex });
  assert.equal(list.length, 3);
  assert.equal(codexMatched, 1);
  assert.equal(codexOnly, 1);

  const solMax = list.find((m) => m.name === "GPT-6.2 Sol (Max)");
  assert.deepEqual(solMax.sources, ["arena", "codexradar"]);
  assert.equal(solMax.metrics["Arena Text"], "1414.7");
  assert.equal(solMax.metrics["Arena Style Delta"], "+5.3");
  assert.deepEqual(solMax.ci["Arena Text"], [1405.1, 1424.4]);
  assert.equal(solMax.metrics["Arena Agent"], "34.5");
  assert.equal(solMax.metrics["Arena Agent Cost P50"], "$10.99");
  assert.equal(solMax.metrics["Codex 7d Rating"], "6.5");
  assert.equal(solMax.metrics["Codex 7d Votes"], "41");
  assert.equal(solMax.metrics["Codex 24h Rating"], "7");
  assert.equal(solMax.codex.history.length, 2);

  const carbon = list.find((m) => m.name === "Gemini 4 Carbon (High)");
  assert.equal(carbon.metrics["Arena Style Delta"], "-10.4");
  assert.deepEqual(carbon.sources, ["arena"]);

  const solUltra = list.find((m) => m.name === "GPT-6.2 Sol (Ultra)");
  assert.deepEqual(solUltra.sources, ["codexradar"]);
  assert.equal(solUltra.creator, "OpenAI");
  assert.equal(solUltra.metrics["Codex 7d Rating"], "7.2");
});

test("scrape rejects malformed Codex Radar or undersized Arena Text data", async () => {
  await assert.rejects(
    scrape({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: false }) }) }),
    /Codex Radar/,
  );

  const smallArenaFetch = async (url) => {
    const u = String(url);
    if (u.includes("codexradar.com")) {
      const models = Array.from({ length: 6 }, (_, i) => ({
        id: `m-${i}`, label: `GPT-6 Model ${i} high`, group: `GPT-6 Model ${i}`, average: 6.5, count: 5,
      }));
      return { ok: true, status: 200, json: async () => ({ ok: true, day: "2026-12-18", models, history: [] }) };
    }
    return { ok: true, status: 200, json: async () => ({ num_rows_total: 2, rows: [] }) };
  };
  await assert.rejects(scrape({ fetchImpl: smallArenaFetch }), /模型数过少/);
});

test("scrape builds a complete schema v3 payload from mocked endpoints", async () => {
  const arenaRows = Array.from({ length: 60 }, (_, i) => ({
    row: {
      model_name: `Model-${i} (High)`,
      organization: i % 2 === 0 ? "openai" : "google",
      license: "Proprietary",
      rating: 1500 - i,
      rating_lower: 1495 - i,
      rating_upper: 1505 - i,
      vote_count: 1000 + i,
      rank: i + 1,
      category: "overall",
      leaderboard_publish_date: "2026-12-15",
    },
  }));
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes("codexradar.com")) {
      const models = Array.from({ length: 6 }, (_, i) => ({
        id: `model-${i}-high`, label: `Model-${i} high`, group: `Model-${i}`, average: 7.5, count: 10,
      }));
      return { ok: true, status: 200, json: async () => ({ ok: true, day: "2026-12-18", updated_at: "2026-12-18T08:00:00Z", models, history: [] }) };
    }
    return { ok: true, status: 200, json: async () => ({ num_rows_total: arenaRows.length, rows: arenaRows }) };
  };
  const payload = await scrape({ fetchImpl });
  assert.equal(payload.meta.schemaVersion, 3);
  assert.equal(payload.meta.modelCount, 60);
  assert.equal(payload.meta.codexMatched, 6);
  assert.equal(payload.meta.sources.arena.boards.length, ARENA_SOURCES.length);
});
