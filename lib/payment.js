const crypto = require("node:crypto");
const { requestError } = require("./db");

function validateEntry(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw requestError(400, "Invalid entry.");
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const insta = typeof body.insta === "string" ? body.insta.trim().replace(/^@/, "").toLowerCase() : "";
  const yt = typeof body.yt === "string" ? body.yt.trim().replace(/^@/, "") : "";
  const bio = typeof body.bio === "string" ? body.bio.trim() : "";
  const amount = Number(body.amt);
  const categories = ["Men", "Women", "Other"];

  if (!name || name.length > 30) throw requestError(400, "Enter a name of up to 30 characters.");
  if (!insta && !yt) throw requestError(400, "Add an Instagram ID or YouTube handle.");
  if (insta && !/^[A-Za-z0-9._]{1,30}$/.test(insta)) throw requestError(400, "Enter a valid Instagram ID.");
  if (yt && !/^[A-Za-z0-9._-]{3,30}$/.test(yt)) throw requestError(400, "Enter a valid YouTube handle.");
  if (!categories.includes(body.cat)) throw requestError(400, "Choose a valid category.");
  if (!Number.isInteger(amount) || amount < 10 || amount > 1000000) {
    throw requestError(400, "Amount must be between ₹10 and ₹1,000,000.");
  }
  if (bio.length > 80) throw requestError(400, "Bio must be 80 characters or fewer.");

  return { name, insta, yt, cat: body.cat, amt: amount, bio };
}

function getRazorpayCredentials() {
  if (process.env.PAYMENTS_ENABLED !== "true") {
    throw requestError(503, "Live payments are not enabled yet.");
  }
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw requestError(503, "Razorpay is not configured.");
  return { keyId, keySecret };
}

async function razorpayRequest(resource, { method = "GET", body } = {}) {
  const { keyId, keySecret } = getRazorpayCredentials();
  let response;

  try {
    response = await fetch(`https://api.razorpay.com/v1/${resource}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10000)
    });
  } catch (error) {
    console.error("Razorpay API request failed:", error.message);
    throw requestError(502, "Razorpay is temporarily unavailable. Please try again.");
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw requestError(502, "Razorpay returned an invalid response.");
  }

  if (!response.ok) {
    console.error("Razorpay API returned an error:", response.status, result?.error?.code || "unknown");
    throw requestError(502, "Razorpay could not process the request. Please try again.");
  }

  return result;
}

function validHmac(message, signature, secret) {
  if (typeof signature !== "string" || !/^[a-f0-9]{64}$/i.test(signature) || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(message).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

function verifyCheckoutSignature(orderId, paymentId, signature, secret) {
  if (typeof orderId !== "string" || typeof paymentId !== "string") return false;
  return validHmac(`${orderId}|${paymentId}`, signature, secret);
}

function verifyWebhookSignature(rawBody, signature, secret) {
  if (!Buffer.isBuffer(rawBody)) return false;
  return validHmac(rawBody, signature, secret);
}

function isCapturedPayment(payment, order) {
  return Boolean(
    payment &&
    order &&
    typeof payment.id === "string" &&
    /^pay_[A-Za-z0-9]+$/.test(payment.id) &&
    payment.order_id === order._id &&
    payment.amount === order.amountPaise &&
    payment.currency === order.currency &&
    payment.status === "captured" &&
    payment.captured === true
  );
}

function publicEntry(record) {
  const entry = { ...record };
  delete entry._id;
  delete entry.paymentId;
  delete entry.orderId;
  delete entry.paymentStatus;
  delete entry.demo;
  delete entry.verified;
  const verified = record.paymentStatus === "captured" &&
    typeof record.paymentId === "string" &&
    typeof record.orderId === "string";
  return { ...entry, verified, demo: !verified };
}

async function recordCapturedPayment(database, orderId, payment) {
  const orders = database.collection("paymentOrders");
  const entries = database.collection("entries");
  const order = await orders.findOne({ _id: orderId });

  if (!order) throw requestError(404, "Payment order was not found.");
  if (order.status !== "created" && order.status !== "paid") {
    throw requestError(409, "Payment order is not available.");
  }
  if (!isCapturedPayment(payment, order)) {
    throw requestError(400, "Payment details do not match the order.");
  }

  await Promise.all([
    entries.createIndex({ orderId: 1 }, { unique: true, sparse: true }),
    entries.createIndex({ paymentId: 1 }, { unique: true, sparse: true })
  ]);

  if (order.status === "paid") {
    const existing = await entries.findOne({ orderId });
    if (!existing) throw requestError(500, "Completed payment record is missing.");
    if (existing.paymentId !== payment.id) throw requestError(409, "This order has already been completed.");
    return publicEntry(existing);
  }

  let entry = {
    ...order.entry,
    amt: order.amountPaise / 100,
    t: Date.now(),
    orderId,
    paymentId: payment.id,
    paymentStatus: "captured",
    demo: false
  };

  try {
    await entries.insertOne(entry);
  } catch (error) {
    if (error.code !== 11000) throw error;
    const existing = await entries.findOne({ $or: [{ orderId }, { paymentId: payment.id }] });
    if (!existing || existing.orderId !== orderId || existing.paymentId !== payment.id) {
      throw requestError(409, "This payment has already been used.");
    }
    entry = existing;
  }

  await orders.updateOne(
    { _id: orderId },
    { $set: { status: "paid", paymentId: payment.id, paidAt: entry.t } }
  );

  return publicEntry(entry);
}

module.exports = {
  getRazorpayCredentials,
  isCapturedPayment,
  publicEntry,
  razorpayRequest,
  recordCapturedPayment,
  requestError,
  validateEntry,
  verifyCheckoutSignature,
  verifyWebhookSignature
};
