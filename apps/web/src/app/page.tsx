import {
  and,
  asc,
  desc,
  eq,
  getDb,
  ledgerEntries,
  operations,
  sql,
  stashRequests,
} from "@robrun/db";
import { HqShell } from "@/components/HqShell";
import { DashboardClient } from "@/components/DashboardClient";
import { loadPageContext } from "@/lib/shellProps";

export default async function DashboardPage() {
  const ctx = await loadPageContext();
  const db = getDb();

  const [walletSums, ops, requests] = await Promise.all([
    db
      .select({
        wallet: ledgerEntries.wallet,
        balance: sql<string>`coalesce(sum(case when ${ledgerEntries.direction} = 'in' then ${ledgerEntries.amount} else -${ledgerEntries.amount} end), 0)::bigint`,
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.seasonId, ctx.activeSeason.id))
      .groupBy(ledgerEntries.wallet),
    db
      .select()
      .from(operations)
      .where(and(eq(operations.seasonId, ctx.activeSeason.id), eq(operations.status, "open")))
      .orderBy(asc(operations.scheduledAt))
      .limit(6),
    db
      .select({
        id: stashRequests.id,
        itemKey: stashRequests.itemKey,
        itemName: stashRequests.itemName,
        qtyNeeded: stashRequests.qtyNeeded,
        qtyFulfilled: stashRequests.qtyFulfilled,
      })
      .from(stashRequests)
      .where(and(eq(stashRequests.seasonId, ctx.activeSeason.id), eq(stashRequests.status, "open")))
      .orderBy(desc(stashRequests.createdAt))
      .limit(6),
  ]);

  let cleanBalance = 0;
  let dirtyBalance = 0;
  for (const row of walletSums) {
    const val = Number(row.balance || 0);
    if (row.wallet === "clean") cleanBalance = val;
    else if (row.wallet === "dirty") dirtyBalance = val;
  }

  return (
    <HqShell {...ctx.shellProps}>
      <DashboardClient
        lang={ctx.user.lang}
        rank={ctx.user.rank}
        seasonNumber={ctx.activeSeason.seasonNumber}
        serverName={ctx.activeSeason.serverName}
        cleanBalance={cleanBalance}
        dirtyBalance={dirtyBalance}
        upcomingOps={ops.map((o) => ({
          id: o.id,
          type: o.type,
          title: o.title,
          targetId: o.targetId,
          format: o.format,
          scheduledAtIso: o.scheduledAt.toISOString(),
        }))}
        openRequests={requests}
      />
    </HqShell>
  );
}
