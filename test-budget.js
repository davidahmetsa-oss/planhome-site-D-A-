const assert = require("node:assert/strict");
const { test } = require("node:test");
const scan = require("./api/scan");
const swap = require("./api/swap");

const brief = (searchQuery, maxPrice) => ({ slot: "chair", searchQuery, maxPrice });
const product = (price, currency = "AZN", inStock = true) => ({
  url: "https://example.com/chair",
  image: "https://example.com/chair.jpg",
  price, currency, inStock
});

async function request(t, handler, input, responses) {
  t.mock.method(globalThis, "fetch", async () => {
    assert.ok(responses.length, "Unexpected provider request");
    const text = JSON.stringify(responses.shift());
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) };
  });
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "mock-key";
  try {
    let result;
    const response = { setHeader() {}, end(text) { result = JSON.parse(text); } };
    await handler({ method: "POST", headers: {}, body: {
      country: "AZ", city: "Baku", currency: "AZN", image: "fixture",
      budgetMin: 100, budgetMax: 200, ...input
    } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(responses.length, 0);
    return result;
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
}

test("chooses a cheaper product so the estimate also fits in the budget", async t => {
  const result = await request(t, scan, {}, [
    { items: [brief("Chair", 200), brief("Stool", 150)] },
    { products: [product(150), product(49.99)] },
    { products: [] }
  ]);
  assert.deepEqual(result.items.map(item => item.price), [49.99, 150]);
  assert.equal(result.omittedItems, 0);
  assert.equal(result.items[0].alternatives[0].currency, "AZN");
});

test("drops products with a foreign currency, unknown currency, or unconfirmed stock", async t => {
  const result = await request(t, scan, {}, [
    { items: [brief("Chair", 125)] },
    { products: [product(100, "USD"), product(100, ""), product(100, "AZN", null)] }
  ]);
  assert.equal(result.items[0].real, false);
  assert.equal(result.items[0].price, 125);
});

test("prefers a combination inside the target range", async t => {
  const result = await request(t, scan, {}, [
    { items: [brief("Chair", 180)] },
    { products: [product(50), product(150)] }
  ]);
  assert.equal(result.items[0].price, 150);
});

test("keeps a valid low price and omits an estimate that would exceed the maximum", async t => {
  const result = await request(t, scan, {}, [
    { items: [brief("Chair", 100), brief("Stool", 250)] },
    { products: [product(50)] },
    { products: [] }
  ]);
  assert.deepEqual(result.items.map(item => item.price), [50]);
  assert.equal(result.omittedItems, 1);
});

test("rejects replacements above the available budget, including fractional prices", async t => {
  const result = await request(t, swap, { item: { name: "Chair", price: 30.75 }, budgetLeft: -10 }, [
    { options: [{ name: "Pine chair", price: 20.75 }, { name: "Oak chair", price: 20.76 }] }
  ]);
  assert.deepEqual(result.options.map(option => option.price), [20.75]);
});
