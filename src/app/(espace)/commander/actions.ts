"use server";

import { redirect } from "next/navigation";
import { requireClientUser } from "@/lib/auth";
import { orderSchema, placeOrder } from "@/lib/services/sims";

export type OrderState =
  | { error?: string; fieldErrors?: Record<string, string[] | undefined>; values?: Record<string, string> }
  | undefined;

export async function orderAction(_prev: OrderState, formData: FormData): Promise<OrderState> {
  const user = await requireClientUser();
  const values = Object.fromEntries(
    [...formData.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]),
  );
  const parsed = orderSchema.safeParse(values);
  if (!parsed.success) {
    return { error: "Merci de corriger le formulaire", fieldErrors: parsed.error.flatten().fieldErrors, values };
  }
  try {
    await placeOrder(user.client.id, user.id, parsed.data);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur inattendue", values };
  }
  redirect(`/sims?commande=ok&n=${parsed.data.quantity}`);
}
