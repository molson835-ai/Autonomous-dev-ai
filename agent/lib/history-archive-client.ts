import { env } from "node:process";

type ArchiveSearchResult = {
  status: "available" | "not_configured" | "unavailable";
  messages: Array<{
    session_id: string;
    message_id: string;
    role: "user" | "assistant";
    content: string;
    created_at: string;
  }>;
};

export async function searchConversationArchive(query: string, limit = 6): Promise<ArchiveSearchResult> {
  const baseUrl = env.HISTORY_ARCHIVE_API_URL;
  const token = env.HISTORY_ARCHIVE_API_TOKEN;
  if (!baseUrl || !token) return { status: "not_configured", messages: [] };

  try {
    const endpoint = new URL("/v1/archive/search", baseUrl);
    if (endpoint.protocol !== "https:") return { status: "unavailable", messages: [] };
    endpoint.searchParams.set("q", query.slice(0, 200));
    endpoint.searchParams.set("limit", String(Math.max(1, Math.min(8, limit))));
    const response = await fetch(endpoint, {
      headers: { authorization: "Bearer " + token },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!response.ok) return { status: "unavailable", messages: [] };
    const payload = await response.json() as { messages?: ArchiveSearchResult["messages"] };
    return {
      status: "available",
      messages: Array.isArray(payload.messages) ? payload.messages.slice(0, 8) : [],
    };
  } catch {
    return { status: "unavailable", messages: [] };
  }
}
