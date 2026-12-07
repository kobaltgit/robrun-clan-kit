import { HqShell } from "@/components/HqShell";
import { RosterClient } from "@/components/RosterClient";
import { loadPageContext } from "@/lib/shellProps";

export default async function RosterPage() {
  const ctx = await loadPageContext();
  return (
    <HqShell {...ctx.shellProps}>
      <RosterClient lang={ctx.user.lang} />
    </HqShell>
  );
}
