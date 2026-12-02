"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { auth } from "@/lib/firebase/config";
import { recordLoginLog } from "@/lib/auth/login-log";
import { LogOut, User as UserIcon } from "lucide-react";

export default function AuthNavControls() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setReady(true);
    });

    return () => unsubscribe();
  }, []);

  const handleSignOut = async () => {
    if (user) {
      const isGoogle = user.providerData?.some(
        (p) => p.providerId === "google.com"
      );
      await recordLoginLog({
        user,
        event: "logout",
        method: isGoogle ? "google" : "email",
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      });
    }
    await signOut(auth);
    router.refresh();
  };

  if (!ready) {
    return <div className="hidden sm:block w-24 h-10" aria-hidden />;
  }

  if (user) {
    const name =
      user.displayName || user.email?.split("@")[0] || "Account";

    return (
      <div className="hidden sm:flex items-center gap-2">
        <Link
          href="/account"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111111] hover:underline max-w-[140px] truncate px-2 py-1 rounded-full hover:bg-[#f5f5f5] transition-colors"
          title="My Orders & Saved Addresses"
        >
          <UserIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{name}</span>
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-full bg-[#f5f5f5] text-[#111111] text-xs font-medium hover:bg-[#e5e5e5] active:scale-95 transition-all"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="hidden sm:flex items-center gap-2">
      <Link
        href="/login"
        className="inline-flex items-center justify-center h-10 px-4 rounded-full text-xs font-medium text-[#111111] hover:bg-[#f5f5f5] transition-colors"
      >
        Sign In
      </Link>
      <Link
        href="/signup"
        className="inline-flex items-center justify-center h-10 px-5 rounded-full bg-[#111111] text-white text-xs font-medium hover:bg-black active:scale-95 transition-all"
      >
        Sign Up
      </Link>
    </div>
  );
}
