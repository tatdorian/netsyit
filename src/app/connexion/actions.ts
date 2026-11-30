"use server";

import { redirect } from "next/navigation";
import { login } from "@/lib/auth";

export async function loginAction(
  _prev: { error?: string; email?: string } | undefined,
  formData: FormData,
): Promise<{ error?: string; email?: string } | undefined> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Email et mot de passe requis", email };
  const ok = await login(email, password);
  if (!ok) return { error: "Identifiants incorrects", email };
  redirect("/");
}
