/* Pure calculator: no DOM, shared by the page and the Node tests. */
(function (root) {
  "use strict";

  const OWN_HISTORY_NEEDED = 36;
  const FAIR_BAND = 0.05;
  const ELEVATED_ABOVE = 0.2;

  /* What decides the split: the fund's own history once it is long enough, else its benchmark's. */
  function signalOf(fund, benchmarks) {
    if (fund.cat === "Gold") return null;
    if (fund.months >= OWN_HISTORY_NEEDED && fund.pe > 0 && fund.ownAvg > 0) {
      return { basis: "fund", label: "Own history", pe: fund.pe, avg: fund.ownAvg };
    }
    const index = benchmarks[fund.bench];
    if (!index || !(index.pe > 0) || !(index.avg > 0)) return null;
    return { basis: "benchmark", label: index.name, pe: index.pe, avg: index.avg };
  }

  /* Positive means cheaper than average. */
  function discountOf(signal) {
    return (signal.avg - signal.pe) / signal.avg;
  }

  function statusOf(signal) {
    if (!signal) return "No signal";
    const discount = discountOf(signal);
    if (discount > FAIR_BAND) return "Reasonably priced";
    if (discount >= -FAIR_BAND) return "Fair value";
    return discount >= -ELEVATED_ABOVE ? "Premium" : "Elevated";
  }

  /* Where a value sits between min and max, as a percentage. */
  function rangePosition(value, min, max) {
    if (!(max > min)) return 50;
    return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  }

  /* SVG polyline points; low maps to the bottom edge, high to the top. */
  function sparklinePoints(values, width, height, low, high) {
    const span = high - low || 1;
    const gap = values.length > 1 ? width / (values.length - 1) : 0;
    return values.map((v, i) => {
      const x = values.length > 1 ? i * gap : width / 2;
      const y = height - ((v - low) / span) * height;
      return `${+x.toFixed(1)},${+y.toFixed(1)}`;
    }).join(" ");
  }

  function floorTo(value, step) {
    return Math.floor((value + 1e-6) / step) * step;
  }

  function clamp(value, low, high, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(high, Math.max(low, number));
  }

  /*
   * funds: the selected funds. Returns { rows: [{fund, amount, note}], liquid, total }.
   * Money that caps, rounding or expensive funds leave over is not redistributed.
   */
  function allocate({ amount, funds, benchmarks, goldPct = 10, capPct = 40, step = 500 }) {
    const total = Math.floor(clamp(amount, 0, 1e9, 0));
    const size = clamp(step, 1, 1e9, 500);
    const gold = funds.filter((f) => f.cat === "Gold");
    const goldTarget = gold.length ? (total * clamp(goldPct, 0, 100, 10)) / 100 : 0;
    const pool = total - goldTarget;
    const cap = (pool * clamp(capPct, 0, 100, 40)) / 100;

    const weights = new Map();
    for (const fund of funds) {
      const signal = signalOf(fund, benchmarks);
      if (signal && signal.pe < signal.avg) weights.set(fund.id, discountOf(signal));
    }
    const weightSum = [...weights.values()].reduce((a, b) => a + b, 0);

    const rows = funds.map((fund) => {
      if (fund.cat === "Gold") {
        return { fund, amount: floorTo(goldTarget / gold.length, size), note: "Fixed gold share" };
      }
      if (!weights.has(fund.id)) {
        const note = signalOf(fund, benchmarks) ? "At or above average" : "No P/E signal";
        return { fund, amount: 0, note };
      }
      const share = (pool * weights.get(fund.id)) / weightSum;
      const rounded = floorTo(Math.min(share, cap), size);
      let note = share > cap ? "Capped" : "";
      if (!rounded) note = "Below rounding step";
      return { fund, amount: rounded, note };
    });

    const invested = rows.reduce((sum, row) => sum + row.amount, 0);
    return { rows, liquid: total - invested, total };
  }

  const api = { OWN_HISTORY_NEEDED, signalOf, discountOf, statusOf, rangePosition, sparklinePoints, allocate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Calc = api;
})(this);
