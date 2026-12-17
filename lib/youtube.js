function normalizeYoutubeHandle(value) {
  if (typeof value !== "string") return null;
  const handle = value.trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(handle)) return null;
  return handle;
}

function requestError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function isYoutubeAvatarUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "yt3.googleusercontent.com" || url.hostname === "yt3.ggpht.com");
  } catch {
    return false;
  }
}

async function fetchYoutubeProfile(handle, apiKey) {
  const url = new URL("https://www.googleapis.com/youtube/v3/channels");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("forHandle", handle);
  url.searchParams.set("key", apiKey);

  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  } catch (error) {
    console.error("YouTube Data API request failed:", error.message);
    throw requestError(502, "YouTube profile lookup is temporarily unavailable.");
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw requestError(502, "YouTube returned an invalid profile response.");
  }

  if (!response.ok) {
    console.error("YouTube Data API returned an error:", response.status, data?.error?.status || "unknown");
    throw requestError(502, "YouTube profile lookup failed. Check the API key and quota.");
  }

  const channel = data.items?.[0];
  if (!channel || typeof channel.id !== "string" || typeof channel.snippet?.title !== "string") {
    return null;
  }

  const thumbnails = channel.snippet.thumbnails || {};
  const avatarUrl = [thumbnails.high?.url, thumbnails.medium?.url, thumbnails.default?.url]
    .find(isYoutubeAvatarUrl);
  if (!avatarUrl) {
    throw requestError(502, "YouTube did not return a supported profile image.");
  }

  return {
    channelId: channel.id,
    title: channel.snippet.title,
    avatarUrl
  };
}

module.exports = { fetchYoutubeProfile, normalizeYoutubeHandle, requestError };
