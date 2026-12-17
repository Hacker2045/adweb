const crypto = require("node:crypto");
const { getDatabase, requestError } = require("../lib/db");
const { getRazorpayCredentials, razorpayRequest, validateEntry } = require("../lib/payment");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const entry = validateEntry(req.body?.entry);
    const { keyId } = getRazorpayCredentials();
    const amountPaise = entry.amt * 100;
    const order = await razorpayRequest("orders", {
      method: "POST",
      body: {
        amount: amountPaise,
        currency: "INR",
        receipt: `rv_${crypto.randomUUID().replace(/-/g, "")}`,
        notes: { purpose: "getboostly_leaderboard_entry" }
      }
    });

    if (!order.id || order.amount !== amountPaise || order.currency !== "INR") {
      throw requestError(502, "Razorpay returned an invalid order.");
    }

    const database = await getDatabase();
    await database.collection("paymentOrders").insertOne({
      _id: order.id,
      entry,
      amountPaise,
      currency: "INR",
      status: "created",
      createdAt: new Date()
    });

    return res.status(201).json({
      keyId,
      order: { id: order.id, amount: order.amount, currency: order.currency }
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("GetBoostly order creation failed:", error.message);
    return res.status(500).json({ error: "Could not create a payment order." });
  }
};
