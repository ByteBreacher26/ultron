import { NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { parseBackupFile, restoreBackupPayload, type BackupPayload } from "@/lib/backup";

export async function POST(req: Request) {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  try {
    const contentType = req.headers.get("content-type") ?? "";
    let payload: BackupPayload;
    let dryRun = true;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      const dryRunVal = formData.get("dryRun");
      dryRun = dryRunVal !== "false";

      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Missing backup file" }, { status: 400 });
      }
      const bytes = await file.arrayBuffer();
      payload = await parseBackupFile(file.name, bytes);
    } else {
      const body = (await req.json()) as { payload?: BackupPayload; dryRun?: boolean };
      if (!body.payload) {
        return NextResponse.json({ error: "Missing backup payload" }, { status: 400 });
      }
      payload = body.payload;
      dryRun = body.dryRun !== false;
    }

    const result = await restoreBackupPayload(payload, dryRun);
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid backup file" },
      { status: 400 },
    );
  }
}
