import { isSafeArchiveText, normalizeArchiveMessage, normalizeArchiveQuery } from "./archive-policy.mjs";

const json = (data, status = 200) => Response.json(data, {
  status,
  headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
});

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || !left || left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i += 1) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

async function readJson(request, maxBytes = 48_000) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function authorized(request, env) {
  const expected = env.HISTORY_ARCHIVE_API_TOKEN;
  const actual = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return constantTimeEqual(actual, expected);
}

export default {
  async fetch(request, env) {
    if (!authorized(request, env)) return json({ error: "Unauthorized." }, 401);
    if (!env.HISTORY_ARCHIVE) return json({ error: "Archive database is not configured." }, 503);

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ status: "ok", storage: "d1", writes_enabled: true });
    }

    if (request.method === "POST" && url.pathname === "/v1/archive/messages") {
      const body = await readJson(request);
      if (!body || Object.keys(body).some((key) => !["session_id", "messages"].includes(key)) ||
          typeof body.session_id !== "string" ||
          !/^[A-Za-z0-9._:-]{1,160}$/.test(body.session_id) ||
          !Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) {
        return json({ error: "Invalid archive request." }, 400);
      }
      const messages = body.messages.map(normalizeArchiveMessage);
      if (messages.some((message) => message === null)) return json({ error: "Message rejected by archive policy." }, 400);
      const now = new Date().toISOString();
      const statements = messages.map((message) => env.HISTORY_ARCHIVE.prepare(
        "INSERT OR IGNORE INTO conversation_messages (session_id, message_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(body.session_id, message.id, message.role, message.content, now));
      let results;
      try {
        results = await env.HISTORY_ARCHIVE.batch(statements);
      } catch (error) {
        if (String(error).includes("history_archive_capacity_reached")) {
          return json({ error: "Archive storage cap reached; no more history will be written." }, 507);
        }
        throw error;
      }
      const inserted = results.reduce((sum, result) => sum + (result.meta?.changes ?? 0), 0);
      return json({ accepted: inserted, duplicates: messages.length - inserted });
    }

    if (request.method === "GET" && url.pathname === "/v1/archive/search") {
      const query = normalizeArchiveQuery(url.searchParams.get("q"));
      if (query.length < 2) return json({ messages: [] });
      const terms = [...new Set(query.split(/\s+/).filter((term) => term.length >= 2))].slice(0, 8);
      if (!terms.length) return json({ messages: [] });
      const where = terms.map(() => "lower(content) LIKE ?").join(" OR ");
      const bindings = terms.map((term) => "%" + term + "%");
      const requestedLimit = Number(url.searchParams.get("limit") ?? 8);
      const limit = Number.isInteger(requestedLimit) ? Math.max(1, Math.min(12, requestedLimit)) : 8;
      const result = await env.HISTORY_ARCHIVE.prepare(
        "SELECT session_id, message_id, role, content, created_at FROM conversation_messages WHERE " + where + " ORDER BY created_at DESC LIMIT ?"
      ).bind(...bindings, limit).all();
      return json({ messages: result.results ?? [] });
    }

    return json({ error: "Not found." }, 404);
  },
};
