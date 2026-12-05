import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import {
  createTask,
  deleteTaskRecord,
  listTasks,
  toggleTaskRecord,
  updateTaskRecord,
} from "@/lib/integrations/memory";

const CreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(2000).optional(),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  project: z.string().max(80).optional(),
  dueAt: z.string().optional(),
  remindAt: z.string().optional(),
  repeatRule: z.string().max(60).optional(),
  source: z.string().max(120).default("manual"),
});

const PatchSchema = z.object({
  id: z.string().min(1),
  done: z.boolean().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  notes: z.string().max(2000).optional(),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  project: z.string().max(80).optional(),
  dueAt: z.string().optional(),
  remindAt: z.string().optional(),
  repeatRule: z.string().max(60).optional(),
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
  const res = await createTask(parsed.data);
  return NextResponse.json(res);
}

export async function PATCH(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const parsed = PatchSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid task update" }, { status: 400 });
  }
  const { id, done, ...fields } = parsed.data;
  if (done !== undefined && Object.keys(fields).length === 0) {
    const res = await toggleTaskRecord(id, done);
    return NextResponse.json(res);
  }
  const res = await updateTaskRecord(id, { ...fields, ...(done !== undefined ? { done } : {}) });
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
