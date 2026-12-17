import databaseModule from "../lib/db.js";
import paymentModule from "../lib/payment.js";

const { getDatabase, requestError } = databaseModule;
const { recordCapturedPayment, verifyWebhookSignature } = paymentModule;
const maxBodySize = 1024 * 1024;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

export async function POST(request) {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) throw requestError(503, "Razorpay webhook is not configured.");

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > maxBodySize) {
      throw requestError(413, "Webhook body is too large.");
    }

    const rawBody = Buffer.from(await request.arrayBuffer());
    if (!rawBody.length || rawBody.length > maxBodySize) {
      throw requestError(rawBody.length ? 413 : 400, "Webhook body is invalid.");
    }

    const signature = request.headers.get("x-razorpay-signature");
    if (!verifyWebhookSignature(rawBody, signature, secret)) {
      throw requestError(400, "Webhook signature is invalid.");
    }

    let event;
    try {
      event = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw requestError(400, "Webhook body is invalid JSON.");
    }

    if (event.event !== "payment.captured") return jsonResponse({ received: true });

    const payment = event.payload?.payment?.entity;
    if (!payment || typeof payment.order_id !== "string" || typeof payment.id !== "string") {
      throw requestError(400, "Captured payment details are missing.");
    }

    const database = await getDatabase();
    await recordCapturedPayment(database, payment.order_id, payment);
    return jsonResponse({ received: true });
  } catch (error) {
    if (error.statusCode) return jsonResponse({ error: error.message }, error.statusCode);
    console.error("GetBoostly Razorpay webhook failed:", error.message);
    return jsonResponse({ error: "Could not process the payment webhook." }, 500);
  }
}

export function GET() {
  return jsonResponse({ error: "Method not allowed." }, 405);
}
