import { HqShell } from "@/components/HqShell";
import { TreasuryClient } from "@/components/TreasuryClient";
import { loadPageContext } from "@/lib/shellProps";

export default async function TreasuryPage() {
  const ctx = await loadPageContext();
  return (
    <HqShell {...ctx.shellProps}>
      <TreasuryClient lang={ctx.user.lang} rank={ctx.user.rank} />
    </HqShell>
  );
}
