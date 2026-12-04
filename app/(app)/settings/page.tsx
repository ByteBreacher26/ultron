import { Suspense } from "react";
import { connection } from "next/server";
import { SettingsView } from "@/components/views/SettingsView";
import { allStatuses } from "@/lib/integrations/status";

async function SettingsContent() {
  await connection();
  const voice = process.env.ELEVENLABS_VOICE_ID?.trim();
  const voicePreview = voice ? `${voice.slice(0, 4)}…${voice.slice(-3)}` : null;
  return <SettingsView statuses={allStatuses()} voicePreview={voicePreview} />;
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading ULTRON...</div>}>
      <SettingsContent />
    </Suspense>
  );
}
