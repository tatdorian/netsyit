"use server";

import { revalidatePath } from "next/cache";
import { requireClientUser } from "@/lib/auth";
import { cancelTermination, reactivateSim, renameSim, suspendSim, terminateSim } from "@/lib/services/sims";

type Result = { error?: string };

async function run(fn: (clientId: string) => Promise<void>): Promise<Result> {
  const user = await requireClientUser();
  try {
    await fn(user.client.id);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur inattendue" };
  }
  revalidatePath("/sims", "layout");
  revalidatePath("/tableau-de-bord");
  return {};
}

export async function renameSimAction(simId: string, label: string) {
  return run((clientId) => renameSim(clientId, simId, label));
}
export async function suspendSimAction(simId: string) {
  return run((clientId) => suspendSim(clientId, simId));
}
export async function reactivateSimAction(simId: string) {
  return run((clientId) => reactivateSim(clientId, simId));
}
export async function terminateSimAction(simId: string) {
  return run((clientId) => terminateSim(clientId, simId));
}
export async function cancelTerminationAction(simId: string) {
  return run((clientId) => cancelTermination(clientId, simId));
}
