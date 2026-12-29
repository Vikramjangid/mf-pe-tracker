const test = require("node:test");
const assert = require("node:assert");
const { allocate, signalOf, statusOf, rangePosition, sparklinePoints } = require("../calc.js");

const benchmarks = {
  cheap: { name: "CHEAP", pe: 18, avg: 20 }, // 10% discount
  cheaper: { name: "CHEAPER", pe: 14, avg: 20 }, // 30% discount
  dear: { name: "DEAR", pe: 25, avg: 20 },
};
const fund = (id, bench, extra = {}) => ({ id, bench, cat: "Flexi Cap", ...extra });
const gold = { id: 9, cat: "Gold", bench: null };
const amounts = (result) => result.rows.map((r) => r.amount);

test("splits in proportion to discount after gold, capped and rounded down", () => {
  const result = allocate({
    amount: 10000, benchmarks, funds: [fund(1, "cheap"), fund(2, "cheaper"), fund(3, "dear"), gold],
  });
  // pool 9000: shares 2250 and 6750, cap 3600
  assert.deepStrictEqual(amounts(result), [2000, 3500, 0, 1000]);
  assert.strictEqual(result.liquid, 3500);
  assert.strictEqual(result.rows[1].note, "Capped");
});

test("everything goes to liquid when nothing is below average", () => {
  const result = allocate({ amount: 10000, benchmarks, funds: [fund(1, "dear"), fund(2, "none")] });
  assert.deepStrictEqual(amounts(result), [0, 0]);
  assert.strictEqual(result.liquid, 10000);
  assert.strictEqual(result.rows[1].note, "No P/E signal");
});

test("without a gold fund the whole amount is the equity pool", () => {
  const result = allocate({ amount: 10000, benchmarks, funds: [fund(1, "cheap")], capPct: 100 });
  assert.deepStrictEqual(amounts(result), [10000]);
  assert.strictEqual(result.liquid, 0);
});

test("tolerates empty and invalid input", () => {
  for (const amount of ["", "abc", -5]) {
    const result = allocate({ amount, benchmarks, funds: [fund(1, "cheap"), gold], step: 0 });
    assert.strictEqual(result.total, 0);
    assert.strictEqual(result.liquid, 0);
  }
});

test("own history replaces the benchmark only at 36 months", () => {
  const own = { pe: 40, ownAvg: 50 };
  assert.strictEqual(signalOf(fund(1, "dear", { ...own, months: 35 }), benchmarks).basis, "benchmark");
  assert.strictEqual(signalOf(fund(1, "dear", { ...own, months: 36 }), benchmarks).basis, "fund");
});

test("verdict bands", () => {
  const verdict = (pe) => statusOf({ pe, avg: 20 });
  assert.deepStrictEqual([18, 19, 19.5, 21, 21.5, 24, 24.5].map(verdict), [
    "Reasonably priced", "Fair value", "Fair value", "Fair value", "Premium", "Premium", "Elevated",
  ]);
  assert.strictEqual(statusOf(null), "No signal");
});

test("range position is clamped and survives a flat range", () => {
  assert.deepStrictEqual([10, 15, 20, 25].map((v) => rangePosition(v, 10, 20)), [0, 50, 100, 100]);
  assert.strictEqual(rangePosition(5, 5, 5), 50);
});

test("sparkline points span the box", () => {
  assert.strictEqual(sparklinePoints([1, 2, 3], 100, 20, 1, 3), "0,20 50,10 100,0");
  assert.strictEqual(sparklinePoints([2], 100, 20, 2, 2), "50,20");
});
