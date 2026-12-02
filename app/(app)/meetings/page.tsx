import { connection } from "next/server";
import { MeetingsView } from "@/components/views/MeetingsView";
import { getCalendar } from "@/lib/integrations/calendar";

export default async function MeetingsPage() {
  await connection();
  const cal = getCalendar();
  const now = new Date();
  const startOfDay = new Date(now.getTime() - 12 * 3600000);
  const events = await cal.listEvents({ from: startOfDay, to: new Date(now.getTime() + 14 * 86400000) });
  return <MeetingsView events={events} mode={cal.mode} />;
}
