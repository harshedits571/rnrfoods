import { firebaseConfig } from "./config";

export type VerifiedCustomer = {
  uid: string;
  email: string;
  displayName?: string;
};

export async function verifyCustomerFromRequest(
  request: Request
): Promise<VerifiedCustomer | null> {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const user = data?.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: user.localId,
      email: user.email || "",
      displayName: user.displayName || "",
    };
  } catch {
    return null;
  }
}
