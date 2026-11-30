import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseLeaderboard, parseReleases, parseComparison, parseMethodology, pageRecords, scrape } from "../scripts/scraper.mjs";

const fixture = JSON.parse(await readFile(new URL("./fixtures/source-excerpts.json", import.meta.url), "utf8"));
function rsc(props) {
  const record = 'a:' + JSON.stringify(["$", "Client", null, props]) + '\n';
  const halfway = Math.floor(record.length / 2);
  return [record.slice(0, halfway), record.slice(halfway)].map((c) => `<script>self.__next_f.push(${JSON.stringify([1, c])})</script>`).join("");
}
const comparison = fixture.comparison + rsc({ models: fixture.models });

test("new shared release URLs retain every effort's identity and metric alignment", () => {
  const result = parseComparison(comparison);
  assert.equal(result.cols.length, 10);
  assert.equal(new Set(result.cols.map((c) => c.slug)).size, 10);
  const max = result.cols.findIndex((c) => c.slug === "claude-fable-5-2");
  const high = result.cols.findIndex((c) => c.slug === "claude-fable-5-2-high");
  const xhigh = result.cols.findIndex((c) => c.slug === "claude-fable-5-2-xhigh");
  assert.equal(result.cols[max].releaseSlug, result.cols[high].releaseSlug);
  assert.equal(result.rows.find((r) => r.label === "Intelligence Index").cells[max], "65");
  const time = result.rows.find((r) => r.label === "Time per Task");
  assert.equal(time.unit, "Minutes");
  assert.equal(time.cells[high], "14.7");
  assert.equal(time.cells[xhigh], "24.1");
  assert.equal(result.rows.find((r) => r.label === "End-to-End Response Time").cells[max], "380.81");
  assert.equal(result.rows.find((r) => r.label === "Healthcare & Medical").cells[xhigh], null);
});

test("ambiguous identity and changed column counts fail instead of corrupting the cache", () => {
  assert.throws(() => parseComparison(fixture.comparison + rsc({ models: [...fixture.models, fixture.models[0]] })), /唯一/);
  assert.throws(() => parseComparison(comparison.replace(/(<th scope="row"[\s\S]*?<\/th>)\s*<td\b[^>]*>[\s\S]*?<\/td>/, '$1')), /列数/);
  assert.equal(parseComparison("<html>Unavailable</html>"), null);
});

test("current protocol has nine evaluations, four equal categories and the updated terminal benchmark", () => {
  const method = parseMethodology(fixture.methodology);
  assert.equal(method.version, "v5.0.2");
  assert.equal(method.evaluations.length, 9);
  assert.equal(method.evaluations.reduce((s, e) => s + e.weight, 0), 100);
  for (const category of new Set(method.evaluations.map((e) => e.category))) {
    assert.equal(method.evaluations.filter((e) => e.category === category).reduce((s, e) => s + e.weight, 0), 25);
  }
  assert.ok(method.evaluations.some((e) => e.label === "Terminal-Bench 4.1"));
  assert.ok(!method.evaluations.some((e) => e.label === "SciCode"));
  assert.throws(() => parseMethodology(fixture.methodology.replace('15%', '16%')), /权重/);
});

test("fragmented RSC data works without executing scripts; deprecated releases are excluded", () => {
  assert.equal(pageRecords(rsc({ example: 1 }))[0][3].example, 1);
  assert.equal(parseLeaderboard(rsc({ initialModels: fixture.leaderboard })).length, 20);
  const releases = parseReleases(rsc({ releases: fixture.releases }));
  assert.ok(releases.every((r) => !r.isDeprecated));
  assert.ok(releases.length < fixture.releases.length);
  assert.throws(() => parseLeaderboard("<table></table>"), /保留旧数据/);
});

test("scrape rejects a mismatched catalog before attempting detail requests", async () => {
  const paths = [];
  await assert.rejects(scrape({ fetchPage: async (path) => {
    paths.push(path);
    if (path.endsWith("intelligence-benchmarking")) return fixture.methodology;
    if (path.endsWith("releases")) return rsc({ releases: fixture.releases });
    return rsc({ initialModels: fixture.leaderboard });
  } }), /目录与排行榜不一致/);
  assert.equal(paths.length, 3);
});
