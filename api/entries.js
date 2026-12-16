const { MongoClient } = require("mongodb");

const sampleEntries = [
  { _id: "sample-arjun", name: "Sample Arjun", insta: "sample_arjun", yt: "sample_arjun", cat: "Men", amt: 5100, t: Date.now() - 864e5, bio: "" },
  { _id: "sample-priya", name: "Sample Priya", insta: "sample_priya", yt: "", cat: "Women", amt: 2500, t: Date.now() - 864e5, bio: "" },
  { _id: "sample-kabir", name: "Sample Kabir", insta: "", yt: "sample_kabir", cat: "Men", amt: 1100, t: Date.now() - 864e5, bio: "" }
];

let clientPromise;
let seedPromise;

function requestError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function validateEntry(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw requestError(400, "Invalid entry.");
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const insta = typeof body.insta === "string" ? body.insta.trim().replace(/^@/, "").toLowerCase() : "";
  const yt = typeof body.yt === "string" ? body.yt.trim().replace(/^@/, "") : "";
  const bio = typeof body.bio === "string" ? body.bio.trim() : "";
  const amount = Number(body.amt);
  const categories = ["Men", "Women", "Other"];

  if (!name || name.length > 30) throw requestError(400, "Enter a name of up to 30 characters.");
  if (!insta && !yt) throw requestError(400, "Add an Instagram ID or YouTube handle.");
  if (insta && !/^[A-Za-z0-9._]{1,30}$/.test(insta)) throw requestError(400, "Enter a valid Instagram ID.");
  if (yt && !/^[A-Za-z0-9._-]{3,30}$/.test(yt)) throw requestError(400, "Enter a valid YouTube handle.");
  if (!categories.includes(body.cat)) throw requestError(400, "Choose a valid category.");
  if (!Number.isInteger(amount) || amount < 10 || amount > 1000000) {
    throw requestError(400, "Amount must be between ₹10 and ₹1,000,000.");
  }
  if (bio.length > 80) throw requestError(400, "Bio must be 80 characters or fewer.");

  return { name, insta, yt, cat: body.cat, amt: amount, t: Date.now(), bio };
}

async function getEntriesCollection() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw requestError(503, "Database is not configured.");

  if (!clientPromise) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    clientPromise = client.connect();
  }

  try {
    const client = await clientPromise;
    return client.db(process.env.MONGODB_DB || "rankvia").collection("entries");
  } catch (error) {
    clientPromise = undefined;
    throw error;
  }
}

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

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const newEntry = req.method === "POST" ? validateEntry(req.body) : null;
    const entries = await getEntriesCollection();

    if (req.method === "GET") {
      await ensureSampleEntries(entries);
      const stats = entries.db.collection("stats");
      await stats.updateOne({ _id: "visits" }, { $inc: { count: 1 } }, { upsert: true });
      const [items, visitCount] = await Promise.all([
        entries.find({}, { projection: { _id: 0, name: 1, insta: 1, yt: 1, cat: 1, amt: 1, t: 1, bio: 1 } }).toArray(),
        stats.findOne({ _id: "visits" }, { projection: { _id: 0, count: 1 } })
      ]);
      return res.status(200).json({ entries: items, visits: visitCount.count });
    }

    await entries.insertOne(newEntry);
    return res.status(201).json({ entry: newEntry });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("Rankvia database request failed:", error.message);
    return res.status(500).json({ error: "Database request failed." });
  }
};
