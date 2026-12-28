"use client";

import React, { useState } from "react";
import { CheckCircle, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError, apiRequest } from "@/lib/api";
import type { AdminRefundItem } from "@/lib/types";
import { formatPrice } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

export function RefundQueue({
  refunds,
  onReviewed,
}: {
  refunds: AdminRefundItem[];
  onReviewed: (message: string) => void;
}) {
  const { t, locale } = useI18n();
  const [decision, setDecision] = useState<{
    refund: AdminRefundItem;
    action: "APPROVE" | "REJECT";
  } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pending = refunds.filter((r) => r.status === "PENDING");
  const reviewed = refunds.filter((r) => r.status !== "PENDING");

  const open = (refund: AdminRefundItem, action: "APPROVE" | "REJECT") => {
    setDecision({ refund, action });
    setNote("");
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decision) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/admin/refunds/${decision.refund.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: decision.action, admin_note: note.trim() || null }),
      });
      setDecision(null);
      onReviewed(
        decision.action === "APPROVE" ? t("Refund approved. The student no longer has access.") : t("Refund rejected. The student can read your reason.")
      );
    } catch (err) {
      setError(err instanceof ApiError ? t(err.detail) : t("The refund could not be reviewed."));
    } finally {
      setBusy(false);
    }
  };

  const approving = decision?.action === "APPROVE";

  return (
    <div className="mt-8 space-y-10">
      <section>
        <h2 className="text-xl font-bold">{t("Waiting for review ({0})", pending.length)}</h2>
        {pending.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">
            {t("No refund requests are waiting.")}
          </div>
        ) : (
          <ul className="mt-4 space-y-4">
            {pending.map((refund) => (
              <li
                key={refund.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-card p-5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="text-lg font-bold">
                    {formatPrice(refund.order.total_amount)}
                  </p>
                  <p className="text-sm font-semibold">
                    {refund.order.items.map((item) => item.course_title).join(", ")}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {refund.user_email} • {new Date(refund.created_at).toLocaleString(locale)}
                  </p>
                  <p className="mt-2 break-words text-sm">{refund.reason}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" onClick={() => open(refund, "APPROVE")}>
                    <CheckCircle className="mr-1.5 h-4 w-4" />{" "}{t("Approve")}
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => open(refund, "REJECT")}>
                    <XCircle className="mr-1.5 h-4 w-4" />{" "}{t("Reject")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {reviewed.length > 0 ? (
        <section>
          <h2 className="text-xl font-bold">{t("Reviewed ({0})", reviewed.length)}</h2>
          <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-card">
            {reviewed.map((refund) => (
              <li key={refund.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <Badge variant={refund.status === "APPROVED" ? "success" : "warning"}>
                  {refund.status === "APPROVED" ? t("Approved") : t("Rejected")}
                </Badge>
                <span className="font-bold">{formatPrice(refund.order.total_amount)}</span>
                <span className="text-muted">{refund.user_email}</span>
                {refund.admin_note ? <span>{refund.admin_note}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Dialog
        open={decision !== null}
        onClose={() => setDecision(null)}
        title={approving ? t("Approve this refund?") : t("Reject this refund?")}
        className="max-w-lg"
      >
        {decision ? (
          <form onSubmit={submit} className="space-y-4 text-sm">
            <p className="text-muted">
              {approving ? t("The order is marked as refunded and the student loses access to its courses. Return the money yourself: this app only records the refund.") : t("The order stays paid and the student keeps access.")}
            </p>
            <div>
              <label htmlFor="refund-note" className="mb-1 block font-semibold">
                {approving ? t("Note to the student (optional)") : t("Reason for the student")}
              </label>
              <Input
                id="refund-note"
                required={!approving}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            {error ? (
              <p role="alert" className="font-semibold text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDecision(null)}>
                {t("Cancel")}
              </Button>
              <Button
                type="submit"
                variant={approving ? "default" : "destructive"}
                disabled={busy || (!approving && !note.trim())}
              >
                {approving ? t("Approve refund") : t("Reject refund")}
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
