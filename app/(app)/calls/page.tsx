import { connection } from "next/server";
import { CallsView } from "@/components/views/CallsView";
import { getCalls } from "@/lib/integrations/calls";

export default async function CallsPage() {
  await connection();
  const calls = getCalls();
  const [log, live] = await Promise.all([calls.getCallLog(), calls.getLiveCall()]);
  return <CallsView log={log} live={live} mode={calls.mode} />;
}
