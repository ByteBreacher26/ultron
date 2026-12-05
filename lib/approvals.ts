import "server-only";
import { findTool, redactSecrets } from "@/lib/tools/registry";

export interface ApprovalDecisionInput {
  tool: string;
  decision: "approved" | "cancelled";
  payload: Record<string, unknown>;
  paused?: boolean;
}

export type ApprovalDecisionResult =
  | {
      ok: true;
      status: "cancelled" | "approved";
      result?: Record<string, unknown>;
      logEntry: {
        tool: string;
        input: Record<string, unknown>;
        result: string;
        ok: boolean;
      };
    }
  | {
      ok: false;
      statusCode: number;
      error: string;
    };

export async function executeApprovalDecision(
  body: ApprovalDecisionInput,
): Promise<ApprovalDecisionResult> {
  if (body.decision === "cancelled") {
    return {
      ok: true,
      status: "cancelled",
      logEntry: {
        tool: body.tool,
        input: redactSecrets(body.payload),
        result: "Cancelled by user",
        ok: false,
      },
    };
  }

  if (body.paused) {
    return { ok: false, statusCode: 409, error: "Ultron is paused — tools are off." };
  }

  const def = findTool(body.tool);
  if (!def) {
    return {
      ok: true,
      status: "approved",
      logEntry: {
        tool: body.tool,
        input: redactSecrets(body.payload),
        result: "Approved (demo — no server handler)",
        ok: true,
      },
    };
  }

  const parsedArgs = def.schema.safeParse(body.payload);
  if (!parsedArgs.success) {
    return {
      ok: false,
      statusCode: 400,
      error: parsedArgs.error.issues[0]?.message ?? "Invalid tool payload",
    };
  }

  const result = await def.handler(parsedArgs.data as never, {});
  return {
    ok: true,
    status: "approved",
    result,
    logEntry: {
      tool: body.tool,
      input: redactSecrets(body.payload),
      result: "Approved & executed",
      ok: true,
    },
  };
}
