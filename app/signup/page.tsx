"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  updateProfile,
  signInWithPopup,
  GoogleAuthProvider,
} from "firebase/auth";
import { auth } from "@/lib/firebase/config";
import { recordLoginLog } from "@/lib/auth/login-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.6h5.1c-.2 1.2-.9 2.3-1.9 3l3.1 2.4c1.8-1.7 2.9-4.1 2.9-7 0-.7-.1-1.3-.2-1.9H12z"
      />
      <path
        fill="#34A853"
        d="M5.3 14.3l-.8.6-2.5 1.9C3.5 20 7.4 22.5 12 22.5c2.7 0 5-.9 6.7-2.4l-3.1-2.4c-.9.6-2 .9-3.6.9-2.8 0-5.1-1.9-5.9-4.4z"
      />
      <path
        fill="#4A90E2"
        d="M3.9 7.2C3.3 8.4 3 9.7 3 11s.3 2.6.9 3.8l3.3-2.5c-.2-.6-.3-1.2-.3-1.9s.1-1.3.3-1.9L3.9 7.2z"
      />
      <path
        fill="#FBBC05"
        d="M12 5.5c1.5 0 2.8.5 3.8 1.5l2.8-2.8C16.9 2.4 14.7 1.5 12 1.5 7.4 1.5 3.5 4 1.9 8.1l3.3 2.5C6.9 7.4 9.2 5.5 12 5.5z"
      />
    </svg>
  );
}

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const getRedirectTarget = () => {
    if (typeof window === "undefined") return "/";
    const next = new URLSearchParams(window.location.search).get("next");
    return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!acceptedTerms) {
      setError("Please accept the Privacy Policy and Terms of Sale to create an account.");
      return;
    }
    setLoading(true);

    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
      if (fullName.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim() });
      }
      await recordLoginLog({
        user: cred.user,
        event: "signup",
        method: "email",
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      });
      router.push(getRedirectTarget());
      router.refresh();
    } catch (err: any) {
      setError(err?.message || "Failed to create account");
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    if (!acceptedTerms) {
      setError("Please accept the Privacy Policy and Terms of Sale before signing up.");
      return;
    }
    setGoogleLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      await recordLoginLog({
        user: cred.user,
        event: "signup",
        method: "google",
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      });
      router.push(getRedirectTarget());
      router.refresh();
    } catch (err: any) {
      setError(err?.message || "Google sign-up failed");
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-[70vh] bg-white flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-md">
        <div className="mb-10 text-center">
          <h1 className="text-3xl sm:text-4xl font-medium text-[#111111] tracking-tight">
            Create Account
          </h1>
          <p className="mt-2 text-sm text-[#707072]">
            Join RNRFoods for a smoother spice ordering experience
          </p>
        </div>

        <div className="border border-[#e5e5e5] p-6 sm:p-8 space-y-5">
          <Button
            type="button"
            variant="secondary"
            className="w-full gap-2"
            onClick={handleGoogle}
            disabled={googleLoading || loading}
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <GoogleIcon className="w-5 h-5" />
            )}
            Sign up with Google
          </Button>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-[#e5e5e5]" />
            <span className="text-xs uppercase tracking-wider text-[#9e9ea0]">or</span>
            <div className="h-px flex-1 bg-[#e5e5e5]" />
          </div>

          <form onSubmit={handleSignup} className="space-y-4">
            <div>
              <label htmlFor="fullName" className="block text-sm font-medium text-[#111111] mb-1.5">
                Full name
              </label>
              <Input
                id="fullName"
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
              />
            </div>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-[#111111] mb-1.5">
                Email
              </label>
              <Input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-[#111111] mb-1.5">
                Password
              </label>
              <Input
                id="password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#4b5563] cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                required
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#111111] flex-shrink-0"
              />
              <span>
                I agree to the{" "}
                <Link href="/terms-of-service" target="_blank" className="underline text-[#111111] font-medium">
                  Terms of Sale
                </Link>
                ,{" "}
                <Link href="/privacy-policy" target="_blank" className="underline text-[#111111] font-medium">
                  Privacy Policy
                </Link>
                , and{" "}
                <Link href="/return-policy" target="_blank" className="underline text-[#111111] font-medium">
                  Return &amp; Refund Policy
                </Link>
                .
              </span>
            </label>

            {error && (
              <p className="text-sm text-[#d30005]" role="alert">
                {error}
              </p>
            )}
            {message && (
              <p className="text-sm text-[#007d48]" role="status">
                {message}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={loading || googleLoading}>
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create Account"}
            </Button>
          </form>
        </div>

        <p className="mt-6 text-center text-sm text-[#707072]">
          Already have an account?{" "}
          <Link href="/login" className="text-[#111111] font-medium underline underline-offset-2">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
