(function () {
  "use strict";

  const STORE_KEY = "mf-pe-tracker";
  const DEFAULTS = { amt: 10000, gold: 10, cap: 40, step: 500 };
  const PILLS = ["Popular", "Selected", "All", "Large Cap", "Flexi Cap", "Large & Mid Cap", "Mid Cap",
    "Small Cap", "Multi Cap", "ELSS", "Focused", "Value/Contra", "Dividend Yield", "Sectoral/Thematic",
    "Index", "Gold"];
  const $ = (id) => document.getElementById(id);
  const rupees = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const percent = (n) => (n > 0 ? "+" : "") + (n * 100).toFixed(1) + "%";

  let data;
  let byId;
  let chart;
  let pill = "Popular";
  let planText = "";
  const selected = new Set();
  const cards = new Map();
  const jsonCache = new Map();
  let tab = "all";

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function daysSince(isoDate) {
    return Math.floor((Date.now() - new Date(isoDate + "T00:00:00").getTime()) / 86400000);
  }

  /* --- saved state: the URL hash wins over localStorage --- */

  function readState() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORE_KEY)) || {};
    } catch (error) {
      console.warn("Saved settings ignored", error);
    }
    const hash = new URLSearchParams(location.hash.slice(1));
    const shared = hash.has("funds") || hash.has("amt");
    for (const key of Object.keys(DEFAULTS)) {
      $(key).value = (shared ? hash.get(key) : saved[key]) ?? DEFAULTS[key];
    }
    const ids = shared ? (hash.get("funds") || "").split(",") : saved.funds || [];
    selected.clear();
    ids.map(Number).filter((id) => byId.has(id)).forEach((id) => selected.add(id));
  }

  function hashString() {
    const params = [`amt=${encodeURIComponent($("amt").value)}`, `funds=${[...selected].join(",")}`];
    for (const key of ["gold", "cap", "step"]) {
      if (Number($(key).value) !== DEFAULTS[key]) params.push(`${key}=${encodeURIComponent($(key).value)}`);
    }
    return "#" + params.join("&");
  }

  function saveState() {
    const state = { funds: [...selected] };
    for (const key of Object.keys(DEFAULTS)) state[key] = $(key).value;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn("Could not save settings", error);
    }
    history.replaceState(null, "", hashString());
  }

  /* Shared by cards and the popup; a failed request is not cached. */
  function loadCached(path) {
    if (!jsonCache.has(path)) {
      jsonCache.set(path, loadJson(path).catch((error) => { jsonCache.delete(path); throw error; }));
    }
    return jsonCache.get(path);
  }

  /* --- calculator --- */

  function renderPlan() {
    const box = $("plan");
    const funds = [...selected].map((id) => byId.get(id));
    $("copy").disabled = $("share").disabled = $("clear").disabled = !funds.length;
    if (!funds.length) {
      planText = "";
      box.replaceChildren(el("p", { className: "hint", textContent: "Tick funds under “Explore all” to see the split." }));
      renderCards(null);
      return;
    }
    const result = Calc.allocate({
      amount: $("amt").value, funds, benchmarks: data.benchmarks,
      goldPct: $("gold").value, capPct: $("cap").value, step: $("step").value,
    });
    const line = (name, note, amount, className) => el("tr", { className: className || "" },
      el("td", {}, name, el("small", { textContent: note })),
      el("td", { className: "num", textContent: rupees(amount) }));
    const table = el("table", { className: "plan" }, el("tbody", {},
      ...result.rows.map((row) => line(row.fund.name, row.note, row.amount, row.amount ? "" : "zero")),
      line("Liquid Fund / Dry Powder", "Unallocated remainder", result.liquid, "liquid"),
      line("Total", "", result.total, "total")));
    box.replaceChildren(table);
    planText = [`SIP plan (data ${data.updated})`,
      ...result.rows.filter((r) => r.amount).map((r) => `${r.fund.name}: ${rupees(r.amount)}`),
      `Liquid Fund / Dry Powder: ${rupees(result.liquid)}`,
      `Total: ${rupees(result.total)}`].join("\n");
    renderCards(result);
  }

  /* --- cards --- */

  const SVG = "http://www.w3.org/2000/svg";
  const svg = (tag, attrs) => {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const toneOf = (status) => status.split(" ")[0].toLowerCase();
  const badge = (status) => el("span", { className: "badge " + toneOf(status), textContent: status });

  function rangeBar(signal, min, max) {
    const mark = (className, value) => {
      const node = el("span", { className });
      node.style.left = Calc.rangePosition(value, min, max) + "%";
      return node;
    };
    const track = el("div", { className: "track" }, mark("tick", signal.avg), mark("dot", signal.pe));
    track.setAttribute("role", "img");
    track.setAttribute("aria-label",
      `5-year range ${min} to ${max}, average ${signal.avg}, today ${signal.pe}`);
    return el("div", { className: "range" },
      el("span", { textContent: min }), track, el("span", { textContent: max }));
  }

  function sparkline(series, average, onOpen) {
    const width = 300;
    const height = 56;
    const values = series.map((p) => p.pe);
    const low = Math.min(average, ...values);
    const high = Math.max(average, ...values);
    const y = Calc.sparklinePoints([average], width, height, low, high).split(",")[1];
    const chartNode = svg("svg", { viewBox: `-2 -3 ${width + 4} ${height + 6}`, preserveAspectRatio: "none", "aria-hidden": "true" });
    const cursor = svg("line", { class: "cursor", y1: 0, y2: height, x1: -10, x2: -10 });
    chartNode.append(
      svg("line", { class: "avg", x1: 0, x2: width, y1: y, y2: y }),
      svg("polyline", { class: "line", points: Calc.sparklinePoints(values, width, height, low, high) }),
      cursor);
    const idle = `${series[0].month} to ${series[series.length - 1].month} · dashed = average`;
    const readout = el("small", { textContent: idle });
    const button = el("button", { type: "button", className: "spark", onclick: onOpen }, chartNode);
    button.setAttribute("aria-label", "Open large P/E history chart");
    button.addEventListener("pointermove", (event) => {
      const box = chartNode.getBoundingClientRect();
      const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
      const index = Math.round(share * (series.length - 1));
      const x = series.length > 1 ? (index / (series.length - 1)) * width : width / 2;
      cursor.setAttribute("x1", x);
      cursor.setAttribute("x2", x);
      readout.textContent = `${series[index].month}: P/E ${series[index].pe}`;
    });
    button.addEventListener("pointerleave", () => {
      cursor.setAttribute("x1", -10);
      cursor.setAttribute("x2", -10);
      readout.textContent = idle;
    });
    return el("div", {}, button, readout);
  }

  function stat(label, value, className) {
    return el("div", { className: "stat " + (className || "") },
      el("small", { textContent: label }), el("strong", { textContent: value }));
  }

  function ownPe(fund) {
    if (!fund.pe) return stat("Fund P/E", "–", "own");
    const old = daysSince(fund.peDate) > (fund.watch ? 7 : 40);
    return stat(old ? `Fund P/E (stale, ${fund.peDate})` : "Fund P/E today", fund.pe, old ? "own stale" : "own");
  }

  async function fillHistory(holder, fund, signal) {
    const own = signal.basis === "fund";
    try {
      let series = await loadCached(own ? `data/funds/${fund.id}.json` : `data/benchmarks/${fund.bench}.json`);
      if (own) series = series.slice(-60);
      const index = data.benchmarks[fund.bench];
      const values = series.map((p) => p.pe);
      const min = own ? Math.min(...values) : index.min;
      const max = own ? Math.max(...values) : index.max;
      holder.replaceChildren(rangeBar(signal, min, max),
        el("small", { textContent: "5-year range · ● today · ┃ average" }), sparkline(series, signal.avg, () => openChart(fund)));
    } catch (error) {
      holder.replaceChildren(el("p", { className: "hint", textContent: "Could not load history. " + error.message }));
    }
  }

  function buildCard(fund) {
    const signal = Calc.signalOf(fund, data.benchmarks);
    const status = fund.cat === "Gold" ? "Commodity" : Calc.statusOf(signal);
    const amount = el("strong", { className: "amount" });
    const source = !signal ? "" : signal.basis === "fund" ? " · own history" : " · index " + signal.label;
    const node = el("article", { className: "card " + toneOf(status) },
      el("div", { className: "card-head" },
        el("div", {}, el("h3", { textContent: fund.name }), el("small", { textContent: fund.cat + source })),
        badge(status)),
      el("p", { className: "sip" }, "This month: ", amount));

    if (fund.cat === "Gold") {
      node.append(el("p", { className: "hint", textContent: "P/E not applicable: gold has no company earnings. It gets a fixed share." }));
    } else if (!signal) {
      node.append(el("div", { className: "stats" }, ownPe(fund)),
        el("p", { className: "hint", textContent: "No benchmark P/E for this fund, so it gets no share of the split." }));
    } else {
      const basis = signal.basis === "fund" ? "Fund" : "Index";
      const holder = el("div", { className: "history" }, el("p", { className: "hint", textContent: "Loading history…" }));
      node.append(el("div", { className: "stats" },
        stat(basis + " P/E", signal.pe.toFixed(2)),
        stat("5Y average", signal.avg.toFixed(2)),
        stat("vs average", percent(-Calc.discountOf(signal))),
        signal.basis === "fund" ? "" : ownPe(fund)), holder);
      fillHistory(holder, fund, signal);
    }
    return { node, amount };
  }

  /* Cards are kept between keystrokes; only the amounts change. */
  function renderCards(result) {
    const rows = result ? result.rows : [];
    $("cards").replaceChildren(...rows.map((row) => {
      if (!cards.has(row.fund.id)) cards.set(row.fund.id, buildCard(row.fund));
      const card = cards.get(row.fund.id);
      card.amount.textContent = rupees(row.amount) + (row.note ? ` (${row.note.toLowerCase()})` : "");
      return card.node;
    }));
    $("empty").hidden = rows.length > 0;
    $("summary").hidden = !rows.length;
    $("mobile-bar").hidden = !rows.length;
    $("tab-mine").textContent = rows.length ? `My funds (${rows.length})` : "My funds";
    if (result) renderSummary(result);
  }

  function renderSummary(result) {
    const signals = result.rows.map((row) => [row.fund, Calc.signalOf(row.fund, data.benchmarks)]);
    const measured = signals.filter(([, s]) => s);
    const below = measured.filter(([, s]) => s.pe < s.avg).length;
    const headline = `${below} of ${measured.length} funds with a P/E signal are below their 5-year average. ` +
      `${rupees(result.liquid)} of ${rupees(result.total)} stays in the liquid fund.`;
    const line = ([fund, signal]) => {
      let text;
      if (fund.cat === "Gold") text = "commodity fund, P/E not applicable.";
      else if (!signal) text = "no benchmark P/E to compare against.";
      else {
        const gap = Calc.discountOf(signal);
        const what = signal.basis === "fund" ? "its own P/E" : signal.label + " P/E";
        text = `${what} ${signal.pe} vs 5-year average ${signal.avg}, ` +
          `${(Math.abs(gap) * 100).toFixed(1)}% ${gap > 0 ? "below" : "above"}.` +
          (signal.basis !== "fund" && fund.pe ? ` The fund's own P/E is ${fund.pe}.` : "");
      }
      return el("li", {}, el("strong", { textContent: fund.name + ": " }), text);
    };
    $("notes").replaceChildren(el("li", { textContent: headline }), ...signals.map(line));
    $("mobile-bar").textContent = `SIP ${rupees(result.total)} · liquid ${rupees(result.liquid)} · view split ↑`;
  }

  function showTab(name) {
    tab = name;
    for (const key of ["mine", "all"]) {
      $("tab-" + key).setAttribute("aria-selected", String(key === tab));
      $("view-" + key).hidden = key !== tab;
    }
  }

  /* --- fund table --- */

  function visibleFunds() {
    const words = $("search").value.toLowerCase().split(/\s+/).filter(Boolean);
    return data.funds.filter((fund) => {
      const name = fund.name.toLowerCase();
      if (!words.every((w) => name.includes(w))) return false;
      // A search looks across everything unless a category is picked.
      if (pill === "All" || (words.length && pill === "Popular")) return true;
      if (pill === "Popular") return fund.watch;
      if (pill === "Selected") return selected.has(fund.id);
      return fund.cat === pill;
    });
  }

  function fundRow(fund) {
    const signal = Calc.signalOf(fund, data.benchmarks);
    const status = fund.cat === "Gold" ? "Fixed %" : Calc.statusOf(signal);
    const box = el("input", { type: "checkbox", checked: selected.has(fund.id) });
    box.setAttribute("aria-label", "Select " + fund.name);
    box.addEventListener("change", () => {
      box.checked ? selected.add(fund.id) : selected.delete(fund.id);
      saveState();
      renderPlan();
    });

    const name = signal || fund.months
      ? el("button", { type: "button", className: "link", textContent: fund.name, onclick: () => openChart(fund) })
      : el("span", { textContent: fund.name });
    const basis = signal ? (signal.basis === "fund" ? "own history" : signal.label) : "";
    const meta = el("small", { textContent: fund.cat + (basis ? " · " + basis : "") });

    const fundPe = el("td", { className: "num", textContent: fund.pe ?? "–" });
    if (fund.pe) {
      const old = daysSince(fund.peDate) > (fund.watch ? 7 : 40);
      fundPe.append(el("small", { className: old ? "stale" : "", textContent: (old ? "stale " : "") + fund.peDate }));
    }
    const discount = signal ? Calc.discountOf(signal) : null;
    return el("tr", {},
      el("td", {}, box),
      el("td", {}, name, meta),
      fundPe,
      el("td", { className: "num", textContent: signal ? signal.pe.toFixed(2) : "–" }),
      el("td", { className: "num", textContent: signal ? signal.avg.toFixed(2) : "–" }),
      el("td", { className: "num", textContent: signal ? percent(-discount) : "–" }),
      el("td", {}, badge(status)));
  }

  function renderFunds() {
    const funds = visibleFunds();
    $("rows").replaceChildren(...funds.map(fundRow));
    $("count").textContent = `${funds.length} of ${data.funds.length} schemes`;
    for (const button of $("pills").children) {
      button.setAttribute("aria-pressed", String(button.textContent === pill));
    }
  }

  /* --- chart, history loaded only on demand --- */

  async function loadJson(path) {
    const response = await fetch(path, { cache: "no-cache" });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json();
  }

  let chartRequest = 0;

  async function openChart(fund) {
    const request = ++chartRequest;
    const signal = Calc.signalOf(fund, data.benchmarks);
    $("modal-title").textContent = fund.name;
    $("modal-note").textContent = "Loading history…";
    if (chart) chart.destroy();
    chart = null;
    $("modal").showModal();
    try {
      const own = fund.months ? await loadCached(`data/funds/${fund.id}.json`) : [];
      const useOwn = !signal || signal.basis === "fund";
      const series = useOwn ? own : await loadCached(`data/benchmarks/${fund.bench}.json`);
      if (request !== chartRequest) return;
      const average = signal ? signal.avg : fund.ownAvg;
      const today = signal ? signal.pe : fund.pe;
      const what = useOwn ? "Fund P/E" : `${signal.label} P/E`;
      $("modal-note").textContent = `${what}: latest ${today}, average ${average}` +
        (!useOwn && fund.pe ? `. This fund's own P/E is ${fund.pe} (${fund.months} month(s) of history).` : ".");
      if (!window.Chart) {
        $("modal-note").textContent += " The chart library could not be loaded.";
        return;
      }
      const flat = (value) => series.map(() => value);
      chart = new Chart($("chart"), {
        type: "line",
        data: {
          labels: series.map((p) => p.month),
          datasets: [
            { label: what, data: series.map((p) => p.pe), borderColor: "#2563eb", pointRadius: series.length < 2 ? 4 : 0 },
            { label: "Average", data: flat(average), borderColor: "#6b7280", borderDash: [6, 4], pointRadius: 0 },
            {
              label: "Latest", data: series.map((p, i) => (i === series.length - 1 ? today : null)),
              borderColor: "#dc2626", backgroundColor: "#dc2626", pointRadius: 6, showLine: false,
            },
          ],
        },
        options: { maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false } },
      });
    } catch (error) {
      if (request === chartRequest) $("modal-note").textContent = "Could not load history. " + error.message;
    }
  }

  async function copy(text, message) {
    try {
      await navigator.clipboard.writeText(text);
      $("copied").textContent = message;
    } catch (error) {
      $("copied").textContent = "Copy failed. Select the text and copy it manually.";
    }
  }

  function refresh() {
    renderFunds();
    renderPlan();
  }

  async function init() {
    try {
      data = await loadJson("data/index.json");
    } catch (error) {
      $("updated").textContent = "Could not load data. " + error.message;
      return;
    }
    byId = new Map(data.funds.map((f) => [f.id, f]));
    $("updated").textContent = `${data.funds.length} schemes · updated ${data.updated}`;
    const oldest = Object.values(data.benchmarks).map((b) => b.date).sort()[0];
    if (oldest && daysSince(oldest) > 7) {
      $("warning").textContent = `Some index data is from ${oldest}. The split may be out of date.`;
      $("warning").hidden = false;
    }
    $("pills").replaceChildren(...PILLS.map((label) =>
      el("button", { type: "button", textContent: label, onclick: () => { pill = label; renderFunds(); } })));

    readState();
    $("settings").addEventListener("input", () => { saveState(); renderPlan(); });
    $("settings").addEventListener("submit", (event) => event.preventDefault());
    $("search").addEventListener("input", renderFunds);
    $("tab-mine").addEventListener("click", () => showTab("mine"));
    $("tab-all").addEventListener("click", () => showTab("all"));
    // A button, not an anchor: the URL hash holds the saved selection.
    $("mobile-bar").addEventListener("click", () => $("sidebar").scrollIntoView({ behavior: "smooth" }));
    $("clear").addEventListener("click", () => { selected.clear(); saveState(); refresh(); });
    $("copy").addEventListener("click", () => copy(planText, "Plan copied"));
    $("share").addEventListener("click", () =>
      copy(location.origin + location.pathname + hashString(), "Link copied"));
    window.addEventListener("hashchange", () => { readState(); refresh(); });
    refresh();
    showTab(selected.size ? "mine" : "all");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
