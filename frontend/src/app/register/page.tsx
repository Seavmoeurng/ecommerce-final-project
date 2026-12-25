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
      <div className="w-full max-w-[440px] border border-[#D1D7DC] bg-white p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1C1D1F]">
            Sign up with email or social
          </h1>
          <p className="mt-1.5 text-sm text-[#6A6F73]">
            Create a student or instructor account and start learning today.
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
              htmlFor="register-fullname"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#1C1D1F]"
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
              className="h-12 border-[#D1D7DC] text-[#1C1D1F] focus:border-[#1C1D1F]"
            />
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#1C1D1F]"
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
              className="h-12 border-[#D1D7DC] text-[#1C1D1F] focus:border-[#1C1D1F]"
            />
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#1C1D1F]"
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
              className="h-12 border-[#D1D7DC] text-[#1C1D1F] focus:border-[#1C1D1F]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#1C1D1F]">
              Account Type
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole("STUDENT")}
                className={`h-11 border px-3 text-sm font-bold transition-colors ${
                  role === "STUDENT"
                    ? "border-[#A435F0] bg-[#F3E8FF] text-[#8710D8]"
                    : "border-[#D1D7DC] bg-white text-[#1C1D1F] hover:border-[#1C1D1F]"
                }`}
              >
                Student
              </button>
              <button
                type="button"
                onClick={() => setRole("INSTRUCTOR")}
                className={`h-11 border px-3 text-sm font-bold transition-colors ${
                  role === "INSTRUCTOR"
                    ? "border-[#A435F0] bg-[#F3E8FF] text-[#8710D8]"
                    : "border-[#D1D7DC] bg-white text-[#1C1D1F] hover:border-[#1C1D1F]"
                }`}
              >
                Instructor
              </button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="h-12 w-full bg-[#A435F0] text-sm font-bold text-white hover:bg-[#8710D8]"
          >
            {submitting ? "Creating account..." : "Sign up"}
          </Button>
        </form>

        <div className="mt-6 border-t border-[#D1D7DC] pt-5 text-center text-sm text-[#1C1D1F]">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-bold text-[#A435F0] underline underline-offset-2 hover:text-[#8710D8]"
          >
            Log in
          </Link>
        </div>
      </div>

      <ToastBanner toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
