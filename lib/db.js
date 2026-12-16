const { MongoClient } = require("mongodb");

let databasePromise;

function requestError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function getDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw requestError(503, "Database is not configured.");

  if (!databasePromise) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    databasePromise = client.connect()
      .then(() => client.db(process.env.MONGODB_DB || "rankvia"))
      .catch(error => {
        databasePromise = undefined;
        throw error;
      });
  }

  return databasePromise;
}

module.exports = { getDatabase, requestError };
