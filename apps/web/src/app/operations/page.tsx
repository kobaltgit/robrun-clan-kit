import { HqShell } from "@/components/HqShell";
import { OperationsClient } from "@/components/OperationsClient";
import { loadPageContext } from "@/lib/shellProps";

export default async function OperationsPage() {
  const ctx = await loadPageContext();
  return (
    <HqShell {...ctx.shellProps}>
      <OperationsClient
        lang={ctx.user.lang}
        rank={ctx.user.rank}
        userId={ctx.user.id}
        guildId={ctx.settings.guildId}
      />
    </HqShell>
  );
}
