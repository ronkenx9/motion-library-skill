import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { one, run } from "./db";
import { ensureSeeded } from "./seed";
export { hashPassword, verifyPassword } from "./auth-hash";

export const SESSION_COOKIE = "retake_session";

export type CurrentUser = {
  id: number;
  email: string;
  name: string;
  handle: string;
  hue: number;
  headline: string;
  is_creator: number;
  is_admin: number;
};

export async function startSession(userId: number) {
  const token = crypto.randomBytes(24).toString("hex");
  const expires = new Date(Date.now() + 30 * 86400000);
  run("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", token, userId, expires.toISOString());
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", expires });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) run("DELETE FROM sessions WHERE token = ?", token);
  jar.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<CurrentUser | null> {
  await ensureSeeded();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return (
    one<CurrentUser>(
      `SELECT u.id, u.email, u.name, u.handle, u.hue, u.headline, u.is_creator, u.is_admin
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?`,
      token,
      new Date().toISOString(),
    ) ?? null
  );
}

export async function requireUser(next = "/") {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}
