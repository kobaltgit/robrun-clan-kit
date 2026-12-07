import { HqShell } from "@/components/HqShell";
import { CalculatorsClient } from "@/components/CalculatorsClient";
import { getWeaponsData } from "@/lib/gameData";
import { loadPageContext } from "@/lib/shellProps";

export default async function CalculatorsPage() {
  const [ctx, weapons] = await Promise.all([loadPageContext(), getWeaponsData()]);
  return (
    <HqShell {...ctx.shellProps}>
      <CalculatorsClient lang={ctx.user.lang} weapons={weapons} />
    </HqShell>
  );
}
