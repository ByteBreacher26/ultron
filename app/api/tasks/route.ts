import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { createTask, deleteTaskRecord, listTasks, toggleTaskRecord } from "@/lib/integrations/memory";

const CreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueAt: z.string().optional(),
  source: z.enum(["manual", "meeting", "chat"]).default("manual"),
});

const ToggleSchema = z.object({
  id: z.string().min(1),
  done: z.boolean(),
});

export async function GET() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const res = await listTasks();
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const parsed = CreateSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid task" }, { status: 400 });
  }
  const res = await createTask(parsed.data.title, parsed.data.dueAt, parsed.data.source);
  return NextResponse.json(res);
}

export async function PATCH(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const parsed = ToggleSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid task update" }, { status: 400 });
  }
  const res = await toggleTaskRecord(parsed.data.id, parsed.data.done);
  return NextResponse.json(res);
}

export async function DELETE(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const res = await deleteTaskRecord(id);
  return NextResponse.json(res);
}
