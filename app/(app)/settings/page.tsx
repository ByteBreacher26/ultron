import { connection } from "next/server";
import { SettingsView } from "@/components/views/SettingsView";
import { allStatuses } from "@/lib/integrations/status";

export default async function SettingsPage() {
  await connection();
  const voice = process.env.ELEVENLABS_VOICE_ID?.trim();
  // Voice IDs aren't secret, but we still only show a short preview.
  const voicePreview = voice ? `${voice.slice(0, 4)}…${voice.slice(-3)}` : null;
  return <SettingsView statuses={allStatuses()} voicePreview={voicePreview} />;
}
