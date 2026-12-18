(() => {
  "use strict";

  const M = {
    "Arena Text": { zh: "文本总榜", full: "Arena 文本总榜", dir: "high" },
    "Arena Style Control": { zh: "样式控制", full: "样式控制总榜（去排版偏置）", dir: "high" },
    "Arena Style Delta": { zh: "样式差值", full: "样式控制变化（SC - 总榜）", dir: "high" },
    "Arena Hard Prompts": { zh: "困难提示词", full: "困难提示词", dir: "high" },
    "Arena Coding": { zh: "代码", full: "代码能力", dir: "high" },
    "Arena Math": { zh: "数学", full: "数学推理", dir: "high" },
    "Arena Creative Writing": { zh: "创意写作", full: "创意写作", dir: "high" },
    "Arena Instruction Following": { zh: "指令遵循", full: "指令遵循", dir: "high" },
    "Arena Chinese": { zh: "中文", full: "中文能力", dir: "high" },
    "Arena English": { zh: "英文", full: "英文能力", dir: "high" },
    "Arena Multi-Turn": { zh: "多轮对话", full: "多轮对话", dir: "high" },
    "Arena Longer Query": { zh: "长提示词", full: "长提示词", dir: "high" },
    "Arena Expert": { zh: "专家任务", full: "专家级任务", dir: "high" },
    "Arena WebDev": { zh: "WebDev", full: "前端 / WebDev 擂台", dir: "high" },
    "Arena Vision": { zh: "多模态视觉", full: "多模态视觉擂台", dir: "high" },
    "Arena Search": { zh: "联网搜索", full: "联网搜索擂台", dir: "high" },
    "Arena Document": { zh: "文档理解", full: "文档理解擂台", dir: "high" },
    "Arena Agent": { zh: "Agent 擂台", full: "Agent 真实任务得分", dir: "high" },
    "Arena Agent Cost P50": { zh: "Agent 成本 P50", full: "Agent 单任务成本 (P50)", dir: "low" },
    "Arena Agent Output Tokens P50": { zh: "Agent 输出 Token", full: "Agent 输出 Token (P50)", dir: "low" },
    "Arena Text Votes": { zh: "Arena 对战票数", full: "Arena 文本对战票数", dir: "high" },
    "Codex 7d Rating": { zh: "Codex 7天评分", full: "Codex 社区 7 天评分", dir: "high" },
    "Codex 7d Votes": { zh: "Codex 7天票数", full: "Codex 7 天投票数", dir: "high" },
    "Codex 24h Rating": { zh: "Codex 24h评分", full: "Codex 社区 24 小时评分", dir: "high" },
    "Codex 24h Votes": { zh: "Codex 24h票数", full: "Codex 24 小时投票数", dir: "high" },
    License: { zh: "权重许可", text: true },
    Sources: { zh: "数据来源", text: true },
  };

  const ARENA_BOARDS = [
    "Arena Coding", "Arena WebDev", "Arena Agent", "Arena Text", "Arena Style Control",
    "Arena Hard Prompts", "Arena Math", "Arena Chinese", "Arena Creative Writing",
    "Arena Vision", "Arena Search", "Arena Document",
  ];
  const QUICK_BOARDS = ["Arena Coding", "Arena WebDev", "Arena Agent", "Arena Text", "Arena Style Control", "Arena Chinese"];
  const CI_BOARDS = ["Arena Coding", "Arena WebDev", "Arena Agent", "Arena Text", "Arena Chinese"];

  /* ------------------------------ 状态 ------------------------------- */
  let DATA, MODELS, BY_SLUG, NEW_SLUGS = new Set();
  let activeView = "arena"; // "arena" | "codex"
  let activeBoard = "Arena Coding";
  let ciBoard = "Arena Coding";
  let lbShowAll = false;
  let browseMode = false; // true = force show leaderboard even when selected > 0
  let selected = []; // Arena compare selection
  let codexSelected = []; // Codex trend selection
  const colorOf = new Map();
  const openCreators = new Set();
  let scatterMode = "code_webdev";
  let activeTab = "core";

  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "style") n.style.cssText = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k === "text") n.textContent = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
    return n;
  };

  /* ------------------------------ 数据层 ------------------------------ */
  function famOf(m) {
    const mt = m.name.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
    return mt ? { family: mt[1], variant: mt[2] } : { family: m.name, variant: "" };
  }
  const EFFORT = { minimal: 1, low: 1, medium: 2, high: 3, xhigh: 4, max: 5, ultra: 6 };
  const shortVar = (m) => (m.variant || "").trim();
  const effortRank = (m) => EFFORT[m.effort || shortVar(m).split(/[ ,]/)[0].toLowerCase()] ?? 0;
  const shortName = (m) => (shortVar(m) ? `${m.family} · ${shortVar(m)}` : m.family);

  function setData(d) {
    DATA = d;
    MODELS = d.models.map((m) => ({
      ...m,
      ...famOf(m),
      fkey: m.creator + "::" + (m.releaseSlug || famOf(m).family),
    }));
    BY_SLUG = new Map(MODELS.map((m) => [m.slug, m]));
  }

  function num(raw) {
    if (raw == null) return null;
    const v = parseFloat(String(raw).replace(/−/g, "-").replace(/[$,%+]/g, ""));
    return Number.isFinite(v) ? v : null;
  }
  const val = (m, label) => num(m.metrics?.[label]);
  const textElo = (m) => val(m, "Arena Text");
  const boardScore = (m, board = activeBoard) => val(m, board);
  const fmtBoardVal = (m, board = activeBoard) => {
    const raw = m.metrics?.[board];
    if (raw == null) return "—";
    return board === "Arena Agent" ? `${raw}%` : raw;
  };

  function metricRows() {
    const rows = [];
    const seen = new Set();
    for (const r of DATA.metrics || []) {
      seen.add(r.label);
      rows.push({ label: r.label, section: r.section || "Other", unit: r.unit || "" });
    }
    for (const m of MODELS) {
      for (const k of Object.keys(m.metrics || {})) {
        if (!seen.has(k)) { seen.add(k); rows.push({ label: k, section: "Other", unit: "" }); }
      }
    }
    return rows;
  }

  /* ------------------------------ 颜色与选择 ----------------------------- */
  const HUES = [222, 28, 148, 352, 274, 186, 322, 62, 12, 204, 100, 244];
  const shade = new Map();
  function assignColors(next) {
    const fks = [...new Set(next.map((sl) => BY_SLUG.get(sl).fkey))];
    for (const k of [...colorOf.keys()]) if (!fks.includes(k)) colorOf.delete(k);
    const used = new Set(colorOf.values());
    for (const k of fks) {
      if (colorOf.has(k)) continue;
      let i = 0;
      while (used.has(i)) i++;
      colorOf.set(k, i); used.add(i);
    }
    shade.clear();
    for (const k of fks) {
      const vs = next.map((sl) => BY_SLUG.get(sl)).filter((m) => m.fkey === k)
        .sort((a, b) => effortRank(b) - effortRank(a) || (boardScore(b) ?? -1) - (boardScore(a) ?? -1));
      const hue = HUES[colorOf.get(k) % HUES.length];
      vs.forEach((m, i) => {
        const t = vs.length > 1 ? i / (vs.length - 1) : 0;
        shade.set(m.slug, `hsl(${hue} ${Math.round(72 - t * 14)}% ${Math.round(38 + t * 30)}%)`);
      });
    }
  }
  const colorFor = (slug) => shade.get(slug) || "#8a92a8";

  function setSelected(list, { enterCompare = true } = {}) {
    const next = [...new Set(list)].filter((s) => BY_SLUG.has(s));
    assignColors(next);
    selected = next;
    if (enterCompare && next.length > 0) browseMode = false;
    if (!next.length) browseMode = false;
    persist();
    syncChecks();
    renderArenaMain();
  }
  const toggle = (slug, on, opts) => setSelected(on ? [...selected, slug] : selected.filter((s) => s !== slug), opts);

  function setView(v) {
    activeView = v === "codex" ? "codex" : "arena";
    $("nav-arena").classList.toggle("on", activeView === "arena");
    $("nav-codex").classList.toggle("on", activeView === "codex");
    $("view-arena").hidden = activeView !== "arena";
    $("view-codex").hidden = activeView !== "codex";
    $("btn-drawer").style.visibility = activeView === "arena" ? "" : "hidden";
    if (activeView === "codex") renderCodexPage();
    persist();
  }

  function persist() {
    try { localStorage.setItem("arena-selected-v3", JSON.stringify(selected)); } catch {}
    const params = [];
    if (activeView === "codex") params.push("v=codex");
    if (selected.length) params.push("m=" + selected.map(encodeURIComponent).join(","));
    const h = params.length ? "#" + params.join("&") : "";
    history.replaceState(null, "", location.pathname + location.search + h);
  }
  function loadInitial() {
    const v = location.hash.match(/(?:^#|&)v=([^&]+)/)?.[1];
    const m = location.hash.match(/(?:^#|&)m=([^&]+)/)?.[1];
    let initSel = [];
    if (m) initSel = m.split(",").map(decodeURIComponent);
    else {
      try { initSel = JSON.parse(localStorage.getItem("arena-selected-v3") || "[]"); } catch { initSel = []; }
    }
    return { view: v === "codex" ? "codex" : "arena", sel: initSel };
  }

  /* ------------------------------ Arena 侧边栏（单一标尺） ------------------------------ */
  let visibleFamilies = [];
  function buildBoardSelect() {
    const sel = $("arena-board");
    sel.replaceChildren(...ARENA_BOARDS.map((b) => el("option", { value: b }, M[b]?.zh || b)));
    sel.value = activeBoard;
  }

  function buildCreatorFilter() {
    const cur = $("creator-filter").value;
    const pool = MODELS.filter((m) => boardScore(m) != null);
    const counts = new Map();
    pool.forEach((m) => counts.set(m.creator, (counts.get(m.creator) || 0) + 1));
    const sel = $("creator-filter");
    sel.replaceChildren(el("option", { value: "" }, `全部厂商 (${counts.size})`));
    [...counts].sort((a, b) => b[1] - a[1]).forEach(([c, n]) => sel.append(el("option", { value: c }, `${c} (${n})`)));
    sel.value = counts.has(cur) ? cur : "";
  }

  function buildPresets() {
    const presets = [
      ["💻 当前榜 Top 5", () => MODELS.filter((m) => boardScore(m) != null).sort((a, b) => boardScore(b) - boardScore(a)).slice(0, 5)],
      ["🏢 各厂商旗舰", () => {
        const best = new Map();
        MODELS.filter((m) => boardScore(m) != null).forEach((m) => {
          const b = best.get(m.creator);
          if (!b || boardScore(m) > boardScore(b)) best.set(m.creator, m);
        });
        return [...best.values()].sort((a, b) => boardScore(b) - boardScore(a)).slice(0, 6);
      }],
      ["🌐 WebDev Top 5", () => MODELS.filter((m) => val(m, "Arena WebDev") != null).sort((a, b) => val(b, "Arena WebDev") - val(a, "Arena WebDev")).slice(0, 5)],
      ["🤖 Agent Top 5", () => MODELS.filter((m) => val(m, "Arena Agent") != null).sort((a, b) => val(b, "Arena Agent") - val(a, "Arena Agent")).slice(0, 5)],
      ["🔓 开放权重 Top 5", () => MODELS.filter((m) => boardScore(m) != null && m.metrics.License && !/proprietary/i.test(m.metrics.License))
        .sort((a, b) => boardScore(b) - boardScore(a)).slice(0, 5)],
    ];
    $("presets").replaceChildren(...presets.map(([t, f]) => el("button", { class: "preset", onclick: () => setSelected(f().map((m) => m.slug)) }, t)));
  }

  function buildList() {
    const q = $("search").value.trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    const cr = $("creator-filter").value;
    const pool = MODELS.filter((m) => boardScore(m) != null);
    const list = pool.filter((m) => {
      if (cr && m.creator !== cr) return false;
      const searchable = (m.name + " " + m.creator).toLowerCase();
      return terms.every((term) => searchable.includes(term));
    });

    const byCreator = new Map();
    for (const m of list) {
      if (!byCreator.has(m.creator)) byCreator.set(m.creator, new Map());
      const fams = byCreator.get(m.creator);
      if (!fams.has(m.fkey)) fams.set(m.fkey, []);
      fams.get(m.fkey).push(m);
    }
    const bestOf = (arr) => Math.max(...arr.map((m) => boardScore(m) ?? -1));
    const creators = [...byCreator].map(([name, fams]) => {
      const famArr = [...fams.values()].map((v) => v.sort((a, b) => boardScore(b) - boardScore(a)));
      famArr.sort((a, b) => bestOf(b) - bestOf(a));
      return { name, famArr, top: Math.max(...famArr.map(bestOf)) };
    }).sort((a, b) => b.top - a.top);

    if (!openCreators.size && !q) creators.slice(0, 5).forEach((c) => openCreators.add(c.name));
    visibleFamilies = creators.flatMap((c) => c.famArr);

    const box = $("model-list");
    box.replaceChildren();
    if (!creators.length) box.append(el("div", { class: "no-result" }, "当前榜单下没有匹配的模型"));

    for (const c of creators) {
      const count = c.famArr.reduce((n, f) => n + f.length, 0);
      const d = el("details", { class: "creator", "data-creator": c.name });
      d.open = !!q || openCreators.has(c.name);
      d.addEventListener("toggle", () => { if (!q) d.open ? openCreators.add(c.name) : openCreators.delete(c.name); });
      d.append(el("summary", {}, c.name, el("span", { class: "sel-count", "data-selcount": c.name }), el("span", { class: "count" }, String(count))));
      for (const fam of c.famArr) {
        if (fam.length > 1) {
          d.append(el("label", { class: "item family" },
            el("input", { type: "checkbox", "data-family": fam[0].fkey, onchange: (e) => famToggle(fam, e.target.checked) }),
            el("span", { class: "nm", "data-n": `· ${fam.length} 档`, text: fam[0].family }),
            el("span", { class: "ix", text: fmtBoardVal(fam[0]) })));
          for (const m of fam) d.append(itemRow(m, true));
        } else d.append(itemRow(fam[0], false));
      }
      box.append(d);
    }
    $("side-count").textContent = `${M[activeBoard]?.zh || activeBoard}：${list.length} / ${pool.length} · 已选 ${selected.length}`;
    $("btn-clear").hidden = selected.length === 0;
    syncChecks();
  }

  function itemRow(m, isVariant) {
    const hasCodex = m.codex && m.codex.count7d > 0;
    return el("label", { class: "item" + (isVariant ? " variant" : ""), title: m.name },
      el("input", { type: "checkbox", "data-slug": m.slug, onchange: (e) => toggle(m.slug, e.target.checked) }),
      el("span", { class: "nm", text: isVariant ? m.variant || "默认" : m.name }),
      NEW_SLUGS.has(m.slug) ? el("span", { class: "new" }, "NEW") : null,
      hasCodex ? el("span", { class: "src-badge both", title: `Codex 7 天评分 ${m.codex.avg7d}/10（${m.codex.count7d} 票）` }, `🗳${m.codex.avg7d}`) : null,
      el("span", { class: "ix", text: fmtBoardVal(m) }));
  }

  function famToggle(fam, on) {
    const slugs = fam.map((m) => m.slug);
    setSelected(on ? [...selected, ...slugs] : selected.filter((s) => !slugs.includes(s)));
  }

  function syncChecks() {
    const set = new Set(selected);
    document.querySelectorAll("#model-list input[data-slug]").forEach((i) => {
      i.checked = set.has(i.dataset.slug);
      i.closest(".item").classList.toggle("on", i.checked);
    });
    for (const fam of visibleFamilies) {
      if (fam.length < 2) continue;
      const i = document.querySelector(`#model-list input[data-family="${CSS.escape(fam[0].fkey)}"]`);
      if (!i) continue;
      const n = fam.filter((m) => set.has(m.slug)).length;
      i.checked = n === fam.length;
      i.indeterminate = n > 0 && n < fam.length;
    }
    document.querySelectorAll("[data-selcount]").forEach((s) => {
      const n = selected.filter((sl) => BY_SLUG.get(sl)?.creator === s.dataset.selcount).length;
      s.textContent = n ? `已选 ${n}` : "";
    });
    $("side-count").textContent = $("side-count").textContent.replace(/已选 \d+/, "已选 " + selected.length);
    $("btn-clear").hidden = selected.length === 0;
  }

  /* ------------------------------ Arena 主区域 ------------------------------ */
  function sortedSelected() {
    const arr = selected.map((s) => BY_SLUG.get(s));
    const top = new Map();
    arr.forEach((m) => top.set(m.fkey, Math.max(top.get(m.fkey) ?? -1, textElo(m) ?? boardScore(m) ?? -1)));
    return arr.sort((a, b) => top.get(b.fkey) - top.get(a.fkey)
      || (a.fkey < b.fkey ? -1 : a.fkey > b.fkey ? 1 : 0)
      || effortRank(b) - effortRank(a)
      || (textElo(b) ?? -1) - (textElo(a) ?? -1));
  }

  function renderArenaMain() {
    const showCompare = selected.length > 0 && !browseMode;
    $("arena-browse").hidden = showCompare;
    $("result").hidden = !showCompare;
    window.updateCommunityModels(selected.map((s) => BY_SLUG.get(s)));
    if (!showCompare) {
      renderLeaderboardTable();
      return;
    }
    const ms = sortedSelected();
    renderChips(ms);
    renderVerdict(ms);
    renderCIChart(ms);
    renderScatter(ms);
    renderScenarios(ms);
    renderCharts(ms);
  }

  /* ---------- Arena 交互式总榜（默认首屏） ---------- */
  function renderLeaderboardTable() {
    const board = activeBoard;
    const def = M[board] || {};
    $("lb-title").textContent = def.full || board;
    const arenaMeta = DATA.meta.sources?.arena;
    const rows = MODELS.filter((m) => boardScore(m, board) != null)
      .sort((a, b) => boardScore(b, board) - boardScore(a, board));

    $("lb-sub").textContent = `共 ${rows.length} 个模型 · 数据更新至 ${arenaMeta?.latestPublishDate || "—"} · 点击任意行勾选对比` +
      (selected.length ? `（已选 ${selected.length} 个）` : "");
    $("lb-score-head").textContent = `${def.zh || board} (95% CI)`;

    $("lb-board-pills").replaceChildren(...[
      ...QUICK_BOARDS.map((b) => el("button", {
        class: "tab" + (b === board ? " on" : ""),
        onclick: () => switchBoard(b),
      }, M[b]?.zh || b)),
      selected.length ? el("button", { class: "btn btn-primary btn-sm", onclick: () => { browseMode = false; renderArenaMain(); } }, `对比已选 (${selected.length}) →`) : null,
    ].filter(Boolean));

    const set = new Set(selected);
    const limit = lbShowAll ? rows.length : Math.min(50, rows.length);
    const tb = $("lb-body");
    tb.replaceChildren();
    for (let i = 0; i < limit; i++) {
      const m = rows[i];
      const on = set.has(m.slug);
      const half = ciHalf(m, board);
      const webTxt = m.metrics["Arena WebDev"] ?? "—";
      const agentTxt = m.metrics["Arena Agent"] != null ? `${m.metrics["Arena Agent"]}%` : "—";
      const textTxt = m.metrics["Arena Text"] ?? "—";
      const codexTxt = m.codex && m.codex.count7d > 0 ? `${m.codex.avg7d}/10 (${m.codex.count7d})` : "—";
      const tr = el("tr", { class: on ? "on" : "", onclick: (e) => {
        if (e.target.tagName === "INPUT") return;
        toggle(m.slug, !set.has(m.slug), { enterCompare: false });
      } },
        el("td", { class: "col-chk" }, el("input", {
          type: "checkbox", checked: on,
          onchange: (e) => toggle(m.slug, e.target.checked, { enterCompare: false }),
        })),
        el("td", { class: "col-rk" }, String(i + 1)),
        el("td", {}, el("b", {}, m.name)),
        el("td", {}, m.creator),
        el("td", { class: "num" }, el("b", {}, fmtBoardVal(m, board)), half != null ? el("span", { class: "ci-sub" }, `±${half}`) : null),
        el("td", { class: "num " + (webTxt === "—" ? "na" : "") }, webTxt),
        el("td", { class: "num " + (agentTxt === "—" ? "na" : "") }, agentTxt),
        el("td", { class: "num " + (textTxt === "—" ? "na" : "") }, textTxt),
        el("td", { class: "num " + (codexTxt === "—" ? "na" : "") }, codexTxt),
      );
      tb.append(tr);
    }

    const foot = $("lb-foot");
    foot.replaceChildren(...[
      el("span", {}, `显示前 ${limit} / ${rows.length} 个模型`),
      rows.length > 50 ? el("button", { class: "btn btn-sm", onclick: () => { lbShowAll = !lbShowAll; renderLeaderboardTable(); } }, lbShowAll ? "收起至前 50" : `展开全部 ${rows.length} 个`) : null,
    ].filter(Boolean));
  }

  function switchBoard(b) {
    activeBoard = b;
    if (CI_BOARDS.includes(b)) ciBoard = b;
    lbShowAll = false;
    $("arena-board").value = b;
    buildCreatorFilter();
    buildPresets();
    buildList();
    renderArenaMain();
  }

  /* ---------- Chips、卡片与显著性解读 ---------- */
  const ciHalf = (m, key) => {
    const c = m.ci?.[key];
    return c ? Math.round(((c[1] - c[0]) / 2) * 10) / 10 : null;
  };
  const ciOverlap = (a, b, key) => {
    const ca = a.ci?.[key], cb = b.ci?.[key];
    if (!ca || !cb) return null;
    return ca[0] <= cb[1] && cb[0] <= ca[1];
  };

  function renderChips(ms) {
    const groups = new Map();
    ms.forEach((m) => { if (!groups.has(m.fkey)) groups.set(m.fkey, []); groups.get(m.fkey).push(m); });
    $("chips").replaceChildren(...[...groups.values()].map((g) => {
      const multi = g.length > 1 || shortVar(g[0]);
      return el("span", { class: "chip", style: `border-left-color:${colorFor(g[0].slug)}` },
        el("b", {}, g[0].family),
        multi ? g.map((m) => el("span", { class: "vtag", title: m.name }, shortVar(m) || "默认", el("button", { title: "移除", onclick: () => toggle(m.slug, false) }, "×"))) : null,
        !multi ? el("button", { class: "chip-x", title: "移除", onclick: () => toggle(g[0].slug, false) }, "×") : null,
        g.length > 1 ? el("button", { class: "chip-x", title: "移除整个系列", onclick: () => setSelected(selected.filter((s) => BY_SLUG.get(s).fkey !== g[0].fkey)) }, "⊗") : null);
    }));
  }

  function renderVerdict(ms) {
    const cards = [];
    const card = (cls, title, big, m, sub) => el("div", { class: "card " + cls },
      el("div", { class: "k" }, title), el("div", { class: "v" }, big),
      el("div", { class: "who", title: m.name }, el("span", { class: "swatch", style: `background:${colorFor(m.slug)}` }), shortName(m)),
      el("div", { class: "sub2" }, sub));
    const bestOf = (key) => ms.filter((m) => val(m, key) != null).sort((a, b) => val(b, key) - val(a, key));

    const byCode = bestOf("Arena Coding");
    if (byCode.length) {
      const w = byCode[0], half = ciHalf(w, "Arena Coding");
      cards.push(card("c-top", "💻 代码榜最高", w.metrics["Arena Coding"], w,
        half != null ? `95% CI ±${half} · Arena Coding Elo` : "Arena 盲测代码分类 Elo"));
    }
    const byWeb = bestOf("Arena WebDev");
    if (byWeb.length) {
      const w = byWeb[0], half = ciHalf(w, "Arena WebDev");
      cards.push(card("c-fast", "🌐 WebDev 擂台最高", w.metrics["Arena WebDev"], w,
        half != null ? `95% CI ±${half} · 前端与代码构建` : "Arena WebDev 盲测 Elo"));
    }
    const byAgent = bestOf("Arena Agent");
    const byText = bestOf("Arena Text");
    if (byAgent.length) {
      const w = byAgent[0], cost = w.metrics["Arena Agent Cost P50"];
      cards.push(card("c-value", "🤖 Agent 真实任务最高", `${w.metrics["Arena Agent"]}%`, w,
        cost ? `中位单任务成本 ${cost}` : "Arena Agent 真实编程任务"));
    } else if (byText.length) {
      const w = byText[0], half = ciHalf(w, "Arena Text");
      cards.push(card("c-value", "🏆 文本总榜最高", w.metrics["Arena Text"], w,
        [half != null ? `95% CI ±${half}` : "", w.arenaRank ? `总榜 #${w.arenaRank}` : ""].filter(Boolean).join(" · ")));
    }
    const byCodex = bestOf("Codex 7d Rating");
    if (byCodex.length) {
      const w = byCodex[0], v7 = w.metrics["Codex 7d Votes"] || "0";
      cards.push(card("c-cheap", "🗳 Codex 社区 7 天最高", `${w.metrics["Codex 7d Rating"]} / 10`, w,
        `近 7 天 ${v7} 票` + (Number(v7) < 5 ? "（小样本）" : "")));
    } else if (byAgent.length && byText.length) {
      const w = byText[0], half = ciHalf(w, "Arena Text");
      cards.push(card("c-cheap", "🏆 文本总榜最高", w.metrics["Arena Text"], w,
        [half != null ? `95% CI ±${half}` : "", w.arenaRank ? `总榜 #${w.arenaRank}` : ""].filter(Boolean).join(" · ")));
    } else {
      const bySC = bestOf("Arena Style Control");
      if (bySC.length) {
        const w = bySC[0], delta = w.metrics["Arena Style Delta"];
        cards.push(card("c-cheap", "🎯 样式控制最高", w.metrics["Arena Style Control"], w, delta ? `相对文本总榜 ${delta} Elo` : "去除回复长度与格式偏置"));
      }
    }
    $("cards").replaceChildren(...cards);

    const parts = [];
    const primaryKey = bestOf(activeBoard).length >= 2 ? activeBoard : (byCode.length >= 2 ? "Arena Coding" : "Arena Text");
    const byPri = bestOf(primaryKey);
    if (byPri.length >= 2) {
      const a = byPri[0], b = byPri[1];
      const gap = (val(a, primaryKey) - val(b, primaryKey)).toFixed(1);
      const unit = primaryKey === "Arena Agent" ? "%" : " Elo";
      const ov = ciOverlap(a, b, primaryKey);
      if (ov === false) parts.push(`在「${M[primaryKey]?.zh || primaryKey}」中，${shortName(a)} 领先 ${shortName(b)} ${gap}${unit}，且 95% 置信区间不重叠（统计显著）。`);
      else if (ov === true) parts.push(`在「${M[primaryKey]?.zh || primaryKey}」中，${shortName(a)} 虽高于 ${shortName(b)} ${gap}${unit}，但两者 95% 置信区间重叠，统计上难以明确分出胜负。`);
    }
    if (byCode.length && byWeb.length && byCode[0].slug !== byWeb[0].slug) {
      parts.push(`代码分类 #1 为 ${shortName(byCode[0])}，而 WebDev 前端构建 #1 为 ${shortName(byWeb[0])}。`);
    }
    if (!parts.length) parts.push("可继续在左侧勾选更多模型进行多维对比，或切换到顶部「Codex 社区投票」查看 14 天体感趋势。");
    $("insight").textContent = parts.join(" ");
  }

  /* ---------- 95% 置信区间排位图（支持切换代码/WebDev/Agent/文本/中文） ---------- */
  function renderCIChart(ms) {
    $("ci-tabs").replaceChildren(...CI_BOARDS.map((b) =>
      el("button", { class: "tab" + (b === ciBoard ? " on" : ""), onclick: () => { ciBoard = b; renderCIChart(ms); } }, M[b]?.zh || b)));
    $("ci-title").textContent = `${M[ciBoard]?.zh || ciBoard} 95% 置信区间`;

    const box = $("ci-chart");
    const items = ms.filter((m) => val(m, ciBoard) != null)
      .map((m) => {
        const score = val(m, ciBoard);
        const ci = m.ci?.[ciBoard] || [score, score];
        return { m, score, lo: ci[0], hi: ci[1] };
      })
      .sort((a, b) => b.score - a.score);

    if (!items.length) {
      return box.replaceChildren(el("p", { class: "hint pad" }, `所选模型暂无「${M[ciBoard]?.zh || ciBoard}」数据`));
    }

    const minV = Math.min(...items.map((x) => x.lo));
    const maxV = Math.max(...items.map((x) => x.hi));
    const pad = Math.max((maxV - minV) * 0.14, ciBoard === "Arena Agent" ? 2 : 8);
    const x0 = minV - pad, x1 = maxV + pad;
    const pct = (v) => ((v - x0) / (x1 - x0 || 1)) * 100;
    const suffix = ciBoard === "Arena Agent" ? "%" : "";

    const list = el("div", { class: "ci-list" });
    items.forEach((it, idx) => {
      const half = Math.round(((it.hi - it.lo) / 2) * 10) / 10;
      const c = colorFor(it.m.slug);
      const tiedWithTop = idx > 0 && it.hi >= items[0].lo;
      list.append(el("div", { class: "ci-row", title: `${it.m.name}\n${M[ciBoard]?.zh}: ${it.score}${suffix} (95% CI: ${it.lo} ~ ${it.hi})` },
        el("div", { class: "ci-name" },
          el("span", { class: "swatch", style: `background:${c}` }),
          el("span", { class: "nm" }, shortName(it.m))),
        el("div", { class: "ci-track" },
          el("span", { class: "ci-bar", style: `left:${pct(it.lo)}%;width:${Math.max(1.5, pct(it.hi) - pct(it.lo))}%;background:${c}` }),
          el("span", { class: "ci-dot", style: `left:${pct(it.score)}%;background:${c}` })),
        el("div", { class: "ci-val" },
          `${it.score}${suffix}`,
          el("small", {}, half > 0 ? ` ±${half}` : ""),
          tiedWithTop ? el("span", { class: "tie-tag", title: "与当前第一名 95% 置信区间重叠" }, "重叠") : null)));
    });
    box.replaceChildren(list);
  }

  /* ---------- 双维散点图 ---------- */
  const SCATTER_MODES = [
    { id: "code_webdev", name: "代码 vs WebDev", x: "Arena Coding", y: "Arena WebDev", diag: false,
      hint: "横轴为 Arena 代码分类 Elo，纵轴为 WebDev 前端构建 Elo，右上角为全栈编码双强" },
    { id: "style", name: "总榜 vs 样式控制", x: "Arena Text", y: "Arena Style Control", diag: true,
      hint: "虚线为 y = x；落在上方 = 去风格偏置后更强，落在下方 = 较依赖长回复/排版" },
    { id: "code_zh", name: "代码 vs 中文", x: "Arena Coding", y: "Arena Chinese", diag: false,
      hint: "横轴为 Arena 代码 Elo，纵轴为 Arena 中文 Elo，右上角为双强" },
    { id: "codex", name: "代码 vs 社区投票", x: "Arena Coding", y: "Codex 7d Rating", diag: false,
      hint: "对照 Arena 代码盲测 Elo 与 Codex Radar 7 天社区体感评分（1–10 分）" },
  ];

  function renderScatter(ms) {
    $("scatter-tabs").replaceChildren(...SCATTER_MODES.map((mode) =>
      el("button", { class: "tab" + (mode.id === scatterMode ? " on" : ""), onclick: () => { scatterMode = mode.id; renderScatter(ms); } }, mode.name)));
    const spec = SCATTER_MODES.find((m) => m.id === scatterMode) || SCATTER_MODES[0];
    $("scatter-title").textContent = spec.name;
    $("scatter-hint").textContent = spec.hint;

    const pts = ms.filter((m) => val(m, spec.x) != null && val(m, spec.y) != null)
      .map((m) => ({ m, x: val(m, spec.x), y: val(m, spec.y) }));
    const W = 560, H = 310, L = 48, R = 18, T = 16, B = 40;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const S = (tag, a, txt, parent = svg) => {
      const n = document.createElementNS(svg.namespaceURI, tag);
      for (const k in a) n.setAttribute(k, a[k]);
      if (txt != null) n.textContent = txt;
      parent.append(n); return n;
    };

    if (!pts.length) {
      S("text", { x: W / 2, y: H / 2, class: "note" }, `所选模型暂无同时包含「${M[spec.x]?.zh}」与「${M[spec.y]?.zh}」的数据`);
      return $("scatter").replaceChildren(svg);
    }

    let xmin = Math.min(...pts.map((p) => p.x)), xmax = Math.max(...pts.map((p) => p.x));
    let ymin = Math.min(...pts.map((p) => p.y)), ymax = Math.max(...pts.map((p) => p.y));
    if (spec.diag) {
      const lo = Math.min(xmin, ymin), hi = Math.max(xmax, ymax);
      xmin = ymin = lo; xmax = ymax = hi;
    }
    const padX = Math.max((xmax - xmin) * 0.18, spec.x.includes("Codex") ? 0.8 : 15);
    const padY = Math.max((ymax - ymin) * 0.18, spec.y.includes("Codex") ? 0.8 : 15);
    xmin -= padX; xmax += padX; ymin -= padY; ymax += padY;
    if (spec.y.includes("Codex")) { ymin = Math.max(0, ymin); ymax = Math.min(10.5, ymax); }

    const X = (v) => L + ((v - xmin) / (xmax - xmin)) * (W - L - R);
    const Y = (v) => H - B - ((v - ymin) / (ymax - ymin)) * (H - T - B);
    const ticks = (lo, hi, count = 4) => {
      const raw = (hi - lo) / count;
      const mag = 10 ** Math.floor(Math.log10(raw || 1));
      const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw) || raw;
      const out = [];
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(Math.round(v * 100) / 100);
      return out;
    };

    for (const y of ticks(ymin, ymax, 4)) {
      S("line", { x1: L, x2: W - R, y1: Y(y), y2: Y(y), class: "grid" });
      S("text", { x: L - 6, y: Y(y) + 4, "text-anchor": "end" }, y);
    }
    for (const x of ticks(xmin, xmax, 4)) {
      S("line", { x1: X(x), x2: X(x), y1: T, y2: H - B, class: "grid" });
      S("text", { x: X(x), y: H - B + 16, "text-anchor": "middle" }, x);
    }
    S("text", { x: (L + W - R) / 2, y: H - 5, "text-anchor": "middle" }, `${M[spec.x]?.zh} →`);
    S("text", { x: 13, y: (T + H - B) / 2, transform: `rotate(-90 13 ${(T + H - B) / 2})`, "text-anchor": "middle" }, `${M[spec.y]?.zh} →`);

    if (spec.diag) {
      const d0 = Math.max(xmin, ymin), d1 = Math.min(xmax, ymax);
      if (d1 > d0) S("line", { x1: X(d0), y1: Y(d0), x2: X(d1), y2: Y(d1), class: "front-line" });
    }

    // Reserve dot bounding boxes so labels never cover dots
    const boxes = pts.map((p) => ({ x: X(p.x) - 8, y: Y(p.y) - 8, w: 16, h: 16 }));
    const hit = (b) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);

    pts.forEach((p) => {
      const c = colorFor(p.m.slug);
      const node = S("circle", { cx: X(p.x), cy: Y(p.y), r: 6, fill: c, stroke: "#fff", "stroke-width": 1.6 });
      S("title", {}, `${p.m.name}\n${M[spec.x]?.zh}: ${p.x}\n${M[spec.y]?.zh}: ${p.y}`, node);
    });

    [...pts].sort((a, b) => b.y - a.y).forEach((p) => {
      const cx = X(p.x), cy = Y(p.y);
      const label = p.m.family.length > 18 ? p.m.family.slice(0, 17) + "…" : p.m.family;
      const w = label.length * 6.4 + 6;
      const cands = [
        [10, 4, "start"], [-10, 4, "end"], [0, -12, "middle"], [0, 20, "middle"],
        [10, -10, "start"], [-10, -10, "end"], [10, 18, "start"], [-10, 18, "end"],
      ];
      for (const cd of cands) {
        const bx = cd[2] === "start" ? cx + cd[0] : cd[2] === "end" ? cx + cd[0] - w : cx - w / 2;
        const b = { x: bx, y: cy + cd[1] - 11, w, h: 14 };
        if (b.x < L + 2 || b.x + b.w > W - 4 || b.y < T + 2 || b.y + b.h > H - B - 2 || hit(b)) continue;
        boxes.push(b);
        S("text", { x: cx + cd[0], y: cy + cd[1], "text-anchor": cd[2], class: "lbl" }, label);
        break;
      }
    });
    $("scatter").replaceChildren(svg);
  }

  /* ---------- 按场景选 ---------- */
  const SCENARIOS = [
    ["🏆 综合对话（Text）", "Arena Text"],
    ["🎯 去风格偏置（Style Control）", "Arena Style Control"],
    ["🔥 困难提示词（Hard Prompts）", "Arena Hard Prompts"],
    ["💻 代码能力（Coding）", "Arena Coding"],
    ["🌐 前端 / WebDev", "Arena WebDev"],
    ["🧮 数学推理（Math）", "Arena Math"],
    ["✍️ 创意写作（Creative Writing）", "Arena Creative Writing"],
    ["📋 指令遵循（Instruction Following）", "Arena Instruction Following"],
    ["🇨🇳 中文能力（Chinese）", "Arena Chinese"],
    ["🧠 专家级任务（Expert）", "Arena Expert"],
    ["💬 多轮对话（Multi-Turn）", "Arena Multi-Turn"],
    ["👁 多模态视觉（Vision）", "Arena Vision"],
    ["🔍 联网搜索（Search）", "Arena Search"],
    ["📄 文档理解（Document）", "Arena Document"],
    ["🤖 Agent 真实任务", "Arena Agent"],
    ["🗳 Codex 社区 7 天评分", "Codex 7d Rating"],
  ];

  function renderScenarios(ms) {
    const box = $("scenarios");
    box.replaceChildren();
    const rows = [];
    for (const [title, label] of SCENARIOS) {
      const c = ms.filter((m) => val(m, label) != null).sort((a, b) => val(b, label) - val(a, label));
      if (c.length < 1 || (c.length < 2 && ms.length > 1)) continue;
      rows.push({ title, label, c });
    }
    $("scen-panel").hidden = !rows.length;
    if (!rows.length) return;

    const winners = new Set(rows.map((r) => r.c[0].slug));
    $("scen-hint").textContent = winners.size === 1
      ? `${shortName(rows[0].c[0])} 在这 ${rows.length} 项榜单中均排第一。`
      : `这 ${rows.length} 项榜单的榜首来自 ${winners.size} 个模型，可按场景取舍。`;

    const tbl = el("table", { class: "scen" },
      el("thead", {}, el("tr", {}, el("th", {}, "场景 / 榜单"), el("th", {}, "🥇 第一"), el("th", {}, "🥈 第二"), el("th", {}, "领先"))));
    const tb = el("tbody");
    rows.forEach(({ title, label, c }) => {
      const gap = c.length > 1 ? val(c[0], label) - val(c[1], label) : null;
      const sig = c.length > 1 ? ciOverlap(c[0], c[1], label) === false : false;
      const fmtVal = (m) => label === "Arena Agent" ? `${m.metrics[label]}%`
        : label === "Codex 7d Rating" ? `${m.metrics[label]}/10` : m.metrics[label];
      const cell = (m) => m
        ? el("td", {}, el("span", { class: "swatch", style: `background:${colorFor(m.slug)}` }), el("span", { class: "nm", title: m.name }, shortName(m)), el("b", { class: "sc" }, fmtVal(m)))
        : el("td", { class: "na" }, "—");
      const gapText = gap == null ? "—" : gap === 0 ? "持平" : `+${+gap.toFixed(1)}` + (sig ? " (显著)" : "");
      tb.append(el("tr", {}, el("th", { title: label }, title), cell(c[0]), cell(c[1]), el("td", { class: "gap" }, gapText)));
    });
    tbl.append(tb);
    box.append(tbl);
  }

  /* ---------- 指标对比柱状图 ---------- */
  const TABS = [
    ["core", "代码与核心", ["Arena Coding", "Arena WebDev", "Arena Agent", "Arena Agent Cost P50", "Arena Text", "Arena Style Control", "Arena Style Delta", "Arena Hard Prompts", "Codex 7d Rating"]],
    ["lang", "语言与细分", ["Arena Chinese", "Arena English", "Arena Math", "Arena Creative Writing", "Arena Instruction Following", "Arena Multi-Turn", "Arena Longer Query", "Arena Expert"]],
    ["spec", "专项擂台", ["Arena WebDev", "Arena Vision", "Arena Search", "Arena Document", "Arena Agent", "Arena Agent Cost P50", "Arena Agent Output Tokens P50"]],
    ["all", "全部数值", null],
    ["feat", "特性与来源", null],
  ];
  const unitOf = (label) => (DATA.metrics.find((r) => r.label === label) || {}).unit || "";

  function renderCharts(ms) {
    $("tabs").replaceChildren(...TABS.map(([id, name]) =>
      el("button", { class: "tab" + (id === activeTab ? " on" : ""), onclick: () => { activeTab = id; renderCharts(ms); } }, name)));
    const box = $("charts");
    const spec = TABS.find((t) => t[0] === activeTab);
    box.className = "charts" + (activeTab === "feat" ? " feat" : "");
    if (activeTab === "feat") return box.replaceChildren(featureTable(ms));

    const labels = activeTab === "all"
      ? metricRows().filter((r) => !M[r.label]?.text).map((r) => r.label)
      : spec[2];
    const cards = labels.filter((l) => ms.some((m) => val(m, l) != null)).map((l) => barCard(l, ms));
    box.replaceChildren(...(cards.length ? cards : [el("p", { class: "hint pad" }, "所选模型在此分类下暂无数据")]));
  }

  function barCard(label, ms) {
    const def = M[label] || {}, unit = unitOf(label);
    const items = ms.map((m) => ({ m, v: val(m, label) })).filter((x) => x.v != null)
      .sort((a, b) => (def.dir === "low" ? a.v - b.v : def.dir === "high" ? b.v - a.v : a.m.name.localeCompare(b.m.name)));
    const lo = Math.min(...items.map((x) => x.v)), hi = Math.max(...items.map((x) => x.v));
    const trunc = items.length >= 2 && lo > 0 && lo / hi > 0.6 && hi !== lo;
    const base = trunc ? Math.max(0, lo - (hi - lo) * 0.6) : Math.min(0, lo);
    const bestV = def.dir === "low" ? lo : hi;

    const card = el("div", { class: "bc" },
      el("div", { class: "bc-h" }, el("b", {}, def.full || def.zh || label), unit ? el("span", { class: "u" }, unit) : null,
        el("span", { class: "dirt" }, def.dir === "low" ? "越低越好" : def.dir === "high" ? "越高越好" : "")));

    items.forEach(({ m, v }) => {
      const best = !!def.dir && items.length > 1 && v === bestV && hi !== lo;
      const pct = hi === base ? 100 : Math.max(3, ((v - base) / (hi - base)) * 100);
      const half = ciHalf(m, label);
      let display = m.metrics[label];
      if (label === "Arena Agent") display += "%";
      else if (half != null) display += ` ±${half}`;
      else if (label === "Codex 7d Rating" && m.metrics["Codex 7d Votes"]) display += ` (${m.metrics["Codex 7d Votes"]}票)`;

      card.append(el("div", { class: "br" },
        el("span", { class: "nm", title: m.name }, shortName(m)),
        el("span", { class: "tr" }, el("span", { class: "fill", style: `width:${pct}%;background:${colorFor(m.slug)}` })),
        el("span", { class: "vl" + (best ? " best" : "") }, best ? "★ " : "", display)));
    });
    const miss = ms.length - items.length;
    const notes = [trunc ? `轴自 ${+base.toPrecision(4)} 起（便于看出差距）` : "", miss ? `${miss} 个模型无此数据` : ""].filter(Boolean).join(" · ");
    if (notes) card.append(el("div", { class: "bc-note" }, notes));
    return card;
  }

  function featureTable(ms) {
    const t = el("table", { class: "feat-t" },
      el("thead", {}, el("tr", {},
        el("th", {}, "模型"), el("th", {}, "厂商"), el("th", {}, "数据来源"),
        el("th", {}, "权重许可"), el("th", {}, "Arena 排名"), el("th", {}, "Text 95% CI"), el("th", {}, "榜单日期"))));
    const tb = el("tbody");
    ms.forEach((m) => {
      const ci = m.ci?.["Arena Text"];
      tb.append(el("tr", {},
        el("th", { title: m.name },
          el("span", { class: "swatch", style: `background:${colorFor(m.slug)}` }),
          el("a", { href: m.sourceUrl || "https://arena.ai/leaderboard", target: "_blank", rel: "noopener noreferrer" }, shortName(m))),
        el("td", {}, m.creator),
        el("td", {}, m.metrics.Sources || "—"),
        el("td", {}, m.metrics.License || "—"),
        el("td", {}, m.arenaRank ? `#${m.arenaRank}` : "—"),
        el("td", {}, ci ? `[${ci[0]}, ${ci[1]}]` : "—"),
        el("td", {}, m.arenaPublishDate || DATA.meta.sources?.codexradar?.day || "—")));
    });
    t.append(tb);
    return t;
  }

  /* ============================== 视图 2：Codex Radar 社区投票 ============================== */
  const CODEX_PALETTE = ["#4f6bff", "#f5a524", "#12a150", "#e5484d", "#8e4ec6", "#0ea5b7", "#d6409f", "#7c8a00"];
  function codexColor(slug) {
    const idx = codexSelected.indexOf(slug);
    return idx >= 0 ? CODEX_PALETTE[idx % CODEX_PALETTE.length] : "#8a92a8";
  }

  function ensureCodexDefaults() {
    codexSelected = codexSelected.filter((s) => BY_SLUG.get(s)?.codex);
    if (!codexSelected.length) {
      codexSelected = MODELS.filter((m) => m.codex && m.codex.count7d > 0)
        .sort((a, b) => b.codex.count7d - a.codex.count7d)
        .slice(0, 4)
        .map((m) => m.slug);
    }
  }

  function renderCodexPage() {
    ensureCodexDefaults();
    const meta = DATA.meta.sources?.codexradar;
    const allCodex = MODELS.filter((m) => m.codex);
    const rated = allCodex.filter((m) => m.codex.count7d > 0);
    $("codex-page-sub").textContent =
      `数据截至 ${meta?.day || "最新"} · 共 ${rated.length} 个有投票档位（总计 ${allCodex.length} 档）· 勾选任意行联动下方 14 天趋势图`;

    const presets = [
      ["🔥 热门高票 Top 5", () => rated.slice().sort((a, b) => b.codex.count7d - a.codex.count7d).slice(0, 5)],
      ["⭐ 7 天高分 Top 5 (≥5票)", () => rated.filter((m) => m.codex.count7d >= 5).sort((a, b) => b.codex.avg7d - a.codex.avg7d).slice(0, 5)],
      ["⚡ GPT-6.2 Sol 全档位", () => rated.filter((m) => /gpt-6\.2 sol/i.test(m.codex.group)).sort((a, b) => effortRank(b) - effortRank(a))],
      ["🔀 双源对照（有 Arena 分）", () => rated.filter((m) => textElo(m) != null).sort((a, b) => b.codex.count7d - a.codex.count7d).slice(0, 6)],
      ["清空曲线", () => []],
    ];
    $("codex-presets").replaceChildren(...presets.map(([t, f]) =>
      el("button", { class: "preset", onclick: () => { codexSelected = f().map((m) => m.slug); renderCodexPage(); } }, t)));

    renderCodexTrendChart();
    renderCodexTable(allCodex);
  }

  function renderCodexTrendChart() {
    const cm = codexSelected.map((s) => BY_SLUG.get(s)).filter((m) => m?.codex);
    const days = [...new Set(cm.flatMap((m) => (m.codex.history || []).map((h) => h.day)))].sort();
    const W = 900, H = 240, L = 40, R = 20, T = 16, B = 32;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const S = (tag, a, txt, parent = svg) => {
      const n = document.createElementNS(svg.namespaceURI, tag);
      for (const k in a) n.setAttribute(k, a[k]);
      if (txt != null) n.textContent = txt;
      parent.append(n); return n;
    };

    const hasAny = cm.some((m) => (m.codex.history || []).some((h) => h.average != null));
    if (!cm.length || !days.length || !hasAny) {
      S("text", { x: W / 2, y: H / 2, class: "note" }, "请在下方表格勾选模型档位以查看近 14 天社区评分趋势");
      return $("codex-trend").replaceChildren(svg);
    }

    const X = (i) => L + (days.length > 1 ? (i / (days.length - 1)) * (W - L - R) : (W - L - R) / 2);
    const Y = (v) => H - B - ((v - 1) / 9) * (H - T - B);
    for (const y of [2, 4, 6, 8, 10]) {
      S("line", { x1: L, x2: W - R, y1: Y(y), y2: Y(y), class: "grid" });
      S("text", { x: L - 6, y: Y(y) + 4, "text-anchor": "end" }, y);
    }
    const step = Math.max(1, Math.ceil(days.length / 8));
    days.forEach((day, i) => {
      if (i % step === 0 || i === days.length - 1) {
        S("text", { x: X(i), y: H - B + 16, "text-anchor": "middle" }, day.slice(5));
      }
    });

    cm.forEach((m) => {
      const col = codexColor(m.slug);
      const byDay = new Map((m.codex.history || []).map((h) => [h.day, h]));
      const pts = [];
      days.forEach((day, i) => {
        const h = byDay.get(day);
        if (h && h.average != null) pts.push({ i, day, avg: h.average, count: h.count });
      });
      if (pts.length >= 2) {
        S("polyline", { points: pts.map((p) => `${X(p.i)},${Y(p.avg)}`).join(" "), fill: "none", stroke: col, "stroke-width": 2.3, "stroke-linejoin": "round" });
      }
      pts.forEach((p) => {
        const dot = S("circle", { cx: X(p.i), cy: Y(p.avg), r: 3.8, fill: col, stroke: "#fff", "stroke-width": 1.2 });
        S("title", {}, `${shortName(m)} · ${p.day}\n评分 ${p.avg.toFixed(1)} / 10（${p.count} 票）`, dot);
      });
    });

    const legend = el("div", { class: "legend-row" }, ...cm.map((m) =>
      el("span", { class: "lg" }, el("i", { style: `background:${codexColor(m.slug)}` }), shortName(m),
        m.codex.avg7d != null ? ` (${m.codex.avg7d.toFixed(1)})` : "")));
    $("codex-trend").replaceChildren(svg, legend);
  }

  function renderCodexTable(allCodex) {
    const q = $("codex-search").value.trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    const hideZero = $("codex-hide-zero").checked;
    const sortBy = $("codex-sort").value;

    let rows = allCodex.filter((m) => {
      if (hideZero && m.codex.count7d === 0 && m.codex.count24h === 0) return false;
      const hay = (m.name + " " + m.codex.label + " " + m.codex.group).toLowerCase();
      return terms.every((t) => hay.includes(t));
    });

    if (sortBy === "votes") rows.sort((a, b) => b.codex.count7d - a.codex.count7d || (b.codex.avg7d ?? -1) - (a.codex.avg7d ?? -1));
    else if (sortBy === "rating") rows.sort((a, b) => (b.codex.avg7d ?? -1) - (a.codex.avg7d ?? -1) || b.codex.count7d - a.codex.count7d);
    else rows.sort((a, b) => a.codex.group.localeCompare(b.codex.group) || effortRank(b) - effortRank(a));

    $("codex-count").textContent = `显示 ${rows.length} / ${allCodex.length} 个档位 · 已勾选趋势曲线 ${codexSelected.length} 条`;

    const set = new Set(codexSelected);
    const tb = $("codex-body");
    tb.replaceChildren();
    let lastGroup = null;

    const toggleCodex = (slug, on) => {
      codexSelected = on ? [...new Set([...codexSelected, slug])] : codexSelected.filter((s) => s !== slug);
      renderCodexTrendChart();
      renderCodexTable(allCodex);
    };

    rows.forEach((m) => {
      if (sortBy === "group" && m.codex.group !== lastGroup) {
        lastGroup = m.codex.group;
        tb.append(el("tr", { class: "group-row" }, el("td", { colspan: "8" }, lastGroup)));
      }
      const c = m.codex;
      const on = set.has(m.slug);
      const histVals = (c.history || []).map((h) => h.average).filter((v) => v != null);
      const range = histVals.length ? `${Math.min(...histVals).toFixed(1)} ~ ${Math.max(...histVals).toFixed(1)}` : "—";
      const col = on ? codexColor(m.slug) : "var(--accent)";
      const rateCell = c.avg7d != null
        ? el("span", { class: "rate-bar" },
            el("b", {}, c.avg7d.toFixed(1)),
            el("span", { class: "rate-track" }, el("span", { class: "rate-fill", style: `width:${(c.avg7d / 10) * 100}%;background:${col}` })))
        : el("span", { class: "na" }, "—");

      tb.append(el("tr", { class: on ? "on" : "", onclick: (e) => { if (e.target.tagName !== "INPUT") toggleCodex(m.slug, !on); } },
        el("td", { class: "col-chk" }, el("input", { type: "checkbox", checked: on, onchange: (e) => toggleCodex(m.slug, e.target.checked) })),
        el("td", {}, on ? el("span", { class: "swatch", style: `background:${col};margin-right:6px` }) : null, el("b", {}, shortName(m))),
        el("td", {}, rateCell),
        el("td", { class: "num " + (c.count7d < 5 ? "na" : "") }, c.count7d ? `${c.count7d} 票${c.count7d < 5 ? " (小样本)" : ""}` : "0"),
        el("td", { class: "num " + (c.avg24h == null ? "na" : "") }, c.avg24h != null ? `${c.avg24h.toFixed(1)} / 10` : "—"),
        el("td", { class: "num " + (!c.count24h ? "na" : "") }, c.count24h ? `${c.count24h} 票` : "0"),
        el("td", { class: "num " + (range === "—" ? "na" : "") }, range),
        el("td", { class: "num " + (m.metrics["Arena Text"] ? "" : "na") }, m.metrics["Arena Text"] ?? "—"),
      ));
    });
  }

  /* ------------------------------ 导出 / 分享 / 更新 ------------------------------ */
  function exportCsv() {
    const list = activeView === "codex" ? codexSelected.map((s) => BY_SLUG.get(s)).filter(Boolean) : sortedSelected();
    if (!list.length) return toast("请先勾选要导出的模型");
    const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const lines = [["指标", "Metric", "Unit", ...list.map((m) => m.name)].map(q).join(",")];
    for (const [label, value] of [
      ["抓取时间", DATA.meta.fetchedAt],
      ["Arena AI 榜单日期", DATA.meta.sources?.arena?.latestPublishDate || "未知"],
      ["Codex Radar 投票日期", DATA.meta.sources?.codexradar?.day || "未知"],
      ["数据来源", "https://arena.ai/leaderboard + https://codexradar.com/#community-vote"],
    ]) lines.push([label, "", "", ...list.map(() => value)].map(q).join(","));
    for (const r of metricRows()) {
      const raws = list.map((m) => m.metrics[r.label] ?? "");
      if (raws.every((x) => x === "")) continue;
      lines.push([(M[r.label] || {}).full || (M[r.label] || {}).zh || r.label, r.label, r.unit, ...raws].map(q).join(","));
    }
    const a = el("a", { href: URL.createObjectURL(new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" })), download: "ai-arena-compare.csv" });
    document.body.append(a); a.click(); a.remove();
  }

  async function share() {
    persist();
    try { await navigator.clipboard.writeText(location.href); toast("分享链接已复制"); }
    catch { toast("复制失败，请手动复制地址栏链接"); }
  }

  let toastTimer;
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }

  function showInfo() {
    const d = new Date(DATA.meta.fetchedAt);
    const arena = DATA.meta.sources?.arena;
    const codex = DATA.meta.sources?.codexradar;
    $("data-info").textContent = `Arena ${DATA.meta.arenaCount} · Codex 投票 ${DATA.meta.codexCount} · ${d.toLocaleString("zh-CN", { hour12: false })}`;
    $("method-summary").textContent =
      `Arena AI 官方榜单（最新 ${arena?.latestPublishDate || "—"}，${arena?.boards?.length || 0} 个分类） + Codex Radar 社区投票（${codex?.day || "—"}，${codex?.historyDays || 14} 天趋势）`;
    const boards = (arena?.boards || []).map((b) =>
      el("span", {}, M[b.key]?.full || M[b.key]?.zh || b.key, el("small", {}, `${b.config} · ${arena.publishDates?.[b.config] || ""}`)));
    boards.push(el("span", {}, "Codex 7d / 24h 社区投票", el("small", {}, `codexradar.com · ${codex?.day || ""}`)));
    $("method-boards").replaceChildren(...boards);
  }

  function applyData(d, { announce = false } = {}) {
    const oldSlugs = new Set(MODELS ? MODELS.map((m) => m.slug) : []);
    const prevSel = selected.slice();
    setData(d);
    NEW_SLUGS = oldSlugs.size ? new Set(MODELS.filter((m) => !oldSlugs.has(m.slug)).map((m) => m.slug)) : new Set();
    selected = prevSel.filter((s) => BY_SLUG.has(s));
    assignColors(selected);
    showInfo(); buildBoardSelect(); buildCreatorFilter(); buildPresets(); buildList();
    renderArenaMain();
    if (activeView === "codex") renderCodexPage();
    persist();
    if (announce) toast(`更新完成：共 ${MODELS.length} 个模型，新增 ${NEW_SLUGS.size}`);
  }

  let refreshing = false;
  function refresh() {
    if (refreshing) return;
    if (location.protocol === "file:") return toast("在线更新需要启动本地服务：node server.mjs");
    refreshing = true;
    const btn = $("btn-refresh"), bar = $("progress");
    btn.disabled = true; btn.textContent = "⏳ 更新中…";
    bar.hidden = false;
    const setP = (p) => { bar.querySelector(".progress-bar").style.width = (p.pct ?? 0) + "%"; bar.querySelector(".progress-msg").textContent = p.msg || ""; };
    setP({ msg: "连接服务 ...", pct: 0 });
    const es = new EventSource("/api/refresh");
    const finish = () => { refreshing = false; es.close(); btn.disabled = false; btn.textContent = "🔄 更新"; setTimeout(() => (bar.hidden = true), 600); };
    es.addEventListener("progress", (e) => setP(JSON.parse(e.data)));
    es.addEventListener("done", (e) => { finish(); applyData(JSON.parse(e.data), { announce: true }); });
    es.addEventListener("fail", (e) => { finish(); toast("更新失败：" + JSON.parse(e.data).message + "（已保留旧数据）"); });
    es.onerror = () => { if (refreshing) { finish(); toast("与本地服务断开，请确认 node server.mjs 正在运行"); } };
  }

  /* ------------------------------ 初始化 ------------------------------ */
  function init() {
    if (!window.ARENA_DATA) return toast("未找到本地快照数据，请运行 npm run update");
    setData(window.ARENA_DATA);
    showInfo(); buildBoardSelect(); buildCreatorFilter(); buildPresets();

    $("nav-arena").addEventListener("click", () => setView("arena"));
    $("nav-codex").addEventListener("click", () => setView("codex"));
    $("btn-guide").addEventListener("click", () => { $("guide-panel").hidden = !$("guide-panel").hidden; });
    $("btn-guide-close").addEventListener("click", () => { $("guide-panel").hidden = true; });
    $("btn-back-lb").addEventListener("click", () => { browseMode = true; renderArenaMain(); });
    $("arena-board").addEventListener("change", (e) => switchBoard(e.target.value));
    $("search").addEventListener("input", buildList);
    $("creator-filter").addEventListener("change", buildList);
    $("btn-clear").addEventListener("click", () => setSelected([]));
    $("btn-csv").addEventListener("click", exportCsv);
    $("btn-share").addEventListener("click", share);
    $("btn-refresh").addEventListener("click", refresh);
    $("codex-search").addEventListener("input", renderCodexPage);
    $("codex-sort").addEventListener("change", renderCodexPage);
    $("codex-hide-zero").addEventListener("change", renderCodexPage);
    const drawer = (on) => document.body.classList.toggle("drawer-open", on);
    $("btn-drawer").addEventListener("click", () => drawer(true));
    $("scrim").addEventListener("click", () => drawer(false));

    const initial = loadInitial();
    selected = initial.sel.filter((s) => BY_SLUG.has(s));
    assignColors(selected);
    buildList();
    renderArenaMain();
    setView(initial.view);

    if (location.protocol.startsWith("http")) {
      fetch("/api/data", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
        if (d && d.meta && d.meta.schemaVersion === 3 && d.meta.fetchedAt > DATA.meta.fetchedAt) applyData(d);
      }).catch(() => {});
    }
  }
  init();
})();
