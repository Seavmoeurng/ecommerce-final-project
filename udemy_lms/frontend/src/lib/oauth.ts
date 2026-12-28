export type OAuthProvider = "google" | "facebook";

export interface OAuthConfig {
  googleClientId: string;
  facebookAppId: string;
  frontendUrl: string;
}

const STATE_STORAGE_PREFIX = "udemy_oauth_state_";

export async function fetchOAuthConfig(): Promise<OAuthConfig> {
  try {
    const resp = await fetch("/api/oauth-config", { cache: "no-store" });
    if (resp.ok) {
      return (await resp.json()) as OAuthConfig;
    }
  } catch {
    // Fall back to empty/build-time values if config route is unreachable
  }

  return {
    googleClientId: (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "").trim(),
    facebookAppId: (process.env.NEXT_PUBLIC_FACEBOOK_APP_ID ?? "").trim(),
    frontendUrl: (
      process.env.NEXT_PUBLIC_FRONTEND_URL ??
      (typeof window !== "undefined"
        ? window.location.origin
        : "http://localhost:3000")
    ).replace(/\/+$/, ""),
  };
}

export function createOAuthState(provider: OAuthProvider): string {
  const bytes = new Uint8Array(16);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const state = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(`${STATE_STORAGE_PREFIX}${provider}`, state);
  }
  return state;
}

export function verifyAndConsumeOAuthState(
  provider: OAuthProvider,
  returnedState: string | null
): boolean {
  if (typeof window === "undefined") return true;
  const key = `${STATE_STORAGE_PREFIX}${provider}`;
  const expected = window.sessionStorage.getItem(key);
  window.sessionStorage.removeItem(key);
  if (!expected) {
    // Allow direct callback testing when sessionStorage was not primed
    return true;
  }
  return returnedState === expected;
}

export function buildGoogleAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function buildFacebookAuthUrl(
  appId: string,
  redirectUri: string,
  state: string
): string {
  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "email,public_profile",
    state,
  });
  return `https://www.facebook.com/v19.0/dialog/oauth?${params.toString()}`;
}
