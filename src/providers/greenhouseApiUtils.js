import { Buffer } from "node:buffer";

export const BASE = "https://harvest.greenhouse.io/v1";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

//builds Harvest Authorization: Basic (key as username, empty password).
export function buildHarvestAuthorizationHeader(apiKey) {
  const trimmed = String(apiKey || "").trim();
  const b64 = Buffer.from(`${trimmed}:`, "utf8").toString("base64");
  return `Basic ${b64}`;
}

//makes sure Harvest URLs are absolute
export function makeAbsolute(pathOrUrl) {
  if (pathOrUrl.startsWith("http")) return pathOrUrl;
  const slash = pathOrUrl.startsWith("/") ? "" : "/";
  return `${BASE}${slash}${pathOrUrl}`;
}

//finds the next URL in the link header if there is to see if there are more pages to read data from
export function parseNextUrl(linkHeader) {
  if (!linkHeader || typeof linkHeader !== "string") return null;
  for (const part of linkHeader.split(",")) {
    const match = part.trim().match(/^<([^>]+)>;\s*rel="next"/);
    if (match) return match[1];
  }
  return null;
}

//handles rate limiting errors by retrying the same url up to 5 times
export async function getJsonWith429Retry(fetchOnce, url, max429Retries = 5) {
  let attempt = 0;
  for (;;) {
    try {
      return await fetchOnce(url);
    } catch (err) {
      if (err?.code !== 429) throw err;
      if (attempt >= max429Retries) {
        throw new Error(
          `Harvest API 429 Too Many Requests: retry limit reached after ${max429Retries} attempts.`,
        );
      }
      const retryAfterSec = Number.isFinite(err.retryAfterSec)
        ? err.retryAfterSec
        : Math.min(60, 2 ** attempt);
      const waitSeconds =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? retryAfterSec
          : attempt + 1;
      await sleep(waitSeconds * 1000);
      attempt += 1;
    }
  }
}

//max 5 retries for rate limiting
export function with429Retries(fetchOnce, max429Retries = 5) {
  return (fullUrl) => getJsonWith429Retry(fetchOnce, fullUrl, max429Retries);
}

//pagination loop that follows the Link header to get all pages of data
export async function fetchAllPages(firstRelativePath, fetchPage) {
  const items = [];
  let nextUrl = makeAbsolute(firstRelativePath);

  while (nextUrl) {
    const { data, link } = await fetchPage(nextUrl);
    if (!Array.isArray(data))
      throw new Error("Expected array response from list endpoint");
    items.push(...data);
    nextUrl = parseNextUrl(link);
  }

  return items;
}
