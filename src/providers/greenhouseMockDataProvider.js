import { Buffer } from "node:buffer";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BASE,
  fetchAllPages,
  makeAbsolute,
  with429Retries,
} from "./greenhouseApiUtils.js";

const MOCK_DATA_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "mock-data",
);

// reads Authorization header from request
function readAuthorizationHeader(init) {
  if (!init?.headers) return undefined;
  const h = init.headers;
  if (typeof h.get === "function") {
    return h.get("Authorization") ?? h.get("authorization") ?? undefined;
  }
  const name = Object.keys(h).find((k) => k.toLowerCase() === "authorization");
  return name ? String(h[name]).trim() : undefined;
}

//decodes Basic Authorization into {username, password} or null
function parseHarvestBasicCredentials(authorizationHeader) {
  if (!authorizationHeader || typeof authorizationHeader !== "string")
    return null;
  if (!authorizationHeader.startsWith("Basic ")) return null;
  let raw;
  try {
    raw = Buffer.from(
      authorizationHeader.replace(/^Basic\s+/i, "").trim(),
      "base64",
    ).toString("utf8");
  } catch {
    return null;
  }
  const i = raw.indexOf(":");
  if (i < 0) return null;
  return { username: raw.slice(0, i), password: raw.slice(i + 1) };
}

//builds a Harvest-style Link header value for the mock server (real Harvest sends this in HTTP)
function makeHarvestNextLink(nextUrl) {
  if (!nextUrl) return null;
  return `<${nextUrl}>; rel="next"`;
}

async function readMockJson(fileName) {
  const filePath = path.join(MOCK_DATA_DIR, fileName);
  const text = await fs.readFile(filePath, "utf8");
  return JSON.parse(text);
}

//mock harvest: per request, checks auth then loads mock-data as { data, link }
export function createGreenhouseMockProvider(options) {
  const expectedAuthorizationHeader = String(
    options?.authorizationHeader || "",
  ).trim();
  const expectedApiKey = String(options?.apiKey || "").trim();

  if (!expectedApiKey) {
    throw new Error("createGreenhouseMockProvider({ apiKey }) is required.");
  }
  if (!expectedAuthorizationHeader.startsWith("Basic ")) {
    throw new Error(
      "createGreenhouseMockProvider({ authorizationHeader }) requires the consumer Basic header from index.js.",
    );
  }

  // Lookup table so that when a request is made for a specific application id, it loads the matching file from the mock-data folder
  const interviewsPage1FileByAppId = {
    102: "interviews_app_102_page1.json",
    201: "interviews_app_201_page1.json",
    301: "interviews_app_301_page1.json",
    401: "interviews_app_401_page1.json",
  };

  let app101AlreadyThrew429 = false;

  async function mockHarvestGet(fullUrl, init = {}) {
    const sent = readAuthorizationHeader(init);
    const creds = parseHarvestBasicCredentials(sent);
    if (!creds || creds.password !== "" || creds.username !== expectedApiKey) {
      const err = new Error(
        "Harvest API 401 Unauthorized: invalid Basic credentials (mock decodes Authorization like Harvest would).",
      );
      err.code = 401;
      throw err;
    }

    const url = new URL(makeAbsolute(fullUrl));
    const page = Number.parseInt(url.searchParams.get("page") || "1", 10);
    const pathname = url.pathname;

    //simulates multiple pages of candidates for pagination
    if (pathname === "/v1/candidates") {
      if (page === 1) {
        return {
          data: await readMockJson("candidates_page1.json"),
          link: makeHarvestNextLink(`${BASE}/candidates?per_page=100&page=2`),
        };
      }
      if (page === 2)
        return {
          data: await readMockJson("candidates_page2.json"),
          link: null,
        };
      return { data: [], link: null };
    }

    //simulates list scheduled interviews for this application endpoint.
    const match = pathname.match(
      /^\/v1\/applications\/(\d+)\/scheduled_interviews$/,
    );
    if (!match)
      throw new Error(`Mock route not implemented for URL: ${url.toString()}`);

    const appId = Number.parseInt(match[1], 10);

    //special case for application 101 to test for pagination and rate limiting
    if (appId === 101) {
      if (page === 1 && !app101AlreadyThrew429) {
        app101AlreadyThrew429 = true;
        const err = new Error(
          "Harvest API 429 Too Many Requests: rate limit exceeded. Retry after 2 seconds.",
        );
        err.code = 429;
        err.retryAfterSec = 2;
        throw err;
      }
      if (page === 1) {
        return {
          data: await readMockJson("interviews_app_101_page1.json"),
          link: makeHarvestNextLink(
            `${BASE}/applications/101/scheduled_interviews?per_page=100&page=2`,
          ),
        };
      }
      if (page === 2)
        return {
          data: await readMockJson("interviews_app_101_page2.json"),
          link: null,
        };
      return { data: [], link: null };
    }

    if (page === 1) {
      const fileName = interviewsPage1FileByAppId[appId];
      if (fileName) return { data: await readMockJson(fileName), link: null };
    }

    return { data: [], link: null };
  }

  //attaches authorization header on each GET
  async function mockHarvestFetchTransport(fullUrl) {
    return mockHarvestGet(fullUrl, {
      headers: { Authorization: expectedAuthorizationHeader },
    });
  }

  const fetchPage = with429Retries(mockHarvestFetchTransport, 5);

  return {
    listCandidatesAll: () =>
      fetchAllPages("/candidates?per_page=100&page=1", fetchPage),
    listScheduledInterviewsByApplication: (applicationId) =>
      fetchAllPages(
        `/applications/${applicationId}/scheduled_interviews?per_page=100&page=1`,
        fetchPage,
      ),
  };
}
