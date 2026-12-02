import { NextResponse } from "next/server";
import { SERVICES, serviceMode, hasEnv, type ServiceId } from "@/lib/integrations/status";

// Phase 1: reports whether keys are present. Phase 8 adds a real ping per service.
// Never returns key values — only names of missing env vars.
export async function GET(_req: Request, { params }: { params: Promise<{ service: string }> }) {
  const { service } = await params;
  if (!(service in SERVICES)) {
    return NextResponse.json({ error: "Unknown service" }, { status: 404 });
  }
  const id = service as ServiceId;
  const s = SERVICES[id];
  const missing = s.env.filter((k) => !hasEnv(k));
  const mode = serviceMode(id);
  const message =
    mode === "live"
      ? "Connected."
      : missing.length
        ? `Demo mode — add ${missing.join(", ")} to .env.local.`
        : `Keys found. The live adapter switches on in Phase ${s.phase}.`;
  return NextResponse.json({ service: id, mode, keysPresent: missing.length === 0, missing, message });
}
