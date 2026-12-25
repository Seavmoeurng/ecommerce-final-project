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

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"STUDENT" | "INSTRUCTOR">("STUDENT");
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
      const user = await register({
        full_name: fullName,
        email,
        password,
        role,
      });
      router.push(user.role === "INSTRUCTOR" ? "/instructor" : "/my-learning");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="udemy-container flex min-h-[78vh] items-center justify-center py-12">
      <div className="w-full max-w-[440px] rounded-2xl border border-line bg-card p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">
            Sign up with email or social
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Create a student or instructor account and start learning today.
          </p>
        </div>

        {error ? (
          <div className="mb-5 rounded-xl border border-danger/40 bg-danger-soft px-3.5 py-3 text-sm font-medium text-danger">
            {error}
          </div>
        ) : null}

        <SocialAuthButtons disabled={submitting} onMissingConfig={showToast} />

        <form onSubmit={handleSubmit} className="mt-3 space-y-4">
          <div>
            <label
              htmlFor="register-fullname"
              className="mb-1.5 block text-sm font-semibold text-ink"
            >
              Full Name
            </label>
            <Input
              id="register-fullname"
              required
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Jane Doe"
              className="h-12"
            />
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="mb-1.5 block text-sm font-semibold text-ink"
            >
              Email
            </label>
            <Input
              id="register-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane@example.com"
              className="h-12"
            />
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="mb-1.5 block text-sm font-semibold text-ink"
            >
              Password (min 8 characters)
            </label>
            <Input
              id="register-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              className="h-12"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-ink">
              Account Type
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole("STUDENT")}
                className={`h-11 border px-3 text-sm font-bold transition-colors rounded-xl ${
                  role === "STUDENT"
                    ? "border-brand-ink bg-brand-soft text-brand-ink"
                    : "border-line bg-card text-ink hover:border-field"
                }`}
              >
                Student
              </button>
              <button
                type="button"
                onClick={() => setRole("INSTRUCTOR")}
                className={`h-11 border px-3 text-sm font-bold transition-colors rounded-xl ${
                  role === "INSTRUCTOR"
                    ? "border-brand-ink bg-brand-soft text-brand-ink"
                    : "border-line bg-card text-ink hover:border-field"
                }`}
              >
                Instructor
              </button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="h-12 w-full bg-brand text-sm font-bold text-white hover:bg-brand-hover rounded-xl"
          >
            {submitting ? "Creating account..." : "Sign up"}
          </Button>
        </form>

        <div className="mt-6 border-t border-line pt-5 text-center text-sm text-ink">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-bold text-brand-ink underline underline-offset-2 hover:text-brand-ink"
          >
            Log in
          </Link>
        </div>
      </div>

      <ToastBanner toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
