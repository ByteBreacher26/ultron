import { Suspense } from "react";
import { connection } from "next/server";
import { CallsView } from "@/components/views/CallsView";
import { getCalls } from "@/lib/integrations/calls";

async function CallsContent() {
  await connection();
  const calls = getCalls();
  const [log, live] = await Promise.all([calls.getCallLog(), calls.getLiveCall()]);
  return <CallsView log={log} live={live} mode={calls.mode} />;
}

export default function CallsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading ULTRON...</div>}>
      <CallsContent />
    </Suspense>
  );
}
