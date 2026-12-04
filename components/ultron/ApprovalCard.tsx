"use client";

import { motion } from "framer-motion";
import { Check, Pencil, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { pop } from "@/lib/motion";
import { actions } from "@/lib/store";
import { fmtTime } from "@/lib/time";
import type { ApprovalRequest } from "@/lib/types";
import { StepChip } from "./StepChip";
import { toast } from "./Toast";

const TOOL_LABEL: Record<string, string> = {
  schedule_upload: "Upload",
  post_comment_reply: "Comment",
  create_event: "Calendar",
  send_notetaker: "Meeting bot",
  call_back: "Call",
  send_email: "Email",
};

/** Confirmation card for any risky/write action. Nothing runs until Approve. */
export function ApprovalCard({ approval, onDecided }: { approval: ApprovalRequest; onDecided?: (status: "approved" | "cancelled") => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, unknown>>(approval.payload);

  const editable = Object.entries(draft).filter(([, v]) => typeof v === "string");

  const decide = async (status: "approved" | "cancelled") => {
    actions.decideApproval(approval.id, status);
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: approval.id,
          tool: approval.tool,
          decision: status,
          payload: approval.payload,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; logEntry?: { tool: string; input: Record<string, unknown>; result: string; ok: boolean } };
      if (!res.ok) {
        toast(data.error ?? "Approval failed", "error");
        return;
      }
      if (data.logEntry) {
        actions.log(data.logEntry.tool, data.logEntry.input, data.logEntry.result, data.logEntry.ok);
      }
      toast(status === "approved" ? `${approval.title} approved` : `${approval.title} cancelled`, status === "approved" ? "success" : "info");
    } catch {
      toast("Network error while processing approval", "error");
    }
    onDecided?.(status);
  };

  return (
    <motion.div variants={pop} initial="hidden" animate="show" className="glass rounded-[20px]! border-ember/40! p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-4 text-ember" />
          <span className="font-heading text-sm font-bold text-white">{approval.title}</span>
        </div>
        <StepChip tone="orange">{TOOL_LABEL[approval.tool] ?? "Action"}</StepChip>
      </div>

      {!editing ? (
        <p className="text-sm leading-relaxed text-[#C9D4EE]">{approval.summary}</p>
      ) : (
        <div className="space-y-2">
          {editable.map(([k, v]) => (
            <label key={k} className="block">
              <span className="hud-label text-mist">{k}</span>
              {String(v).length > 60 ? (
                <Textarea value={String(v)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className="mt-1 text-white" />
              ) : (
                <Input value={String(v)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className="mt-1 text-white" />
              )}
            </label>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {approval.status === "pending" ? (
          editing ? (
            <>
              <Button
                size="sm"
                onClick={() => {
                  actions.editApproval(approval.id, draft);
                  setEditing(false);
                  toast("Changes saved");
                }}
              >
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Back
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" onClick={() => decide("approved")}>
                <Check /> Approve
              </Button>
              {editable.length > 0 && (
                <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                  <Pencil /> Edit
                </Button>
              )}
              <Button size="sm" variant="destructive" onClick={() => decide("cancelled")}>
                <X /> Cancel
              </Button>
            </>
          )
        ) : (
          <StepChip tone={approval.status === "approved" ? "green" : "muted"}>{approval.status}</StepChip>
        )}
        <span className="hud-label ml-auto text-mist/70">{fmtTime(approval.createdAt)}</span>
      </div>
    </motion.div>
  );
}
