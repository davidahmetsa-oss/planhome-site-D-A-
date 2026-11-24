// Tests for real product search in api/_lib.js
// Run: node test-real-products.js
// Mocks global.fetch so no network calls are made.

const assert = require("assert");

// We test searchRealProduct directly by requiring _lib and overriding fetch
let fetchCalls = [];
let fetchResponses = [];

global.fetch = async (url, opts) => {
  fetchCalls.push({ url, opts });
  const resp = fetchResponses.shift() || { ok: false, status: 500, json: async () => ({}) };
  return {
    ok: resp.ok,
    status: resp.status,
    json: resp.json || (async () => resp.body || {}),
    headers: new Map(),
  };
};

const { searchRealProduct } = require("./api/_lib");

function reset() {
  fetchCalls = [];
  fetchResponses = [];
}

// Helper: build a mock Gemini response with products
function geminiResponse(products) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ products }) }]
        }
      }]
    })
  };
}

async function runTests() {
  let passed = 0;
  let failed = 0;

  // Test 1: Real product kept when page data is valid
  try {
    reset();
    fetchResponses.push(geminiResponse([
      { title: "Oak Coffee Table", url: "https://example.com/table", shop: "IKEA", price: 120, currency: "USD", image: "https://example.com/table.jpg", sizeText: "80 × 80 cm", inStock: true }
    ]));
    const results = await searchRealProduct("fake-key", "gemini-2.5-flash", "oak coffee table", "USA", "New York", ["store"], 500, 100, 100);
    assert.strictEqual(results.length, 1, "Should return 1 valid product");
    assert.strictEqual(results[0].real !== undefined ? results[0].title : results[0].title, "Oak Coffee Table");
    assert.strictEqual(results[0].price, 120);
    assert.strictEqual(results[0].url, "https://example.com/table");
    assert.strictEqual(results[0].image, "https://example.com/table.jpg");
    assert.ok(results[0].checkedAt, "Should have checkedAt timestamp");
    console.log("✓ Test 1 passed: Real product kept when valid");
    passed++;
  } catch (e) {
    console.error("✗ Test 1 failed:", e.message);
    failed++;
  }

  // Test 2: Product dropped when price > maxPrice
  try {
    reset();
    fetchResponses.push(geminiResponse([
      { title: "Expensive Sofa", url: "https://example.com/sofa", shop: "West Elm", price: 2000, currency: "USD", image: "https://example.com/sofa.jpg", sizeText: "200 × 90 cm", inStock: true }
    ]));
    const results = await searchRealProduct("fake-key", "gemini-2.5-flash", "sofa", "USA", "New York", ["store"], 500, 300, 100);
    assert.strictEqual(results.length, 0, "Should drop product over maxPrice");
    console.log("✓ Test 2 passed: Product dropped when price > maxPrice");
    passed++;
  } catch (e) {
    console.error("✗ Test 2 failed:", e.message);
    failed++;
  }

  // Test 3: Product dropped when size too big
  try {
    reset();
    fetchResponses.push(geminiResponse([
      { title: "Huge Table", url: "https://example.com/big", shop: "Store", price: 100, currency: "USD", image: "https://example.com/big.jpg", sizeText: "200 × 150 cm", inStock: true }
    ]));
    const results = await searchRealProduct("fake-key", "gemini-2.5-flash", "table", "USA", "NYC", ["store"], 500, 100, 100);
    assert.strictEqual(results.length, 0, "Should drop product that exceeds maxWidthCm");
    console.log("✓ Test 3 passed: Product dropped when size too big");
    passed++;
  } catch (e) {
    console.error("✗ Test 3 failed:", e.message);
    failed++;
  }

  // Test 4: Product dropped when URL is not https
  try {
    reset();
    fetchResponses.push(geminiResponse([
      { title: "Insecure Product", url: "http://example.com/item", shop: "Shop", price: 50, currency: "USD", image: "https://example.com/img.jpg", sizeText: "", inStock: true }
    ]));
    const results = await searchRealProduct("fake-key", "gemini-2.5-flash", "item", "USA", "NYC", ["store"], 500, 0, 0);
    assert.strictEqual(results.length, 0, "Should drop non-https URL");
    console.log("✓ Test 4 passed: Product dropped when URL is not https");
    passed++;
  } catch (e) {
    console.error("✗ Test 4 failed:", e.message);
    failed++;
  }

  // Test 5: Falls back to empty array when search returns nothing
  try {
    reset();
    fetchResponses.push({ ok: false, status: 500, json: async () => ({ error: "rate limit" }) });
    const results = await searchRealProduct("fake-key", "gemini-2.5-flash", "anything", "USA", "NYC", ["store"], 500, 0, 0);
    assert.strictEqual(results.length, 0, "Should return empty array on API failure");
    console.log("✓ Test 5 passed: Falls back when search returns nothing");
    passed++;
  } catch (e) {
    console.error("✗ Test 5 failed:", e.message);
    failed++;
  }

  // Test 6: Multiple valid products returned (up to 5)
  try {
    reset();
    fetchResponses.push(geminiResponse([
      { title: "Chair A", url: "https://a.com/1", shop: "A", price: 80, currency: "USD", image: "https://a.com/1.jpg", sizeText: "", inStock: true },
      { title: "Chair B", url: "https://b.com/2", shop: "B", price: 90, currency: "USD", image: "https://b.com/2.jpg", sizeText: "", inStock: true },
      { title: "Chair C", url: "https://c.com/3", shop: "C", price: 100, currency: "USD", image: "https://c.com/3.jpg", sizeText: "", inStock: true }
    ]));
    const results = await searchRealProduct("fake-key", "gemini-2.5-flash", "chair", "USA", "NYC", ["store"], 500, 0, 0);
    assert.strictEqual(results.length, 3, "Should return all 3 valid products");
    console.log("✓ Test 6 passed: Multiple valid products returned");
    passed++;
  } catch (e) {
    console.error("✗ Test 6 failed:", e.message);
    failed++;
  }

  // Test 7: Out of stock product dropped
  try {
    reset();
    fetchResponses.push(geminiResponse([
      { title: "Sold Out Lamp", url: "https://example.com/lamp", shop: "Store", price: 60, currency: "USD", image: "https://example.com/lamp.jpg", sizeText: "", inStock: false }
    ]));
    const results = await searchRealProduct("fake-key", "gemini-2.5-flash", "lamp", "USA", "NYC", ["store"], 500, 0, 0);
    assert.strictEqual(results.length, 0, "Should drop out-of-stock product");
    console.log("✓ Test 7 passed: Out of stock product dropped");
    passed++;
  } catch (e) {
    console.error("✗ Test 7 failed:", e.message);
    failed++;
  }

  // Summary
  console.log(`\n${passed} passed, ${failed} failed out of ${passed + failed} tests`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(e => {
  console.error("Test runner error:", e);
  process.exit(1);
});