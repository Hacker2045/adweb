const { getDatabase } = require("../lib/db");
const {
  getRazorpayCredentials,
  isCapturedPayment,
  publicEntry,
  razorpayRequest,
  recordCapturedPayment,
  requestError,
  verifyCheckoutSignature
} = require("../lib/payment");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const body = req.body;
    const orderId = body?.razorpay_order_id;
    const paymentId = body?.razorpay_payment_id;
    const signature = body?.razorpay_signature;
    if (
      typeof orderId !== "string" || !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      typeof paymentId !== "string" || !/^pay_[A-Za-z0-9]+$/.test(paymentId)
    ) {
      throw requestError(400, "Invalid payment response.");
    }

    const { keySecret } = getRazorpayCredentials();
    if (!verifyCheckoutSignature(orderId, paymentId, signature, keySecret)) {
      throw requestError(400, "Payment signature is invalid.");
    }

    const database = await getDatabase();
    const orders = database.collection("paymentOrders");
    const order = await orders.findOne({ _id: orderId });
    if (!order) throw requestError(404, "Payment order was not found.");

    if (order.status === "paid") {
      const entry = await database.collection("entries").findOne({ orderId });
      if (!entry || entry.paymentId !== paymentId) {
        throw requestError(409, "This order has already been completed.");
      }
      return res.status(200).json({ entry: publicEntry(entry) });
    }

    let payment = await razorpayRequest(`payments/${paymentId}`);
    if (
      payment.order_id !== orderId ||
      payment.amount !== order.amountPaise ||
      payment.currency !== order.currency
    ) {
      throw requestError(400, "Payment details do not match the order.");
    }

    if (payment.status === "authorized" && payment.captured !== true) {
      try {
        await razorpayRequest(`payments/${paymentId}/capture`, {
          method: "POST",
          body: { amount: order.amountPaise, currency: order.currency }
        });
      } catch (captureError) {
        payment = await razorpayRequest(`payments/${paymentId}`);
        if (!isCapturedPayment(payment, order)) throw captureError;
      }
      if (!isCapturedPayment(payment, order)) {
        payment = await razorpayRequest(`payments/${paymentId}`);
      }
    }

    if (!isCapturedPayment(payment, order)) {
      throw requestError(409, "Payment is not captured yet. Please wait and try again.");
    }

    const entry = await recordCapturedPayment(database, orderId, payment);
    return res.status(200).json({ entry });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("GetBoostly payment verification failed:", error.message);
    return res.status(500).json({ error: "Could not verify the payment." });
  }
};
