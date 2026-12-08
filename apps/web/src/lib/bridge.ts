function getBridgeSecret(): string {
  const secret = process.env.INTERNAL_BRIDGE_SECRET?.trim() || "";
  if (
    process.env.NODE_ENV === "production" &&
    (!secret || secret.startsWith("change_me"))
  ) {
    throw new Error("INTERNAL_BRIDGE_SECRET must be set to a secure non-default value in production");
  }
  return secret;
}

export async function callBotBridge<T = unknown>(
  endpoint: string,
  method: "GET" | "POST" = "POST",
  body?: unknown
): Promise<{ ok: boolean; status?: number; data?: T; error?: string }> {
  const baseUrl = process.env.BOT_BRIDGE_URL || "http://bot:3001";
  const secret = getBridgeSecret();
  try {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "x-bridge-secret": secret,
      },
      body: method === "POST" && body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) {
      return { ok: false, status: res.status, error: json.error || `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, data: json };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
