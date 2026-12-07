import { redirect } from "next/navigation";
import { canManageSetup } from "@robrun/shared";
import { requireUser } from "@/lib/auth";
import { HqShell } from "@/components/HqShell";
import { SetupWizardClient } from "@/components/SetupWizardClient";
import { loadShellData } from "@/lib/shellProps";

export default async function SetupPage() {
  const ctx = await requireUser();
  if (!canManageSetup(ctx.user.rank)) {
    redirect("/");
  }

  const shellProps = await loadShellData(ctx);

  return (
    <HqShell {...shellProps}>
      <SetupWizardClient lang={ctx.user.lang} />
    </HqShell>
  );
}
