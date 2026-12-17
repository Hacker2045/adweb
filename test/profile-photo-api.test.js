const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/profile-photo");

function response() {
  return {
    headers: {},
    statusCode: undefined,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) {
      this.statusCode = code;
      return this;
    },
    end() { return this; }
  };
}

test("profile photo endpoint rejects unsupported methods", async () => {
  const res = response();
  await handler({ method: "POST" }, res);

  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, "GET");
});

test("profile photo endpoint validates platform handles before database access", async () => {
  const res = response();
  await handler({
    method: "GET",
    query: { platform: "instagram", handle: "https://example.com/photo.jpg" }
  }, res);

  assert.equal(res.statusCode, 400);
});

test("profile photo endpoint does not accept YouTube photo requests", async () => {
  const res = response();
  await handler({
    method: "GET",
    query: { platform: "youtube", handle: "AshaChannel" }
  }, res);

  assert.equal(res.statusCode, 400);
});
