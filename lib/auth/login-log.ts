import { addDoc, collection } from "firebase/firestore";
import type { User } from "firebase/auth";
import { db } from "@/lib/firebase/config";

export type AuthMethod = "email" | "google";
export type AuthEvent = "signup" | "login" | "logout";

export async function recordLoginLog(opts: {
  user: User;
  event: AuthEvent;
  method: AuthMethod;
  ip?: string | null;
  userAgent?: string | null;
}) {
  try {
    await addDoc(collection(db, "login_logs"), {
      user_id: opts.user.uid,
      email: opts.user.email ?? "",
      full_name: opts.user.displayName ?? "",
      event: opts.event,
      method: opts.method,
      ip: opts.ip ?? null,
      user_agent: opts.userAgent ?? null,
      created_at: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("Failed to record login log:", error?.message || error);
  }
}
