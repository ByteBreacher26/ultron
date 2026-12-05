"use client";

import { useEffect, useRef, useState } from "react";

interface SecurityStatus {
  lastBackupAt: string | null;
  lastKeyRotationAt: string | null;
  failedSignInCount: number;
}

interface RestorePreview {
  dryRun: boolean;
  notes: { add: number; skip: number };
  tasks: { add: number; skip: number };
  memories: { add: number; skip: number };
  documents: { skip: number };
}

export function SecurityBackupsPanel() {
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [rotationDate, setRotationDate] = useState("");
  const [savingRotation, setSavingRotation] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch("/api/security/status")
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && d.status) {
          setStatus(d.status);
          setRotationDate(d.status.lastKeyRotationAt ? d.status.lastKeyRotationAt.slice(0, 10) : "");
        }
      })
      .catch(() => {});
  }, []);

  async function handleSaveRotation() {
    if (!rotationDate) return;
    setSavingRotation(true);
    setMessage(null);
    try {
      const res = await fetch("/api/security/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lastKeyRotationAt: rotationDate }),
      });
      const data = await res.json();
      if (data?.ok && data.status) {
        setStatus(data.status);
        setMessage("Key-rotation date saved.");
      }
    } finally {
      setSavingRotation(false);
    }
  }

  async function handleDownloadBackup() {
    setDownloading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/backup/export");
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ultron-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus((prev) =>
        prev ? { ...prev, lastBackupAt: new Date().toISOString() } : prev,
      );
      setMessage("Backup downloaded.");
    } catch {
      setMessage("Failed to download backup.");
    } finally {
      setDownloading(false);
    }
  }

  async function handleFileChange(file: File | null) {
    setSelectedFile(file);
    setPreview(null);
    setMessage(null);
    if (!file) return;

    const form = new FormData();
    form.append("file", file);
    form.append("dryRun", "true");

    try {
      const res = await fetch("/api/backup/restore", { method: "POST", body: form });
      const data = await res.json();
      if (data?.ok && data.result) {
        setPreview(data.result);
      } else {
        setMessage(data?.error ?? "Could not preview backup.");
      }
    } catch {
      setMessage("Could not preview backup.");
    }
  }

  async function handleConfirmRestore() {
    if (!selectedFile) return;
    setRestoring(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.append("file", selectedFile);
      form.append("dryRun", "false");
      const res = await fetch("/api/backup/restore", { method: "POST", body: form });
      const data = await res.json();
      if (data?.ok && data.result) {
        setPreview(null);
        setSelectedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        setMessage(
          `Restored: ${data.result.notes.add} notes, ${data.result.tasks.add} tasks, ${data.result.memories.add} memories.`,
        );
      } else {
        setMessage(data?.error ?? "Restore failed.");
      }
    } catch {
      setMessage("Restore failed.");
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-5">
      <div>
        <h3 className="text-base font-semibold text-white">Security &amp; Backups</h3>
        <p className="text-xs text-white/60 mt-0.5">
          Export/restore your Ultron data and monitor security status.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="rounded-lg border border-white/10 bg-black/20 p-3">
          <div className="text-white/50">Last Backup</div>
          <div className="text-white font-medium mt-1">
            {status?.lastBackupAt ? new Date(status.lastBackupAt).toLocaleString() : "Never"}
          </div>
        </div>

        <div className="rounded-lg border border-white/10 bg-black/20 p-3">
          <div className="text-white/50">Failed Sign-In Attempts</div>
          <div className="text-white font-medium mt-1">
            {status?.failedSignInCount ?? 0}
          </div>
        </div>

        <div className="rounded-lg border border-white/10 bg-black/20 p-3">
          <div className="text-white/50">Last Key Rotation</div>
          <div className="flex items-center gap-2 mt-1">
            <input
              type="date"
              value={rotationDate}
              onChange={(e) => setRotationDate(e.target.value)}
              className="bg-black/40 border border-white/15 rounded px-2 py-1 text-white text-xs w-full"
            />
            <button
              type="button"
              onClick={handleSaveRotation}
              disabled={savingRotation || !rotationDate}
              className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white disabled:opacity-50"
            >
              {savingRotation ? "..." : "Save"}
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleDownloadBackup}
          disabled={downloading}
          className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-50"
        >
          {downloading ? "Exporting..." : "Download backup"}
        </button>

        <label className="px-3.5 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-white text-xs font-medium cursor-pointer">
          Restore from backup
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.json"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>

      {preview && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100 space-y-2">
          <div className="font-medium">Restore Preview (Dry Run)</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>Notes: +{preview.notes.add} / skip {preview.notes.skip}</div>
            <div>Tasks: +{preview.tasks.add} / skip {preview.tasks.skip}</div>
            <div>Memories: +{preview.memories.add} / skip {preview.memories.skip}</div>
            <div>Docs: skip {preview.documents.skip}</div>
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleConfirmRestore}
              disabled={restoring}
              className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-medium disabled:opacity-50"
            >
              {restoring ? "Restoring..." : "Confirm Restore"}
            </button>
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setSelectedFile(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {message && <p className="text-xs text-emerald-300">{message}</p>}
    </div>
  );
}
