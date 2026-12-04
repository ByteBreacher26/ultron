import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getYouTube } from "@/lib/integrations/youtube";

const ReplySchema = z.object({
  commentId: z.string().min(1),
  replyText: z.string().trim().min(1).max(2000),
});

const UploadSchema = z.object({
  title: z.string().trim().min(2).max(100),
  description: z.string().optional(),
  publishAt: z.string().min(2),
  fileName: z.string().optional(),
});

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const { slug } = await params;
  const action = slug[0] ?? "overview";
  const yt = getYouTube(guard.session.accessToken, guard.session.refreshToken);

  if (action === "overview" || action === "analytics" || action === "channel" || action === "videos" || action === "comments") {
    const data = await yt.getOverview();
    return NextResponse.json({ mode: yt.mode, data });
  }

  return NextResponse.json({ error: "Unknown YouTube endpoint" }, { status: 404 });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const { slug } = await params;
  const action = slug[0];
  const yt = getYouTube(guard.session.accessToken, guard.session.refreshToken);

  if (action === "comments") {
    const parsed = ReplySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid reply" }, { status: 400 });
    }
    const res = await yt.postCommentReply?.(parsed.data.commentId, parsed.data.replyText);
    return NextResponse.json({ mode: yt.mode, ...res });
  }

  if (action === "upload") {
    const parsed = UploadSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid upload" }, { status: 400 });
    }
    return NextResponse.json({
      mode: yt.mode,
      scheduled: true,
      ...parsed.data,
    });
  }

  return NextResponse.json({ error: "Unknown YouTube endpoint" }, { status: 404 });
}
