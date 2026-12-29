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

  /* --- calculator --- */

  function renderPlan() {
    const box = $("plan");
    const funds = [...selected].map((id) => byId.get(id));
    $("copy").disabled = $("share").disabled = $("clear").disabled = !funds.length;
    if (!funds.length) {
      planText = "";
      box.replaceChildren(el("p", { className: "hint", textContent: "Tick funds in the table below to see the split." }));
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
      el("td", {}, el("span", { className: "badge " + status.split(" ")[0].toLowerCase(), textContent: status })));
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
      const own = fund.months ? await loadJson(`data/funds/${fund.id}.json`) : [];
      const useOwn = !signal || signal.basis === "fund";
      const series = useOwn ? own : await loadJson(`data/benchmarks/${fund.bench}.json`);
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
    $("clear").addEventListener("click", () => { selected.clear(); saveState(); refresh(); });
    $("copy").addEventListener("click", () => copy(planText, "Plan copied"));
    $("share").addEventListener("click", () =>
      copy(location.origin + location.pathname + hashString(), "Link copied"));
    window.addEventListener("hashchange", () => { readState(); refresh(); });
    refresh();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
