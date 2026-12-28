"use client";

import React, { useEffect, useState } from "react";
import {
  buildFacebookAuthUrl,
  buildGoogleAuthUrl,
  createOAuthState,
  fetchOAuthConfig,
  type OAuthConfig,
  type OAuthProvider,
} from "@/lib/oauth";
import { useI18n } from "@/contexts/LanguageContext";

interface SocialAuthButtonsProps {
  disabled?: boolean;
  onMissingConfig: (title: string, description: string) => void;
}

function GoogleIcon() {
  return (
    <svg
      className="h-5 w-5 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg
      className="h-5 w-5 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path
        fill="#FFFFFF"
        d="M16.671 15.469l.533-3.473h-3.332V9.742c0-.95.466-1.876 1.958-1.876h1.515V4.91s-1.375-.235-2.69-.235c-2.745 0-4.539 1.664-4.539 4.676v2.645H7.065v3.473h3.051v8.395a12.16 12.16 0 0 0 3.756 0v-8.395h2.799z"
      />
    </svg>
  );
}

export function SocialAuthButtons({
  disabled = false,
  onMissingConfig,
}: SocialAuthButtonsProps) {
  const { t } = useI18n();
  const [config, setConfig] = useState<OAuthConfig | null>(null);
  const [redirectingProvider, setRedirectingProvider] =
    useState<OAuthProvider | null>(null);

  useEffect(() => {
    let active = true;
    void fetchOAuthConfig().then((loaded) => {
      if (active) setConfig(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleOAuthClick = async (provider: OAuthProvider) => {
    if (disabled || redirectingProvider) return;

    const resolvedConfig = config ?? (await fetchOAuthConfig());
    if (!config) setConfig(resolvedConfig);

    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : resolvedConfig.frontendUrl || "http://localhost:3000";
    const redirectUri = `${origin}/auth/callback/${provider}`;

    if (provider === "google") {
      if (!resolvedConfig.googleClientId) {
        onMissingConfig(
          t("Google sign-in is not configured"),
          t("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your .env file and restart services to enable Google OAuth. You can continue using email/password below for offline demos.")
        );
        return;
      }
      setRedirectingProvider("google");
      const state = createOAuthState("google");
      const authUrl = buildGoogleAuthUrl(
        resolvedConfig.googleClientId,
        redirectUri,
        state
      );
      window.location.assign(authUrl);
      return;
    }

    if (!resolvedConfig.facebookAppId) {
      onMissingConfig(
        t("Facebook sign-in is not configured"),
        t("Set FACEBOOK_APP_ID and FACEBOOK_APP_SECRET in your .env file and restart services to enable Facebook OAuth. You can continue using email/password below for offline demos.")
      );
      return;
    }

    setRedirectingProvider("facebook");
    const state = createOAuthState("facebook");
    const authUrl = buildFacebookAuthUrl(
      resolvedConfig.facebookAppId,
      redirectUri,
      state
    );
    window.location.assign(authUrl);
  };

  const isBusy = disabled || redirectingProvider !== null;

  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleOAuthClick("google")}
        className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-line bg-card px-4 text-sm font-bold text-ink transition-colors hover:border-field hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        <GoogleIcon />
        <span>
          {redirectingProvider === "google" ? t("Redirecting to Google...") : t("Continue with Google")}
        </span>
      </button>

      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleOAuthClick("facebook")}
        className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-line bg-card px-4 text-sm font-bold text-ink transition-colors hover:border-field hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        <FacebookIcon />
        <span>
          {redirectingProvider === "facebook" ? t("Redirecting to Facebook...") : t("Continue with Facebook")}
        </span>
      </button>

      <div className="relative flex items-center py-2">
        <div className="flex-grow border-t border-line" />
        <span className="mx-3 shrink-0 text-xs font-semibold lowercase tracking-wide text-muted">
          {t("or")}
        </span>
        <div className="flex-grow border-t border-line" />
      </div>
    </div>
  );
}
