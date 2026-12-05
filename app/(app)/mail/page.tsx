import { Suspense } from "react";
import { connection } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { MailView } from "@/components/views/MailView";
import { getGmail, isGmailScopeError } from "@/lib/integrations/gmail";
import type { MailThreadSummary } from "@/lib/integrations/mocks/gmail";

async function MailContent() {
  await connection();
  const guard = await requireSessionOrDemo();
  const accessToken = guard.ok ? guard.session?.accessToken : undefined;
  const refreshToken = guard.ok ? guard.session?.refreshToken : undefined;
  const gmail = getGmail(accessToken, refreshToken);

  let items: MailThreadSummary[] = [];
  let needsConnect = false;
  try {
    items = await gmail.listUnread({ max: 20 });
  } catch (err) {
    if (isGmailScopeError(err)) {
      needsConnect = true;
    }
  }

  return <MailView initialItems={items} initialMode={gmail.mode} needsConnect={needsConnect} />;
}

export default function MailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading ULTRON...</div>}>
      <MailContent />
    </Suspense>
  );
}
