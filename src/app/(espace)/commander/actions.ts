"use server";

import { redirect } from "next/navigation";
import { requireClientUser } from "@/lib/auth";
import { orderSchema, placeOrder } from "@/lib/services/sims";

export type OrderState =
  | {
      error?: string;
      fieldErrors?: Record<string, string[] | undefined>;
      values?: Record<string, string>;
      /** Commande partiellement acceptée par Netwo */
      partial?: { created: number; errors: string[] };
    }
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

  let result;
  try {
    result = await placeOrder(user.client.id, user.id, parsed.data);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur inattendue", values };
  }

  if (result.created === 0) {
    return { error: "Aucune carte n'a pu être activée.", partial: result, values };
  }
  if (result.errors.length > 0) return { partial: result };
  redirect(`/sims?commande=ok&n=${result.created}`);
}
