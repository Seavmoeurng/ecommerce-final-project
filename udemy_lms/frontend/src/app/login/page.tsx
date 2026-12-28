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
import { useI18n } from "@/contexts/LanguageContext";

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
  const { t } = useI18n();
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
      setError(err instanceof ApiError ? t(err.detail) : t("Sign-in failed."));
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
      setError(err instanceof ApiError ? t(err.detail) : t("Sign-in failed."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="udemy-container flex min-h-[78vh] items-center justify-center py-12">
      <div className="w-full max-w-[440px] rounded-2xl border border-line bg-card p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">
            {t("Log in to continue your learning journey")}
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            {t("Access your courses, instructor studio, or admin console.")}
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
              htmlFor="login-email"
              className="mb-1.5 block text-sm font-semibold text-ink"
            >
              {t("Email")}
            </label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("you@example.com")}
              className="h-12"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-sm font-semibold text-ink"
            >
              {t("Password")}
            </label>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("Enter your password")}
              className="h-12"
            />
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="h-12 w-full bg-brand text-sm font-bold text-white hover:bg-brand-hover rounded-xl"
          >
            {submitting ? t("Signing in...") : t("Log in")}
          </Button>
        </form>

        <div className="mt-6 border-t border-line pt-5">
          <p className="mb-3 text-sm font-semibold text-muted">
            {t("One-Click Sandbox Accounts")}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {DEMO_ACCOUNTS.map((acc) => (
              <Button
                key={acc.email}
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                className="border-line text-ink hover:border-field hover:bg-hover"
                onClick={() => void quickLogin(acc.email, acc.pass, acc.dest)}
              >
                {t(acc.label)}
              </Button>
            ))}
          </div>
        </div>

        <div className="mt-6 border-t border-line pt-5 text-center text-sm text-ink">
          {t("Don't have an account?")}{" "}
          <Link
            href="/register"
            className="font-bold text-brand-ink underline underline-offset-2 hover:text-brand-ink"
          >
            {t("Sign up")}
          </Link>
        </div>
      </div>

      <ToastBanner toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
