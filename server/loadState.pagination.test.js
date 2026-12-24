const test = require("node:test");
const assert = require("node:assert/strict");
const { fetchAllRows } = require("./loadState");

test("fetchAllRows paginates past Supabase 1,000-row cap", async () => {
  const total = Array.from({ length: 2350 }, (_, i) => ({ id: `row-${i}` }));
  const ranges = [];
  const fakeClient = {
    from() {
      return {
        select() { return this; },
        order() { return this; },
        async range(from, to) {
          ranges.push([from, to]);
          return { data: total.slice(from, to + 1), error: null };
        },
      };
    },
  };

  const res = await fetchAllRows("transactions", ["transaction_date", "id"], fakeClient);
  assert.equal(res.error, null);
  assert.equal(res.data.length, 2350);
  assert.deepEqual(ranges, [[0, 999], [1000, 1999], [2000, 2999]]);
});
