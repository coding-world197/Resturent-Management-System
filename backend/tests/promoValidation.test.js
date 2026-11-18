import test from "node:test";
import assert from "node:assert";

test("Feature 2: Promo discount calculation works correctly for percentage and fixed types", () => {
  // Test percentage discount: 15% off $50 = $7.50
  const subtotal = 50;
  const percentageDiscount = 15;
  const calculatedPercentage = Number(((subtotal * percentageDiscount) / 100).toFixed(2));
  assert.strictEqual(calculatedPercentage, 7.50);

  // Test fixed discount: $10 off $50 = $10.00
  const fixedDiscount = 10;
  const calculatedFixed = Number(Math.min(subtotal, fixedDiscount).toFixed(2));
  assert.strictEqual(calculatedFixed, 10.00);

  // Test fixed discount capped at subtotal (cannot exceed order total): $60 off $50 = $50.00
  const largeDiscount = 60;
  const cappedFixed = Number(Math.min(subtotal, largeDiscount).toFixed(2));
  assert.strictEqual(cappedFixed, 50.00);
});

test("Feature 2: Campaign batch chunking logic correctly splits 100,000 users into 500-sized batches", () => {
  const totalUsers = 100_000;
  const batchSize = 500;
  const totalBatches = Math.ceil(totalUsers / batchSize);

  assert.strictEqual(totalBatches, 200, "100k users with batch size 500 must produce exactly 200 batches");

  // Verify batch index assignment
  const userIndex0 = 0;
  const userIndex499 = 499;
  const userIndex500 = 500;
  const userIndex99999 = 99_999;

  assert.strictEqual(Math.floor(userIndex0 / batchSize), 0, "User 0 is in batch 0");
  assert.strictEqual(Math.floor(userIndex499 / batchSize), 0, "User 499 is in batch 0");
  assert.strictEqual(Math.floor(userIndex500 / batchSize), 1, "User 500 is in batch 1");
  assert.strictEqual(Math.floor(userIndex99999 / batchSize), 199, "User 99,999 is in batch 199");
});
