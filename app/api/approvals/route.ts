import { NextResponse } from "next/server";
import { z } from "zod";
import { executeApprovalDecision } from "@/lib/approvals";
import { requireSessionOrDemo } from "@/lib/auth-guard";

const ApprovalActionSchema = z.object({
  id: z.string().min(1),
  tool: z.string().min(1),
  decision: z.enum(["approved", "cancelled"]),
  payload: z.record(z.string(), z.unknown()).default({}),
  paused: z.boolean().default(false),
});

export async function POST(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  let body: z.infer<typeof ApprovalActionSchema>;
  try {
    body = ApprovalActionSchema.parse(await req.json());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Invalid request" }, { status: 400 });
  }

  const outcome = await executeApprovalDecision({
    tool: body.tool,
    decision: body.decision,
    payload: body.payload,
    paused: body.paused,
  });

  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.statusCode });
  }

  return NextResponse.json(outcome);
}
