"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { apiRequest } from "@/lib/api";
import type { OrderResponse } from "@/lib/types";
import { formatPrice } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

const POLL_MS = 2000;
const MAX_POLLS = 15;

type State = "checking" | "paid" | "pending" | "missing";

function CheckoutSuccessContent() {
  const { t } = useI18n();
  const orderId = useSearchParams().get("order_id");
  const { user, loading: authLoading } = useAuth();
  const { refreshCart } = useCart();
  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [state, setState] = useState<State>("checking");

  // Stripe redirects here before its webhook reaches us, so wait for the order to turn PAID.
  useEffect(() => {
    if (authLoading) return;
    if (!user || !orderId) {
      setState("missing");
      return;
    }
    let cancelled = false;
    let timer: number | undefined;

    const check = async (attempt: number) => {
      const orders = await apiRequest<OrderResponse[]>("/orders").catch(() => null);
      if (cancelled) return;
      const found = orders?.find((o) => o.id === orderId) ?? null;
      setOrder(found);
      if (found?.status === "PAID") {
        setState("paid");
        void refreshCart();
      } else if (orders && !found) {
        setState("missing");
      } else if (attempt >= MAX_POLLS) {
        setState("pending");
      } else {
        timer = window.setTimeout(() => void check(attempt + 1), POLL_MS);
      }
    };
    void check(1);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authLoading, user, orderId, refreshCart]);

  const heading = {
    checking: "Confirming your payment...",
    paid: "Payment successful!",
    pending: "Your payment is still being confirmed",
    missing: "We could not find this order",
  }[state];
  const message = {
    checking: "This usually takes a few seconds.",
    paid: "Your courses are unlocked and ready to watch.",
    pending: "You do not need to pay again. Your courses will appear in My Learning once it is confirmed.",
    missing: user
      ? "Check your purchase history in My Learning."
      : "Log in with the account you used to pay.",
  }[state];

  return (
    <div className="udemy-container flex min-h-[65vh] items-center justify-center py-12">
      <div className="w-full max-w-xl rounded-2xl border border-line bg-card p-8 text-center shadow-sm">
        {state === "paid" ? (
          <CheckCircle2 className="mx-auto h-14 w-14 text-success" />
        ) : (
          <Clock className="mx-auto h-14 w-14 text-brand-ink" />
        )}
        <h1 className="mt-4 text-2xl font-extrabold">{t(heading)}</h1>
        <p className="mt-2 text-sm text-muted">{t(message)}</p>

        {order ? (
          <div className="mt-5 rounded-xl border border-line bg-surface p-4 text-left text-xs">
            <p className="font-mono">{t("Order ID: {0}", order.id)}</p>
            <p className="mt-1 font-bold">{t("Total: {0}", formatPrice(order.total_amount))}</p>
            <ul className="mt-2 space-y-1">
              {order.items.map((item) => (
                <li key={item.id}>{item.course_title}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="mt-6 flex justify-center gap-3">
          <Link href={user || authLoading ? "/my-learning" : "/login"}>
            <Button size="lg">{user || authLoading ? t("Go to My Learning") : t("Log in")}</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense>
      <CheckoutSuccessContent />
    </Suspense>
  );
}
