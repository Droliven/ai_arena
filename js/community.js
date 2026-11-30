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
    { title: "v5 的权重、误差和覆盖范围", source: "Hacker News · 关于 v5 的讨论", url: "https://news.ycombinator.com/item?id=50268868",
      body: "有评论质疑加权总分对权重和测量误差的敏感性，也有人提醒模型缺分可能只是尚未完成评测。讨论涉及的缺分状态可能已经变化，应核对当前数据。" },
    { title: "榜单分数与实际任务是否一致", source: "Reddit · r/LocalLLaMA · 关于 v4.1.1 的历史讨论", url: "https://www.reddit.com/r/LocalLLaMA/comments/1vhoyw1/my_issue_with_artificial_analysiss_intelligence/",
      body: "部分用户认为总分与自己的编码体验不一致；另有用户指出，修改评测后排名变化并不能证明偏袒。实际体验还受任务、提示词、推理档位和部署方式影响。" },
  ];
  const context = $("community-context");
  summaries.forEach((s) => {
    const card = node("article", "discussion");
    card.append(link(s.title, s.url), node("p", "hint", s.source), node("p", "", s.body));
    context.append(card);
  });
  context.append(node("p", "hint", "以上为原帖观点概述，核对于 2026-11-29；不是对偏袒或操纵指控的事实认定。历史帖的评测版本与当前榜单不同。"));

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
