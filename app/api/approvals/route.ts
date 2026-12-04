import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { findTool, redactSecrets } from "@/lib/tools/registry";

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

  if (body.decision === "cancelled") {
    return NextResponse.json({
      ok: true,
      status: "cancelled",
      logEntry: {
        tool: body.tool,
        input: redactSecrets(body.payload),
        result: "Cancelled by user",
        ok: false,
      },
    });
  }

  if (body.paused) {
    return NextResponse.json({ error: "Ultron is paused — tools are off." }, { status: 409 });
  }

  const def = findTool(body.tool);
  if (!def) {
    return NextResponse.json({
      ok: true,
      status: "approved",
      logEntry: {
        tool: body.tool,
        input: redactSecrets(body.payload),
        result: "Approved (demo — no server handler)",
        ok: true,
      },
    });
  }

  const parsedArgs = def.schema.safeParse(body.payload);
  if (!parsedArgs.success) {
    return NextResponse.json(
      { error: parsedArgs.error.issues[0]?.message ?? "Invalid tool payload" },
      { status: 400 },
    );
  }

  const result = await def.handler(parsedArgs.data as never, {});
  return NextResponse.json({
    ok: true,
    status: "approved",
    result,
    logEntry: {
      tool: body.tool,
      input: redactSecrets(body.payload),
      result: "Approved & executed",
      ok: true,
    },
  });
}
