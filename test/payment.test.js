const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  isCapturedPayment,
  publicEntry,
  recordCapturedPayment,
  getRazorpayCredentials,
  validateEntry,
  verifyCheckoutSignature,
  verifyWebhookSignature
} = require("../lib/payment");

const secret = "test-secret";

function jpegDataUri(width = 32, height = 32) {
  const image = Buffer.alloc(21);
  image.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08]);
  image.writeUInt16BE(height, 7);
  image.writeUInt16BE(width, 9);
  return `data:image/jpeg;base64,${image.toString("base64")}`;
}

test("keeps live checkout disabled unless explicitly enabled", () => {
  const previous = process.env.PAYMENTS_ENABLED;
  delete process.env.PAYMENTS_ENABLED;
  try {
    assert.throws(() => getRazorpayCredentials(), /not enabled yet/);
  } finally {
    if (previous === undefined) delete process.env.PAYMENTS_ENABLED;
    else process.env.PAYMENTS_ENABLED = previous;
  }
});

test("validates and normalizes a payment entry", () => {
  assert.deepEqual(validateEntry({
    name: "  Asha  ",
    insta: "@ASHA.01",
    yt: "@AshaChannel",
    cat: "Women",
    bio: " Hello ",
    amt: "150"
  }), {
    name: "Asha",
    insta: "asha.01",
    yt: "AshaChannel",
    cat: "Women",
    bio: "Hello",
    amt: 150
  });
});

test("accepts optional compressed profile photos and rejects invalid or oversized images", () => {
  const entry = {
    name: "Asha", insta: "asha", yt: "", cat: "Women", bio: "", amt: 150
  };
  const photo = jpegDataUri();

  assert.equal(validateEntry({ ...entry, profilePhotoData: photo }).profilePhotoData, photo);
  assert.throws(() => validateEntry({
    ...entry,
    profilePhotoData: "data:image/png;base64,AAAA"
  }), /compressed JPEG/);
  assert.throws(() => validateEntry({
    ...entry,
    insta: "",
    yt: "AshaChannel",
    profilePhotoData: photo
  }), /Instagram ID is required/);
  assert.throws(() => validateEntry({
    ...entry,
    profilePhotoData: jpegDataUri(513, 32)
  }), /512 by 512/);
  assert.throws(() => validateEntry({
    ...entry,
    profilePhotoData: `data:image/jpeg;base64,${"A".repeat(210 * 1024)}`
  }), /compressed JPEG|150 KB/);
});

test("rejects amounts outside the supported rupee range", () => {
  for (const amt of [9, 1000001, 10.5, "not a number"]) {
    assert.throws(() => validateEntry({
      name: "Asha", insta: "asha", yt: "", cat: "Women", bio: "", amt
    }), /Amount must be between/);
  }
});

test("verifies Razorpay Checkout signatures and rejects tampering", () => {
  const orderId = "order_example123";
  const paymentId = "pay_example123";
  const signature = crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");

  assert.equal(verifyCheckoutSignature(orderId, paymentId, signature, secret), true);
  assert.equal(verifyCheckoutSignature(orderId, paymentId, signature, "wrong-secret"), false);
  assert.equal(verifyCheckoutSignature(orderId, "pay_changed", signature, secret), false);
  assert.equal(verifyCheckoutSignature(orderId, paymentId, "invalid", secret), false);
});

test("verifies webhook signatures against the exact raw body", () => {
  const body = Buffer.from('{"event":"payment.captured"}');
  const signature = crypto.createHmac("sha256", secret).update(body).digest("hex");

  assert.equal(verifyWebhookSignature(body, signature, secret), true);
  assert.equal(verifyWebhookSignature(Buffer.from(body.toString() + " "), signature, secret), false);
  assert.equal(verifyWebhookSignature(body, signature, "wrong-secret"), false);
});

test("accepts only captured payments matching the stored order", () => {
  const order = { _id: "order_example123", amountPaise: 15000, currency: "INR" };
  const payment = {
    id: "pay_example123",
    order_id: order._id,
    amount: order.amountPaise,
    currency: order.currency,
    status: "captured",
    captured: true
  };

  assert.equal(isCapturedPayment(payment, order), true);
  assert.equal(isCapturedPayment({ ...payment, amount: 14900 }, order), false);
  assert.equal(isCapturedPayment({ ...payment, status: "authorized", captured: false }, order), false);
});

