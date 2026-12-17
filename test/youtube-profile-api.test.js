const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/youtube-profile");

function response() {
  const headers = {};
  return {
    headers,
    statusCode: undefined,
    body: undefined,
    setHeader(name, value) { headers[name] = value; },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test("YouTube profile endpoint rejects invalid handles", async () => {
  const res = response();
  await handler({ method: "GET", query: { handle: "https://youtube.com/@fake" } }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /valid YouTube handle/);
});

test("YouTube profile endpoint requires a server-side API key", async () => {
  const previous = process.env.YOUTUBE_API_KEY;
  delete process.env.YOUTUBE_API_KEY;
  try {
    const res = response();
    await handler({ method: "GET", query: { handle: "RankVia" } }, res);
    assert.equal(res.statusCode, 503);
    assert.match(res.body.error, /not configured yet/);
  } finally {
    if (previous === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = previous;
  }
});
