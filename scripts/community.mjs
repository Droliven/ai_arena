/** HN public search + original comments. Popularity is not a quality score. */
import { text } from "./scraper.mjs";

const cache = new Map();
const TTL = 15 * 60 * 1000;
const plain = (html) => text(String(html || "").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ""));
const excerpt = (html) => { const s = plain(html); return s.length > 500 ? s.slice(0, 500) + "…" : s; };
const validId = (id) => /^\d+$/.test(String(id));
const date = (s) => Number.isFinite(Date.parse(s)) ? new Date(s).toISOString() : null;

export async function getDiscussions(query, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (typeof query !== "string" || !query.trim() || query.length > 120) throw new Error("无效的模型名称");
  const cached = cache.get(query);
  if (cached && now - cached.at < TTL) return cached.promise;
  const promise = (async () => {
    const url = new URL("https://hn.algolia.com/api/v1/search");
    url.search = new URLSearchParams({ query, tags: "story", hitsPerPage: "4", restrictSearchableAttributes: "title",
      numericFilters: `num_comments>0,created_at_i>${Math.floor(now / 1000) - 365 * 86400}` });
    async function json(url) {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error(`社区来源暂不可用（HTTP ${res.status}）`);
      return res.json();
    }
    const result = await json(url);
    if (!Array.isArray(result.hits)) throw new Error("社区搜索返回了无法识别的数据");
    const hits = result.hits.filter((h) => validId(h.objectID) && h.title && date(h.created_at)).slice(0, 4);
    const stories = await Promise.all(hits.map(async (h) => {
      let comments = [], commentsUnavailable = false;
      try {
        const item = await json(`https://hn.algolia.com/api/v1/items/${h.objectID}`);
        comments = (item.children || []).filter((c) => validId(c.id) && c.author && c.text && !c.deleted && !c.dead).slice(0, 2).map((c) => ({
          author: String(c.author), text: excerpt(c.text), publishedAt: date(c.created_at),
          url: `https://news.ycombinator.com/item?id=${c.id}`,
        }));
      } catch { commentsUnavailable = true; }
      return { title: plain(h.title), url: `https://news.ycombinator.com/item?id=${h.objectID}`, publishedAt: date(h.created_at),
        points: Number.isFinite(h.points) ? h.points : null, commentCount: Number.isFinite(h.num_comments) ? h.num_comments : null,
        comments, commentsUnavailable };
    }));
    return { source: "Hacker News / Algolia", query, fetchedAt: new Date(now).toISOString(), stories };
  })();
  // Share concurrent requests. Rejected searches are never cached as empty results.
  if (cache.size >= 100) cache.delete(cache.keys().next().value);
  cache.set(query, { at: now, promise });
  try { return await promise; } catch (e) { cache.delete(query); throw e; }
}
