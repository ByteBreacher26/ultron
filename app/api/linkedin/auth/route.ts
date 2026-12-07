import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getLinkedInRedirectUri, isLinkedInConfigured } from "@/lib/integrations/linkedin";

export async function GET() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  if (!isLinkedInConfigured()) {
    return NextResponse.json(
      { error: "LinkedIn OAuth is not configured (missing LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET)." },
      { status: 400 },
    );
  }

  const state = crypto.randomBytes(24).toString("hex");
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.LINKEDIN_CLIENT_ID!.trim(),
    redirect_uri: getLinkedInRedirectUri(),
    state,
    scope: "openid profile w_member_social",
  });

  const authUrl = `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
  const res = NextResponse.redirect(authUrl);
  res.cookies.set("linkedin_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