test("records a captured payment once and returns the same entry on retry", async () => {
  const order = {
    _id: "order_example123",
    amountPaise: 15000,
    currency: "INR",
    status: "created",
    entry: { name: "Asha", insta: "asha", yt: "", cat: "Women", bio: "", amt: 150 }
  };
  const payment = {
    id: "pay_example123",
    order_id: order._id,
    amount: order.amountPaise,
    currency: order.currency,
    status: "captured",
    captured: true
  };
  const storedEntries = [];
  const collections = {
    paymentOrders: {
      async findOne() { return order; },
      async updateOne(_filter, update) { Object.assign(order, update.$set); }
    },
    entries: {
      async createIndex() {},
      async findOne(filter) {
        return storedEntries.find(entry => entry.orderId === filter.orderId) ||
          storedEntries.find(entry => filter.$or?.some(condition =>
            (condition.orderId && entry.orderId === condition.orderId) ||
            (condition.paymentId && entry.paymentId === condition.paymentId)
          ));
      },
      async insertOne(entry) {
        if (storedEntries.some(item => item.orderId === entry.orderId || item.paymentId === entry.paymentId)) {
          const error = new Error("duplicate key");
          error.code = 11000;
          throw error;
        }
        storedEntries.push(entry);
      }
    }
  };
  const database = { collection(name) { return collections[name]; } };

  const first = await recordCapturedPayment(database, order._id, payment);
  const retry = await recordCapturedPayment(database, order._id, payment);
  assert.equal(first.verified, true);
  assert.deepEqual(retry, first);
  assert.equal(storedEntries.length, 1);
  assert.equal(order.status, "paid");
});

test("stores an uploaded photo only against the Instagram profile after capture", async () => {
  const photo = jpegDataUri();
  const order = {
    _id: "order_photo123",
    amountPaise: 15000,
    currency: "INR",
    status: "created",
    profilePhotoPending: true,
    entry: { name: "Asha", insta: "asha", yt: "AshaChannel", cat: "Women", bio: "", amt: 150 }
  };
  const payment = {
    id: "pay_photo123",
    order_id: order._id,
    amount: order.amountPaise,
    currency: "INR",
    status: "captured",
    captured: true
  };
  const storedEntries = [];
  const storedPhotos = [];
  const pendingPhoto = { _id: order._id, data: photo.split(",")[1] };
  const collections = {
    paymentOrders: {
      async findOne() { return order; },
      async updateOne(_filter, update) {
        Object.assign(order, update.$set);
        if (update.$unset) delete order.profilePhotoPending;
      }
    },
    entries: {
      async createIndex() {},
      async findOne() { return storedEntries[0]; },
      async insertOne(entry) { storedEntries.push(entry); }
    },
    pendingProfilePhotos: {
      async findOne() { return pendingPhoto; },
      async deleteOne() { return { deletedCount: 1 }; }
    },
    profilePhotos: {
      async updateOne(filter, update) {
        storedPhotos.push({ _id: filter._id, ...update.$set });
      }
    }
  };
  const database = { collection(name) { return collections[name]; } };

  const entry = await recordCapturedPayment(database, order._id, payment);

  assert.equal(entry.verified, true);
  assert.equal("profilePhotoData" in entry, false);
  assert.equal("profilePhotoData" in storedEntries[0], false);
  assert.deepEqual(storedPhotos.map(record => record._id), ["instagram:asha"]);
  assert.equal(storedPhotos[0].data, photo.split(",")[1]);
  assert.equal(order.profilePhotoPending, undefined);
});

test("exposes legacy entries as demo without leaking gateway identifiers", () => {
  const legacy = publicEntry({ name: "Old entry", amt: 50, paymentId: "client-value", verified: true });
  assert.equal(legacy.demo, true);
  assert.equal(legacy.verified, false);
  assert.equal("paymentId" in legacy, false);

  const verified = publicEntry({
    name: "Paid entry",
    amt: 50,
    orderId: "order_example123",
    paymentId: "pay_example123",
    paymentStatus: "captured"
  });
  assert.equal(verified.demo, false);
  assert.equal(verified.verified, true);
  assert.equal("paymentId" in verified, false);
});
