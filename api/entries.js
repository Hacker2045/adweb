const { getDatabase, requestError } = require("../lib/db");
const { publicEntry } = require("../lib/payment");

const sampleEntries = [
  { _id: "sample-arjun", name: "Sample Arjun", insta: "sample_arjun", yt: "sample_arjun", cat: "Men", amt: 5100, t: Date.now() - 864e5, bio: "", demo: true },
  { _id: "sample-priya", name: "Sample Priya", insta: "sample_priya", yt: "", cat: "Women", amt: 2500, t: Date.now() - 864e5, bio: "", demo: true },
  { _id: "sample-kabir", name: "Sample Kabir", insta: "", yt: "sample_kabir", cat: "Men", amt: 1100, t: Date.now() - 864e5, bio: "", demo: true }
];

let seedPromise;

async function ensureSampleEntries(collection) {
  if (!seedPromise) {
    seedPromise = Promise.all(sampleEntries.map(({ _id, ...entry }) =>
      collection.updateOne({ _id }, { $setOnInsert: entry }, { upsert: true })
    )).catch(error => {
      seedPromise = undefined;
      throw error;
    });
  }
  await seedPromise;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const database = await getDatabase();
    const entries = database.collection("entries");
    await ensureSampleEntries(entries);
    const stats = database.collection("stats");
    if (req.query?.refresh === "1") {
      await stats.updateOne({ _id: "visits" }, { $setOnInsert: { count: 0 } }, { upsert: true });
    } else {
      await stats.updateOne({ _id: "visits" }, { $inc: { count: 1 } }, { upsert: true });
    }
    const [items, visitCount] = await Promise.all([
      entries.find({}, {
        projection: {
          _id: 0, name: 1, insta: 1, yt: 1, cat: 1, amt: 1, t: 1, bio: 1,
          orderId: 1, paymentId: 1, paymentStatus: 1
        }
      }).toArray(),
      stats.findOne({ _id: "visits" }, { projection: { _id: 0, count: 1 } })
    ]);
    const photoKeys = [...new Set(items.flatMap(entry => [
      ...(typeof entry.insta === "string" && entry.insta ? [`instagram:${entry.insta.toLowerCase()}`] : []),
      ...(typeof entry.yt === "string" && entry.yt ? [`youtube:${entry.yt.toLowerCase()}`] : [])
    ]))];
    const photos = photoKeys.length
      ? await database.collection("profilePhotos").find(
        { _id: { $in: photoKeys } },
        { projection: { _id: 1, updatedAt: 1 } }
      ).toArray()
      : [];
    const photoByIdentity = new Map(photos.map(photo => [photo._id, photo]));
    const publicEntries = items.map(entry => {
      const identities = [
        ...(typeof entry.insta === "string" && entry.insta ? [`instagram:${entry.insta.toLowerCase()}`] : []),
        ...(typeof entry.yt === "string" && entry.yt ? [`youtube:${entry.yt.toLowerCase()}`] : [])
      ];
      const identity = identities.find(key => photoByIdentity.has(key));
      const photo = identity && photoByIdentity.get(identity);
      if (!photo) return publicEntry(entry);
      const separator = identity.indexOf(":");
      const platform = identity.slice(0, separator);
      const handle = identity.slice(separator + 1);
      const version = photo.updatedAt instanceof Date ? photo.updatedAt.getTime() : 0;
      return publicEntry({
        ...entry,
        profilePhotoUrl: `/api/profile-photo?platform=${platform}&handle=${encodeURIComponent(handle)}&v=${version}`
      });
    });
    return res.status(200).json({ entries: publicEntries, visits: visitCount.count });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("GetBoostly database request failed:", error.message);
    return res.status(500).json({ error: "Database request failed." });
  }
};
