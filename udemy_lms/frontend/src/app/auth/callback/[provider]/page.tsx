"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import {
  verifyAndConsumeOAuthState,
  type OAuthProvider,
} from "@/lib/oauth";
import { useI18n } from "@/contexts/LanguageContext";

function isValidProvider(value: string): value is OAuthProvider {
  return value === "google" || value === "facebook";
}

function OAuthCallbackHandler() {
  const { t } = useI18n();
  const params = useParams<{ provider: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { oauthLogin } = useAuth();

  const rawProvider = String(params?.provider ?? "").toLowerCase();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const hasSubmitted = useRef(false);

  useEffect(() => {
    if (hasSubmitted.current) return;
    hasSubmitted.current = true;

    if (!isValidProvider(rawProvider)) {
      setErrorMessage(t("Unsupported OAuth provider \"{0}\".", rawProvider || t("unknown")));
      return;
    }

    const providerError = searchParams.get("error");
    const providerErrorDesc = searchParams.get("error_description");
    if (providerError) {
      setErrorMessage(
        providerErrorDesc || t("Sign-in was cancelled or denied by {0}.", rawProvider === "google" ? t("Google") : t("Facebook"))
      );
      return;
    }

    const code = searchParams.get("code");
    if (!code) {
      setErrorMessage(t("Missing OAuth authorization code in callback URL."));
      return;
    }

    const state = searchParams.get("state");
    if (!verifyAndConsumeOAuthState(rawProvider, state)) {
      setErrorMessage(
        t("OAuth security state verification failed. Please start sign-in again.")
      );
      return;
    }

    const redirectUri = `${window.location.origin}/auth/callback/${rawProvider}`;

    void (async () => {
      try {
        const user = await oauthLogin(rawProvider, {
          code,
          redirect_uri: redirectUri,
        });
        if (user.role === "INSTRUCTOR") {
          router.replace("/instructor");
        } else if (user.role === "ADMIN") {
          router.replace("/admin");
        } else {
          router.replace("/my-learning");
        }
      } catch (err) {
        setErrorMessage(
          err instanceof ApiError ? t(err.detail) : t("We could not complete your social sign-in. Please try again.")
        );
      }
    })();
  }, [rawProvider, searchParams, oauthLogin, router]);

  const providerLabel =
    rawProvider === "google"
      ? "Google"
      : rawProvider === "facebook"
        ? "Facebook"
        : t("Social");

  return (
    <div className="udemy-container flex min-h-[75vh] items-center justify-center py-12">
      <div className="w-full max-w-[440px] rounded-2xl border border-line bg-card p-8 text-center shadow-sm">
        {errorMessage ? (
          <div className="space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-extrabold text-ink">
              {t("{0} sign-in failed", providerLabel)}
            </h1>
            <p className="text-sm leading-relaxed text-muted">
              {errorMessage}
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-flex h-11 w-full items-center justify-center bg-brand px-4 text-sm font-bold text-white transition-colors hover:bg-brand-hover rounded-xl"
              >
                {t("Back to Log in")}
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <h1 className="text-xl font-extrabold text-ink">
              {t("Completing {0} sign-in...", providerLabel)}
            </h1>
            <p className="text-sm text-muted">
              {t("Verifying your account and issuing your session credentials.")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function OAuthCallbackPage() {
  const { t } = useI18n();
  return (
    <Suspense
      fallback={
        <div className="udemy-container flex min-h-[75vh] items-center justify-center py-12">
          <div className="w-full max-w-[440px] rounded-2xl border border-line bg-card p-8 text-center shadow-sm">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand-ink" />
            <p className="mt-4 text-sm font-semibold text-ink">
              {t("Completing sign-in...")}
            </p>
          </div>
        </div>
      }
    >
      <OAuthCallbackHandler />
    </Suspense>
  );
}
