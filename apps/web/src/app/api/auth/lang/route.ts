import { NextRequest, NextResponse } from "next/server";
import { eq, getDb, users } from "@robrun/db";
import { SupportedLangSchema } from "@robrun/shared";
import { requireApiUser } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const ctx = await requireApiUser();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const parsed = SupportedLangSchema.safeParse(body.lang);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid language" }, { status: 400 });
  }

  const db = getDb();
  await db
    .update(users)
    .set({ lang: parsed.data, updatedAt: new Date() })
    .where(eq(users.id, ctx.user.id));

  return NextResponse.json({ ok: true, lang: parsed.data });
}
