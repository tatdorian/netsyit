"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hashPassword, requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { previousPeriod, currentPeriod } from "@/lib/period";
import { closePeriod, type CloseReport } from "@/lib/services/invoicing";

const clientSchema = z.object({
  name: z.string().trim().min(2, "Nom requis"),
  tiimeClientId: z.string().trim().min(1, "Identifiant Tiime requis"),
  siret: z
    .string()
    .transform((s) => s.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{14}$/, "SIRET à 14 chiffres")),
  userName: z.string().trim().min(2, "Nom du contact requis"),
  userEmail: z.string().trim().toLowerCase().email("Email invalide"),
  userPassword: z.string().min(10, "10 caractères minimum"),
});

export type CreateClientState =
  | { ok?: boolean; error?: string; fieldErrors?: Record<string, string[] | undefined>; values?: Record<string, string> }
  | undefined;

export async function createClientAction(_prev: CreateClientState, formData: FormData): Promise<CreateClientState> {
  await requireAdmin();
  const raw = Object.fromEntries(formData);
  // On renvoie la saisie (sauf le mot de passe) pour ne pas vider le formulaire en cas d'erreur
  const values = Object.fromEntries(
    Object.entries(raw)
      .filter(([k]) => k !== "userPassword" && !k.startsWith("$"))
      .map(([k, v]) => [k, String(v)]),
  );
  const parsed = clientSchema.safeParse(raw);
  if (!parsed.success) return { error: "Formulaire incomplet", fieldErrors: parsed.error.flatten().fieldErrors, values };
  const d = parsed.data;
  try {
    await prisma.client.create({
      data: {
        name: d.name,
        tiimeClientId: d.tiimeClientId,
        siret: d.siret,
        users: {
          create: {
            name: d.userName,
            email: d.userEmail,
            passwordHash: await hashPassword(d.userPassword),
            role: "CLIENT",
          },
        },
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { error: "Un compte existe déjà avec cet email", values };
    }
    throw e;
  }
  revalidatePath("/admin/clients");
  return { ok: true };
}

export async function closePreviousMonthAction(): Promise<{ period: string; reports: CloseReport[] }> {
  await requireAdmin();
  const period = previousPeriod(currentPeriod());
  const reports = await closePeriod(period);
  revalidatePath("/admin/clients");
  return { period, reports };
}
