const SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i,
  /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/i,
  /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|client[_-]?secret)\s*[:=]\s*[^\s,;]{8,}/i,
  /\bsk-[A-Za-z0-9_-]{16,}/i,
];

export function isSafeArchiveText(value, maxLength = 6000) {
  if (typeof value !== "string") return false;
  const text = value.trim();
  return Boolean(text) && text.length <= maxLength &&
    !SECRET_PATTERNS.some((pattern) => pattern.test(text));
}

export function normalizeArchiveQuery(value, maxLength = 200) {
  if (typeof value !== "string") return "";
  return value.toLowerCase().replace(/[^a-z0-9 _-]/g, " ").trim().slice(0, maxLength);
}

export function normalizeArchiveMessage(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  if (keys.some((key) => !["id", "role", "content"].includes(key))) return null;
  if (typeof value.id !== "string" || !/^[A-Za-z0-9._:-]{1,160}$/.test(value.id)) return null;
  if (value.role !== "user" && value.role !== "assistant") return null;
  if (!isSafeArchiveText(value.content)) return null;
  return { id: value.id, role: value.role, content: value.content.trim() };
}
