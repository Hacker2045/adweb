const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/entries");

test("does not allow direct unverified entry writes", async () => {
  const headers = {};
  let statusCode;
  let body;
  const res = {
    setHeader(name, value) { headers[name] = value; },
    status(code) {
      statusCode = code;
      return this;
    },
    json(value) {
      body = value;
      return this;
    }
  };

  await handler({ method: "POST" }, res);

  assert.equal(statusCode, 405);
  assert.equal(headers.Allow, "GET");
  assert.deepEqual(body, { error: "Method not allowed." });
});
