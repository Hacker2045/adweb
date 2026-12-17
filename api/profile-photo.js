const { getDatabase } = require("../lib/db");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }

  const platform = req.query?.platform;
  const handle = req.query?.handle;
  if (typeof platform !== "string" || typeof handle !== "string") {
    return res.status(400).end();
  }

  const normalizedHandle = handle.toLowerCase();
  const validHandle = platform === "instagram"
    ? /^[a-z0-9._]{1,30}$/.test(normalizedHandle)
    : platform === "youtube" && /^[a-z0-9._-]{3,30}$/.test(normalizedHandle);
  if (!validHandle) return res.status(400).end();

  try {
    const database = await getDatabase();
    const photo = await database.collection("profilePhotos").findOne(
      { _id: `${platform}:${normalizedHandle}` },
      { projection: { data: 1, contentType: 1 } }
    );
    if (!photo || typeof photo.data !== "string" || photo.contentType !== "image/jpeg") {
      res.setHeader("Cache-Control", "no-store");
      return res.status(404).end();
    }

    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", "image/jpeg");
    return res.status(200).send(Buffer.from(photo.data, "base64"));
  } catch (error) {
    console.error("GetBoostly profile photo request failed:", error.message);
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).end();
  }
};
