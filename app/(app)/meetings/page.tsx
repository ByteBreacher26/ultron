import { Suspense } from "react";
import { connection } from "next/server";
import { MeetingsView } from "@/components/views/MeetingsView";
import { getCalendar } from "@/lib/integrations/calendar";

async function MeetingsContent() {
  await connection();
  const cal = getCalendar();
  const now = new Date();
  const startOfDay = new Date(now.getTime() - 12 * 3600000);
  const events = await cal.listEvents({ from: startOfDay, to: new Date(now.getTime() + 14 * 86400000) });
  return <MeetingsView events={events} mode={cal.mode} />;
}

export default function MeetingsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading ULTRON...</div>}>
      <MeetingsContent />
    </Suspense>
  );
}
