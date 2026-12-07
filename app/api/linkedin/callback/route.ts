import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import {
  getLinkedInRedirectUri,
  isLinkedInConfigured,
  saveLinkedInToken,
} from "@/lib/integrations/linkedin";

export async function GET(req: NextRequest) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  if (!isLinkedInConfigured()) {
    return NextResponse.redirect(new URL("/settings?linkedin=unconfigured", req.url));
  }

  const { searchParams } = req.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const storedState = req.cookies.get("linkedin_oauth_state")?.value;

  if (!code || !state || !storedState || state !== storedState) {
    return NextResponse.redirect(new URL("/settings?linkedin=error", req.url));
  }

  try {
    const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: process.env.LINKEDIN_CLIENT_ID!.trim(),
        client_secret: process.env.LINKEDIN_CLIENT_SECRET!.trim(),
        redirect_uri: getLinkedInRedirectUri(),
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(new URL("/settings?linkedin=error", req.url));
    }

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };

    if (!tokenData.access_token) {
      return NextResponse.redirect(new URL("/settings?linkedin=error", req.url));
    }

    const userRes = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userRes.ok) {
      return NextResponse.redirect(new URL("/settings?linkedin=error", req.url));
    }

    const userData = (await userRes.json()) as { sub?: string; name?: string };
    if (!userData.sub) {
      return NextResponse.redirect(new URL("/settings?linkedin=error", req.url));
    }

    const expiresInMs = (tokenData.expires_in ?? 5184000) * 1000;
    await saveLinkedInToken({
      accessToken: tokenData.access_token,
      sub: userData.sub,
      name: userData.name || "LinkedIn Member",
      expiresAt: Date.now() + expiresInMs,
    });

    const res = NextResponse.redirect(new URL("/settings?linkedin=connected", req.url));
    res.cookies.delete("linkedin_oauth_state");
    return res;
  } catch {
    return NextResponse.redirect(new URL("/settings?linkedin=error", req.url));
  }
}
