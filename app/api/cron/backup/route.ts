import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { buildBackupPayload, updateSecurityMetric } from "@/lib/backup";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json({ ok: true, skipped: true, reason: "supabase_not_configured" });
  }

  const payload = await buildBackupPayload();
  const now = new Date();
  const fileName = `ultron-backup-${now.toISOString().replace(/[:.]/g, "-")}.json`;

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  });

  const { error: uploadError } = await supabase.storage
    .from("backups")
    .upload(fileName, JSON.stringify(payload, null, 2), {
      contentType: "application/json",
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  await updateSecurityMetric("security_last_backup_at", now.toISOString());

  // Prune older backups, keeping the most recent 8
  const { data: files } = await supabase.storage.from("backups").list("", {
    limit: 100,
    sortBy: { column: "created_at", order: "desc" },
  });

  let pruned = 0;
  if (files && files.length > 8) {
    const toDelete = files.slice(8).map((f) => f.name);
    const { error: delError } = await supabase.storage.from("backups").remove(toDelete);
    if (!delError) pruned = toDelete.length;
  }

  return NextResponse.json({ ok: true, fileName, pruned });
}
