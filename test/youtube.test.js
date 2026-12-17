const test = require("node:test");
const assert = require("node:assert/strict");
const { fetchYoutubeProfile, normalizeYoutubeHandle } = require("../lib/youtube");

test("normalizes valid YouTube handles and rejects invalid values", () => {
  assert.equal(normalizeYoutubeHandle("  @RankVia.01  "), "RankVia.01");
  assert.equal(normalizeYoutubeHandle("ab"), null);
  assert.equal(normalizeYoutubeHandle("https://youtube.com/@RankVia"), null);
  assert.equal(normalizeYoutubeHandle(null), null);
});

test("fetches a channel profile without exposing the API key in the result", async () => {
  const originalFetch = global.fetch;
  let requestedUrl;
  global.fetch = async url => {
    requestedUrl = new URL(url);
    return {
      ok: true,
      async json() {
        return {
          items: [{
            id: "UC123",
            snippet: {
              title: "Rankvia Channel",
              thumbnails: { high: { url: "https://yt3.googleusercontent.com/avatar.jpg" } }
            }
          }]
        };
      }
    };
  };

  try {
    const profile = await fetchYoutubeProfile("RankVia", "server-secret");
    assert.equal(requestedUrl.searchParams.get("forHandle"), "RankVia");
    assert.equal(requestedUrl.searchParams.get("key"), "server-secret");
    assert.deepEqual(profile, {
      channelId: "UC123",
      title: "Rankvia Channel",
      avatarUrl: "https://yt3.googleusercontent.com/avatar.jpg"
    });
    assert.equal(JSON.stringify(profile).includes("server-secret"), false);
  } finally {
    global.fetch = originalFetch;
  }
});

test("rejects profile images hosted outside YouTube's avatar hosts", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    async json() {
      return {
        items: [{
          id: "UC123",
          snippet: {
            title: "Rankvia Channel",
            thumbnails: { high: { url: "https://example.com/avatar.jpg" } }
          }
        }]
      };
    }
  });

  try {
    await assert.rejects(fetchYoutubeProfile("RankVia", "server-secret"), /supported profile image/);
  } finally {
    global.fetch = originalFetch;
  }
});
