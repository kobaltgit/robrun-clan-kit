import { HqShell } from "@/components/HqShell";
import { MapsClient } from "@/components/MapsClient";
import { loadPageContext } from "@/lib/shellProps";

export default async function MapsPage() {
  const ctx = await loadPageContext();
  return (
    <HqShell {...ctx.shellProps}>
      <MapsClient
        lang={ctx.user.lang}
        rank={ctx.user.rank}
        userId={ctx.user.id}
      />
    </HqShell>
  );
}
