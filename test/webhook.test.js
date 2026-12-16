const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

test("webhook handler verifies the raw request body before accepting events", async () => {
  const { POST } = await import("../api/razorpay-webhook.mjs");
  const previous = process.env.RAZORPAY_WEBHOOK_SECRET;
  const secret = "webhook-test-secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = secret;
  const body = JSON.stringify({ event: "payment.failed" });
  const signature = crypto.createHmac("sha256", secret).update(body).digest("hex");

  try {
    const accepted = await POST(new Request("https://rankvia.example/api/razorpay-webhook", {
      method: "POST",
      headers: { "x-razorpay-signature": signature },
      body
    }));
    assert.equal(accepted.status, 200);

    const rejected = await POST(new Request("https://rankvia.example/api/razorpay-webhook", {
      method: "POST",
      headers: { "x-razorpay-signature": "0".repeat(64) },
      body
    }));
    assert.equal(rejected.status, 400);
  } finally {
    if (previous === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previous;
  }
});
