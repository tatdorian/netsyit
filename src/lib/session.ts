import { jwtVerify, SignJWT } from "jose";

/** Utilisable côté middleware (Edge) : pas de dépendance à Prisma ici. */

export const SESSION_COOKIE = "netsyit_session";
export const SESSION_DURATION_S = 60 * 60 * 12;

export interface SessionPayload {
  uid: string;
  role: "ADMIN" | "CLIENT";
}

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET doit faire au moins 32 caractères");
  return new TextEncoder().encode(s);
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_S}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (typeof payload.uid !== "string") return null;
    if (payload.role !== "ADMIN" && payload.role !== "CLIENT") return null;
    return { uid: payload.uid, role: payload.role };
  } catch {
    return null;
  }
}
