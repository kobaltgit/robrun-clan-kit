export function parseCsv(text: string): Array<Record<string, string>> {
  const cleanText = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i]!;
    const next = cleanText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  const headers = (rows[0] ?? []).map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]!] = cols[j] ?? "";
    }
    return obj;
  });
}

export async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "RobRun-Clan-Kit-DataSync/0.1" },
    });
    if (!res.ok) {
      console.warn(`[sync-data] WARN ${url} -> HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    console.warn(`[sync-data] WARN ${url} -> ${(err as Error).message}`);
    return null;
  }
}

export async function fetchTextSafe(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "RobRun-Clan-Kit-DataSync/0.1" },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseBarterCards(html: string | null) {
  if (!html) return [];
  const matches = [...html.matchAll(/<article[^>]*>([\s\S]*?)<\/article>/gi)];
  return matches.map((m, idx) => {
    const body = stripTags(m[1] ?? "");
    return {
      index: idx + 1,
      text: body,
    };
  });
}
