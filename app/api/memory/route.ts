import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { createMemory, deleteMemoryRecord, listMemories, updateMemoryRecord } from "@/lib/integrations/memory";

const CreateSchema = z.object({
  key: z.string().trim().min(1).max(40),
  value: z.string().trim().min(1).max(300),
});

const UpdateSchema = z.object({
  id: z.string().min(1),
  key: z.string().trim().min(1).max(40),
  value: z.string().trim().min(1).max(300),
});

export async function GET() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const res = await listMemories();
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const parsed = CreateSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid memory" }, { status: 400 });
  }
  const res = await createMemory(parsed.data.key, parsed.data.value);
  return NextResponse.json(res);
}

export async function PATCH(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const parsed = UpdateSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid memory" }, { status: 400 });
  }
  const res = await updateMemoryRecord(parsed.data.id, parsed.data.key, parsed.data.value);
  return NextResponse.json(res);
}

export async function DELETE(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const res = await deleteMemoryRecord(id);
  return NextResponse.json(res);
}
