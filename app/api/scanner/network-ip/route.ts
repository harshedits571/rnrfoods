import { NextResponse } from "next/server";
import os from "os";
import { requireAdminSession } from "@/lib/admin/auth/admin-guard";

export async function GET() {
  const authCheck = await requireAdminSession();
  if (!authCheck.ok) return authCheck.response;
  const interfaces = os.networkInterfaces();
  let lanIp: string | null = null;

  for (const name of Object.keys(interfaces)) {
    const addrs = interfaces[name] || [];
    for (const addr of addrs) {
      if (
        addr.family === "IPv4" &&
        !addr.internal &&
        !addr.address.startsWith("169.254.")
      ) {
        lanIp = addr.address;
        break;
      }
    }
    if (lanIp) break;
  }

  return NextResponse.json({ ip: lanIp });
}
