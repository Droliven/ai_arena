import test from "node:test";
import assert from "node:assert/strict";
import { getDiscussions } from "../scripts/community.mjs";
const now = Date.parse("2026-11-29T12:00:00Z");
const response = (value) => ({ ok: true, json: async () => value });

test("community results include original attribution, safe text, dates and source links", async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(String(url));
    if (String(url).includes("/search?")) return response({ hits: [
      { objectID: "123", title: "Model &amp; tasks", created_at: "2026-11-01", points: 5, num_comments: 8 },
      { objectID: 'bad"id', title: "bad", created_at: "2026-11-01" },
    ] });
    return response({ children: [
      { id: 124, author: "reader", text: '<p>Works &lt;well&gt;.</p><script>alert(1)</script>', created_at: "2026-11-02" },
      { id: 125, author: "deleted", text: "omit", deleted: true },
    ] });
  };
  const d = await getDiscussions("fixture-model", { fetchImpl, now });
  assert.equal(d.stories.length, 1);
  assert.equal(d.stories[0].comments[0].text, "Works <well>.");
  assert.equal(d.stories[0].comments[0].author, "reader");
  assert.equal(d.stories[0].comments[0].url, "https://news.ycombinator.com/item?id=124");
  assert.equal(d.stories[0].comments.length, 1);
  assert.ok(new URL(urls[0]).searchParams.get("numericFilters").includes("created_at_i>"));
  await getDiscussions("fixture-model", { fetchImpl, now: now + 1000 });
  assert.equal(urls.length, 2, "search and comments are cached");
});

test("source failure is retryable and is not presented as an empty search", async () => {
  await assert.rejects(getDiscussions("fixture-failure", { now, fetchImpl: async () => ({ ok: false, status: 503 }) }), /503/);
  const d = await getDiscussions("fixture-failure", { now, fetchImpl: async () => response({ hits: [] }) });
  assert.deepEqual(d.stories, []);
});

test("missing comments keep the original story with an explicit unavailable status", async () => {
  const d = await getDiscussions("fixture-comments-failure", { now, fetchImpl: async (url) => String(url).includes("/search?")
    ? response({ hits: [{ objectID: "987", title: "Model", created_at: "2026-11-01" }] }) : Promise.reject(new Error("offline")) });
  assert.equal(d.stories[0].commentsUnavailable, true);
  assert.equal(d.stories[0].url, "https://news.ycombinator.com/item?id=987");
});
