"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CreditCard, Lock, QrCode, ShieldCheck } from "lucide-react";
import { KhqrDialog } from "@/components/KhqrDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { ApiError, apiRequest } from "@/lib/api";
import type {
  CheckoutResponse,
  PaymentCompletionResponse,
  PaymentConfig,
} from "@/lib/types";
import { formatPrice } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

export default function CheckoutPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { cart, refreshCart } = useCart();

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<PaymentCompletionResponse | null>(null);
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [khqrOrderId, setKhqrOrderId] = useState<string | null>(null);
  const [khqrOpen, setKhqrOpen] = useState(false);

  useEffect(() => {
    apiRequest<PaymentConfig>("/orders/payment-config", { skipAuth: true })
      .then(setConfig)
      .catch(() => setError(t("Payment options could not be loaded. Refresh the page to try again.")));
  }, []);

  if (!user) {
    return (
      <div className="udemy-container py-16 text-center">
        <h1 className="text-2xl font-bold">{t("Sign in required")}</h1>
        <p className="mt-2 text-sm text-muted">
          {t("Please log in with a Student account to complete checkout.")}
        </p>
        <Link href="/login" className="mt-5 inline-block">
          <Button>{t("Log in")}</Button>
        </Link>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="udemy-container flex min-h-[65vh] items-center justify-center py-12">
        <div className="w-full max-w-xl rounded-2xl border border-line bg-card p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-14 w-14 text-success" />
          <h1 className="mt-4 text-2xl font-extrabold text-ink">
            {t("Order Paid & Courses Unlocked!")}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {t(completed.message)} {t("Your courses will appear in My Learning in a moment.")}
          </p>
          <div className="mt-5 rounded-xl border border-line bg-surface p-4 text-left text-xs">
            <p className="font-mono">{t("Order ID: {0}", completed.order.id)}</p>
            <p className="mt-1 font-bold">
              {t("Total Paid: {0}", formatPrice(completed.order.total_amount))}
            </p>
            <ul className="mt-2 space-y-1">
              {completed.order.items.map((item) => (
                <li key={item.id} className="flex justify-between">
                  <span>{item.course_title}</span>
                  <span className="font-mono">
                    {t("{0} (Share {1}%)", formatPrice(item.unit_price), item.instructor_share_pct)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/my-learning">
              <Button size="lg">{t("Go to My Learning")}</Button>
            </Link>
            <Link href="/courses">
              <Button size="lg" variant="outline">
                {t("Browse more courses")}
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isFree = cart.total === 0;

  const handleCheckout = async (mode: "sandbox" | "stripe" | "khqr") => {
    setError(null);
    // Reopening the KHQR window continues with the same order.
    if (mode === "khqr" && khqrOrderId) {
      setKhqrOpen(true);
      return;
    }
    setProcessing(true);
    try {
      const checkoutRes = await apiRequest<CheckoutResponse>("/orders/checkout", {
        method: "POST",
        body: JSON.stringify({ coupon_code: cart.coupon_code }),
      });

      if (mode === "stripe") {
        if (!checkoutRes.stripe_checkout_url) {
          setError(t("Stripe Checkout is unavailable right now. You have not been charged."));
          return;
        }
        window.location.href = checkoutRes.stripe_checkout_url;
        return;
      }

      if (mode === "khqr") {
        setKhqrOrderId(checkoutRes.order.id);
        setKhqrOpen(true);
        return;
      }

      const paidRes = await apiRequest<PaymentCompletionResponse>(
        `/orders/${checkoutRes.order.id}/mock-pay`,
        { method: "POST", body: JSON.stringify({}) }
      );
      await refreshCart();
      setCompleted(paidRes);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.detail) : t("Checkout failed."));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="udemy-container py-10">
      <h1 className="text-3xl font-extrabold text-ink">{t("Checkout")}</h1>

      {error ? (
        <div className="mt-4 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm text-danger">
          {error}
        </div>
      ) : null}

      {cart.items.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-10 text-center">
          <p className="font-bold">{t("Your cart is empty.")}</p>
          <Link href="/courses" className="mt-4 inline-block">
            <Button>{t("Browse courses")}</Button>
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <div className="min-w-0 space-y-6 lg:col-span-7">
            <div className="rounded-2xl border border-line bg-card p-6">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <CreditCard className="h-5 w-5" />{" "}{t("Payment Method")}
              </h2>
              <p className="mt-2 text-sm text-muted">
                {isFree ? t("Nothing to pay. Confirm to unlock your courses.") : config?.sandbox_enabled ? t("Test mode is on: KHQR demo and Sandbox payments move no real money.") : t("Choose how you want to pay.")}
              </p>

              <div className="mt-5 space-y-3">
                {!isFree && config && config.khqr_mode !== "off" ? (
                  <Button
                    size="lg"
                    className="h-auto min-h-12 w-full whitespace-normal py-3"
                    disabled={processing}
                    onClick={() => void handleCheckout("khqr")}
                  >
                    <QrCode className="mr-2 h-5 w-5" />
                    {config.khqr_mode === "simulated" ? t("Pay with KHQR (demo)") : t("Pay with KHQR")}
                  </Button>
                ) : null}
                {isFree || config?.sandbox_enabled ? (
                  <Button
                    size="lg"
                    variant={isFree || config?.khqr_mode === "off" ? "default" : "outline"}
                    className="h-auto min-h-12 w-full whitespace-normal py-3"
                    disabled={processing}
                    onClick={() => void handleCheckout("sandbox")}
                  >
                    {processing ? t("Processing payment...") : isFree ? t("Enroll for free") : t("Sandbox Instant Pay ({0})", formatPrice(cart.total))}
                  </Button>
                ) : null}
                {!isFree && config ? (
                  <Button
                    size="lg"
                    variant={config.sandbox_enabled ? "outline" : "default"}
                    className="h-auto min-h-12 w-full whitespace-normal py-3"
                    disabled={processing || !config.stripe_enabled}
                    onClick={() => void handleCheckout("stripe")}
                  >
                    {config.stripe_enabled ? t("Pay with Stripe Checkout") : t("Stripe Checkout (not configured)")}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-card p-6">
              <h2 className="text-lg font-bold">{t("Order Details")}</h2>
              <ul className="mt-4 divide-y divide-line">
                {cart.items.map((item) => (
                  <li
                    key={item.course_id}
                    className="flex items-center justify-between py-3 text-sm"
                  >
                    <div>
                      <p className="font-bold">{item.course_title}</p>
                      <div className="mt-1 flex items-center gap-2">
                        {item.coupon_code ? (
                          <Badge variant="purple">{item.coupon_code}</Badge>
                        ) : null}
                        <span className="text-xs text-muted">
                          {t("Revenue Split: {0}% Instructor", item.instructor_share_pct)}
                        </span>
                      </div>
                    </div>
                    <span className="font-bold">{formatPrice(item.final_price)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-line bg-surface p-6">
              <h2 className="text-lg font-bold">{t("Summary")}</h2>
              <div className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span>{t("Original Price:")}</span>
                  <span>{formatPrice(cart.subtotal)}</span>
                </div>
                {cart.discount_total > 0 ? (
                  <div className="flex justify-between text-success">
                    <span>{t("Coupon Discount ({0}):", cart.coupon_code)}</span>
                    <span>-{formatPrice(cart.discount_total)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between border-t border-line pt-3 text-lg font-extrabold">
                  <span>{t("Total:")}</span>
                  <span>{formatPrice(cart.total)}</span>
                </div>
              </div>

              <div className="mt-5 flex items-center gap-2 text-xs text-muted">
                <Lock className="h-4 w-4" />
                <span>{t("Encrypted transaction •")}</span>
                <ShieldCheck className="h-4 w-4" />
                <span>{t("30-day guarantee")}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {khqrOpen && khqrOrderId ? (
        <KhqrDialog
          orderId={khqrOrderId}
          onClose={() => setKhqrOpen(false)}
          onPaid={(order) => {
            setKhqrOpen(false);
            setCompleted({ order, message: "KHQR payment received." });
            void refreshCart();
          }}
        />
      ) : null}
    </div>
  );
}
