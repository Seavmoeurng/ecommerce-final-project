"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ApiError, apiRequest } from "@/lib/api";
import type {
  KhqrCheckResponse,
  KhqrCode,
  OrderResponse,
  PaymentCompletionResponse,
} from "@/lib/types";
import { formatPrice } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

const POLL_MS = 4000;

/** Shows a KHQR code for a pending order and waits until it is paid. */
export function KhqrDialog({
  orderId,
  onClose,
  onPaid,
}: {
  orderId: string;
  onClose: () => void;
  onPaid: (order: OrderResponse) => void;
}) {
  const { t } = useI18n();
  const [code, setCode] = useState<KhqrCode | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  // The page re-renders while this is open; a ref keeps that from restarting the timers.
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;

  const newCode = useCallback(async () => {
    setError(null);
    setCode(null);
    try {
      setCode(
        await apiRequest<KhqrCode>(`/orders/${orderId}/khqr`, {
          method: "POST",
          body: JSON.stringify({}),
        })
      );
    } catch (err) {
      setError(err instanceof ApiError ? t(err.detail) : t("The KHQR code could not be created."));
    }
  }, [orderId]);

  useEffect(() => {
    void newCode();
  }, [newCode]);

  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    let timer: number | undefined;
    const expiresAt = new Date(code.expires_at).getTime();

    const tick = () =>
      setSecondsLeft(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    tick();
    const clock = window.setInterval(tick, 1000);

    const poll = async () => {
      try {
        const res = await apiRequest<KhqrCheckResponse>(`/orders/${orderId}/khqr/check`, {
          method: "POST",
          body: JSON.stringify({}),
        });
        if (cancelled) return;
        setError(null);
        if (res.status === "PAID" && res.order) {
          onPaidRef.current(res.order);
          return;
        }
        if (res.status === "EXPIRED") return;
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof ApiError ? t(err.detail) : t("The payment could not be checked."));
      }
      timer = window.setTimeout(() => void poll(), POLL_MS);
    };
    timer = window.setTimeout(() => void poll(), POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(clock);
      window.clearTimeout(timer);
    };
  }, [code, orderId]);

  const simulatePayment = async () => {
    setPaying(true);
    setError(null);
    try {
      const res = await apiRequest<PaymentCompletionResponse>(
        `/orders/${orderId}/khqr/simulate`,
        { method: "POST", body: JSON.stringify({}) }
      );
      onPaidRef.current(res.order);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.detail) : t("The simulated payment failed."));
      setPaying(false);
    }
  };

  const expired = code !== null && secondsLeft === 0;
  const clockText = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;

  return (
    <Dialog open onClose={onClose} title={t("Pay with KHQR")} className="max-w-md">
      <div className="flex flex-col items-center text-center">
        {error ? (
          <p
            role="alert"
            className="mb-4 w-full rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm text-danger"
          >
            {error}
          </p>
        ) : null}

        {code ? (
          <>
            {/* KHQR cards keep their own colours in dark mode, so every scanner can read them. */}
            <div className="w-64 overflow-hidden rounded-2xl border border-line bg-white text-black shadow-md">
              <div className="bg-[#E1232E] py-2.5 text-lg font-extrabold tracking-widest text-white">
                {t("KHQR")}
              </div>
              <div className="border-b border-dashed border-neutral-300 px-5 py-3 text-left">
                <p className="text-xs">{code.merchant_name}</p>
                <p className="text-xl font-extrabold">{formatPrice(code.amount)}</p>
              </div>
              <div className="relative flex justify-center p-5">
                <QRCodeSVG
                  value={code.payload}
                  size={208}
                  level="M"
                  title={t("KHQR payment code")}
                  className={expired ? "opacity-10" : undefined}
                />
                {code.is_simulated && !expired ? (
                  <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded bg-white px-2 py-0.5 text-xs font-bold text-[#E1232E]">
                    {t("DEMO")}
                  </span>
                ) : null}
              </div>
            </div>

            {expired ? (
              <>
                <p className="mt-4 text-sm font-semibold">{t("This code has expired.")}</p>
                <Button className="mt-3" onClick={() => void newCode()}>
                  {t("Create a new code")}
                </Button>
              </>
            ) : (
              <>
                <p className="mt-4 text-sm" aria-live="off">
                  {t("Expires in")}{" "}<span className="font-mono font-bold">{clockText}</span>
                </p>
                {code.is_simulated ? (
                  <>
                    <p className="mt-2 text-sm text-muted">
                      {t("This is a demo code. No real money moves and banking apps cannot pay it.")}
                    </p>
                    <Button
                      className="mt-4 w-full"
                      disabled={paying}
                      onClick={() => void simulatePayment()}
                    >
                      {paying ? t("Processing payment...") : t("Simulate scan and pay")}
                    </Button>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-muted">
                    {t("Scan with any Bakong or KHQR banking app. This page updates by itself after you pay.")}
                  </p>
                )}
              </>
            )}
          </>
        ) : !error ? (
          <p className="py-16 text-sm text-muted">{t("Creating your KHQR code...")}</p>
        ) : (
          <Button onClick={() => void newCode()}>{t("Try again")}</Button>
        )}
      </div>
    </Dialog>
  );
}
