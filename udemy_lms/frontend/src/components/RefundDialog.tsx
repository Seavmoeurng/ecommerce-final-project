"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ApiError, apiRequest } from "@/lib/api";
import type { OrderResponse } from "@/lib/types";
import { formatPrice } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

const MIN_REASON = 10;

export function RefundDialog({
  order,
  onClose,
  onRequested,
}: {
  order: OrderResponse;
  onClose: () => void;
  onRequested: (order: OrderResponse) => void;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      onRequested(
        await apiRequest<OrderResponse>(`/orders/${order.id}/refund`, {
          method: "POST",
          body: JSON.stringify({ reason: reason.trim() }),
        })
      );
    } catch (err) {
      setError(err instanceof ApiError ? t(err.detail) : t("The refund request could not be sent."));
      setSending(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={t("Request a refund")} className="max-w-lg">
      <form onSubmit={submit} className="space-y-4 text-sm">
        <ul className="space-y-1 rounded-xl border border-line bg-surface p-4">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-4">
              <span>{item.course_title}</span>
              <span className="font-bold">{formatPrice(item.unit_price)}</span>
            </li>
          ))}
        </ul>
        <p className="text-muted">
          {t("An admin reviews every request. If it is approved, you lose access to these courses, your progress and any certificate.")}
        </p>
        <div>
          <label htmlFor="refund-reason" className="mb-1 block font-semibold">
            {t("Why do you want a refund?")}
          </label>
          <textarea
            id="refund-reason"
            required
            minLength={MIN_REASON}
            maxLength={1000}
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-xl border border-field bg-card p-3 text-sm"
          />
          <p className="mt-1 text-xs text-muted">{t("Write at least 10 characters.")}</p>
        </div>
        {error ? (
          <p role="alert" className="font-semibold text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={sending || reason.trim().length < MIN_REASON}>
            {sending ? t("Sending...") : t("Send request")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
