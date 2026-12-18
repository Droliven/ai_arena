(() => {
  const $ = (id) => document.getElementById(id);
  const node = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value != null) n.textContent = value;
    return n;
  };
  const link = (label, href) => {
    const a = node("a", "", label); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; return a;
  };
  const date = (s) => s ? new Date(s).toLocaleDateString("zh-CN") : "时间未提供";
  let request = 0, controller;
  const memory = new Map();
  const summaries = [
    { title: "Arena AI：盲测偏好、样式控制与 95% 置信区间", source: "Arena AI (lmarena-ai/leaderboard-dataset)", url: "https://arena.ai/leaderboard",
      body: "Arena AI 通过匿名双盲人类投票计算 Bradley-Terry Elo。普通总榜容易偏向回复更长、排版更工整的模型；切换或对照「样式控制（Style Control）」可剥离长度与格式偏置。同时需关注 95% 置信区间——区间重叠说明两模型差距尚未达到统计显著。" },
    { title: "Codex Radar：开发者日常体感与波动监测", source: "Codex Radar · #community-vote", url: "https://codexradar.com/#community-vote",
      body: "Codex Radar 收集开发者对编码与推理档位的 1–10 分实时体感打分，并保留近 14 天趋势，适合观察日常使用体验或模型状态波动。但社区投票属于自愿抽样，部分档位近 7 天或 24 小时票数较少时方差较大，应结合票数与 Arena 盲测交叉判断。" },
  ];
  const context = $("community-context");
  summaries.forEach((s) => {
    const card = node("article", "discussion");
    card.append(link(s.title, s.url), node("p", "hint", s.source), node("p", "", s.body));
    context.append(card);
  });
  context.append(node("p", "hint", "以上说明用于辅助理解两类数据源的统计口径与局限；实际选型仍建议结合自己的任务与提示词实测。"));

  function searches() {
    const query = $("community-model").selectedOptions[0]?.textContent || "";
    $("community-searches").replaceChildren(
      link("Hacker News 搜索 ↗", "https://hn.algolia.com/?q=" + encodeURIComponent(query)),
      link("Reddit 讨论搜索 ↗", "https://www.reddit.com/search/?q=" + encodeURIComponent(query)),
    );
    return query;
  }
  function clear() {
    request++; controller?.abort();
    $("community-load").disabled = false;
    $("community-load").textContent = "加载近期讨论";
    $("community-stories").replaceChildren();
    $("community-status").textContent = "按系列检索，可能涉及不同档位或服务商。点击加载查看近一年的讨论。";
    searches();
  }
  function render(data) {
    const box = $("community-stories"); box.replaceChildren();
    $("community-status").textContent = `${data.source} · 关键词：${data.query} · 获取于 ${new Date(data.fetchedAt).toLocaleString("zh-CN")} · 按搜索相关性展示，非全面抽样`;
    if (!data.stories.length) box.append(node("p", "hint", "近一年未检索到相关讨论；这不代表模型没有问题或没有用户。可通过上方链接继续查找。"));
    data.stories.forEach((s) => {
      const card = node("article", "discussion");
      card.append(link(s.title, s.url), node("p", "hint", `${date(s.publishedAt)} · ${s.points ?? "—"} 赞 · ${s.commentCount ?? "—"} 条评论（检索快照）`));
      if (s.commentsUnavailable) card.append(node("p", "hint", "评论暂时无法加载，可打开原帖查看。"));
      else if (!s.comments.length) card.append(node("p", "hint", "暂无可展示的顶层评论，请查看原帖。"));
      s.comments.forEach((c) => {
        const quote = node("blockquote", "");
        quote.append(node("p", "", c.text), link(`${c.author} · ${date(c.publishedAt)} · 原评论（英文摘录）↗`, c.url));
        card.append(quote);
      });
      box.append(card);
    });
  }
  $("community-model").addEventListener("change", clear);
  $("community-load").addEventListener("click", async () => {
    const slug = $("community-model").value;
    if (!slug) return;
    if (location.protocol === "file:") {
      $("community-status").textContent = "加载原帖摘录需要启动本地服务：npm start。也可以直接打开社区搜索链接。"; return;
    }
    const key = ++request; controller?.abort(); controller = new AbortController();
    const button = $("community-load"); button.disabled = true; button.textContent = "加载中…";
    $("community-status").textContent = "正在检索社区讨论和原评论…";
    try {
      let data = memory.get(slug);
      if (!data || Date.now() - Date.parse(data.fetchedAt) > 15 * 60e3) {
        const res = await fetch("/api/discussions?model=" + encodeURIComponent(slug), { signal: controller.signal });
        data = await res.json();
        if (!res.ok) throw new Error(data.error || "社区来源暂不可用");
        memory.set(slug, data);
      }
      if (key === request) render(data);
    } catch (e) {
      if (key === request) {
        $("community-stories").replaceChildren();
        $("community-status").textContent = `加载失败：${e.message}。可重试或打开社区搜索链接；这不代表没有讨论。`;
      }
    } finally {
      if (key === request) { button.disabled = false; button.textContent = "加载近期讨论"; }
    }
  });
  window.updateCommunityModels = (models) => {
    const select = $("community-model"), previous = select.value;
    const families = [...new Map(models.map((m) => [m.releaseSlug || m.slug, m.family])).entries()];
    select.replaceChildren(...families.map(([slug, name]) => {
      const option = node("option", "", name); option.value = slug; return option;
    }));
    if (families.some(([slug]) => slug === previous)) select.value = previous;
    if (previous !== select.value || !families.length) clear(); else searches();
    $("model-community").hidden = !families.length;
  };
})();
