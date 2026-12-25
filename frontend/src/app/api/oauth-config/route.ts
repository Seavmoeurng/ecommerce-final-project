import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const googleClientId = (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
    ""
  ).trim();

  const facebookAppId = (
    process.env.FACEBOOK_APP_ID ||
    process.env.NEXT_PUBLIC_FACEBOOK_APP_ID ||
    ""
  ).trim();

  const frontendUrl = (
    process.env.FRONTEND_URL ||
    process.env.NEXT_PUBLIC_FRONTEND_URL ||
    "http://localhost:3000"
  )
    .trim()
    .replace(/\/+$/, "");

  return NextResponse.json(
    {
      googleClientId,
      facebookAppId,
      frontendUrl,
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
