import { HqShell } from "@/components/HqShell";
import { ShipmentsClient } from "@/components/ShipmentsClient";
import { loadPageContext } from "@/lib/shellProps";

export default async function ShipmentsPage() {
  const ctx = await loadPageContext();
  return (
    <HqShell {...ctx.shellProps}>
      <ShipmentsClient lang={ctx.user.lang} rank={ctx.user.rank} />
    </HqShell>
  );
}
