import { NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { buildBackupZipBuffer, updateSecurityMetric } from "@/lib/backup";

export async function GET() {
  const guard = await requireSessionOrDemo();
  if (!guard.ok) return guard.response;

  const { buffer } = await buildBackupZipBuffer();
  await updateSecurityMetric("security_last_backup_at", new Date().toISOString());

  const dateStr = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="ultron-backup-${dateStr}.zip"`,
    },
  });
}
