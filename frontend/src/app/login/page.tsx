"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SocialAuthButtons } from "@/components/SocialAuthButtons";
import { ToastBanner, type ToastNotice } from "@/components/ui/toast";

const DEMO_ACCOUNTS = [
  {
    label: "Student Demo",
    email: "student1@udemy-clone.local",
    pass: "Learn123!",
    dest: "/my-learning",
  },
  {
    label: "Instructor Demo",
    email: "instructor1@udemy-clone.local",
    pass: "Teach123!",
    dest: "/instructor",
  },
  {
    label: "Admin Demo",
    email: "admin@udemy-clone.local",
    pass: "Admin123!",
    dest: "/admin",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const showToast = useCallback((title: string, description: string) => {
    setToast({ id: Date.now(), title, description });
  }, []);

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const user = await login(email, password);
      if (user.role === "ADMIN") router.push("/admin");
      else if (user.role === "INSTRUCTOR") router.push("/instructor");
      else router.push("/my-learning");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (
    demoEmail: string,
    demoPass: string,
    dest: string
  ) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setSubmitting(true);
    setError(null);
    try {
      await login(demoEmail, demoPass);
      router.push(dest);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="udemy-container flex min-h-[78vh] items-center justify-center py-12">
      <div className="w-full max-w-[440px] border border-[#D1D7DC] bg-white p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1C1D1F]">
            Log in to continue your learning journey
          </h1>
          <p className="mt-1.5 text-sm text-[#6A6F73]">
            Access your courses, instructor studio, or admin console.
          </p>
        </div>

        {error ? (
          <div className="mb-5 border border-red-300 bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700">
            {error}
          </div>
        ) : null}

        <SocialAuthButtons disabled={submitting} onMissingConfig={showToast} />

        <form onSubmit={handleSubmit} className="mt-3 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#1C1D1F]"
            >
              Email
            </label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-12 border-[#D1D7DC] text-[#1C1D1F] focus:border-[#1C1D1F]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#1C1D1F]"
            >
              Password
            </label>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-12 border-[#D1D7DC] text-[#1C1D1F] focus:border-[#1C1D1F]"
            />
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="h-12 w-full bg-[#A435F0] text-sm font-bold text-white hover:bg-[#8710D8]"
          >
            {submitting ? "Signing in..." : "Log in"}
          </Button>
        </form>

        <div className="mt-6 border-t border-[#D1D7DC] pt-5">
          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#6A6F73]">
            One-Click Sandbox Accounts
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {DEMO_ACCOUNTS.map((acc) => (
              <Button
                key={acc.email}
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                className="border-[#D1D7DC] text-[#1C1D1F] hover:border-[#1C1D1F] hover:bg-[#F7F9FA]"
                onClick={() => void quickLogin(acc.email, acc.pass, acc.dest)}
              >
                {acc.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="mt-6 border-t border-[#D1D7DC] pt-5 text-center text-sm text-[#1C1D1F]">
          Don&apos;t have an account?{" "}
          <Link
            href="/register"
            className="font-bold text-[#A435F0] underline underline-offset-2 hover:text-[#8710D8]"
          >
            Sign up
          </Link>
        </div>
      </div>

      <ToastBanner toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
