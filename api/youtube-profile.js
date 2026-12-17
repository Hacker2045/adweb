const { getDatabase, requestError } = require("../lib/db");
const { fetchYoutubeProfile, normalizeYoutubeHandle } = require("../lib/youtube");

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const handle = normalizeYoutubeHandle(req.query?.handle);
    if (!handle) throw requestError(400, "Enter a valid YouTube handle.");

    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) throw requestError(503, "YouTube profile photos are not configured yet.");

    const database = await getDatabase();
    const storedHandle = { $regex: `^@?${escapeRegex(handle)}$`, $options: "i" };
    const exists = await database.collection("entries").findOne(
      { yt: storedHandle },
      { projection: { _id: 1 } }
    );
    if (!exists) throw requestError(404, "This YouTube handle is not on the leaderboard.");

    const cache = database.collection("youtubeProfiles");
    const cacheId = handle.toLowerCase();
    const cached = await cache.findOne({ _id: cacheId });
    if (cached && cached.cacheUntil > new Date()) {
      return res.status(200).json({
        profile: { channelId: cached.channelId, title: cached.title, avatarUrl: cached.avatarUrl }
      });
    }

    const profile = await fetchYoutubeProfile(handle, apiKey);
    if (!profile) throw requestError(404, "YouTube channel was not found.");

    await cache.updateOne(
      { _id: cacheId },
      { $set: { ...profile, cacheUntil: new Date(Date.now() + 24 * 60 * 60 * 1000) } },
      { upsert: true }
    );
    return res.status(200).json({ profile });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("GetBoostly YouTube profile lookup failed:", error.message);
    return res.status(500).json({ error: "Could not load the YouTube profile." });
  }
};
