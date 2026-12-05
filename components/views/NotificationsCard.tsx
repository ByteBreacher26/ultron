"use client";

import { useState } from "react";
import { Bell, Send } from "lucide-react";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) output[i] = raw.charCodeAt(i);
  return output;
}

export function NotificationsCard() {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function enableNotifications() {
    setBusy(true);
    setStatus(null);
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        setStatus("Web Push is not supported in this browser.");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setStatus("Notification permission denied.");
        return;
      }

      const keyRes = await fetch("/api/push/subscribe");
      const { publicKey } = (await keyRes.json()) as { publicKey?: string | null };
      if (!publicKey) {
        setStatus("VAPID_PUBLIC_KEY is not configured on the server.");
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!saveRes.ok) {
        setStatus("Failed to save push subscription.");
        return;
      }
      setStatus("Phone notifications enabled!");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to enable notifications.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; error?: string; sent?: number };
      if (!res.ok || !data.ok) {
        setStatus(data.error ?? "Failed to send test notification.");
      } else {
        setStatus(`Test notification sent (${data.sent ?? 1} device).`);
      }
    } catch {
      setStatus("Failed to send test notification.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card p-5 space-y-3">
      <div className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">Notifications</h2>
      </div>
      <p className="text-xs text-muted-foreground">
        Receive task reminders on your phone even when the app is closed (requires installed PWA on iOS/Android).
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={enableNotifications}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          <Bell className="h-3.5 w-3.5" />
          Enable phone notifications
        </button>
        <button
          type="button"
          onClick={sendTest}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Send test notification
        </button>
      </div>
      {status && <p className="text-xs text-muted-foreground">{status}</p>}
    </section>
  );
}
