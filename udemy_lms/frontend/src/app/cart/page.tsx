"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShoppingBag, Tag, Trash2 } from "lucide-react";
import { CourseThumbnail } from "@/components/CourseThumbnail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { ApiError } from "@/lib/api";
import { formatPrice } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

export default function CartPage() {
  const { t } = useI18n();
  const router = useRouter();
  const { user } = useAuth();
  const { cart, removeFromCart, applyCoupon } = useCart();

  const [couponInput, setCouponInput] = useState("");
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [couponErr, setCouponErr] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;
    setApplying(true);
    setCouponErr(null);
    setCouponMsg(null);
    try {
      const res = await applyCoupon(couponInput.trim());
      setCouponMsg(
        t("Applied {0} ({1}% off • {2} split)", res.code, res.discount_pct, res.is_instructor_referral ? t("97% Instructor Referral") : t("37% Organic"))
      );
      setCouponInput("");
    } catch (err) {
      setCouponErr(err instanceof ApiError ? t(err.detail) : t("Invalid coupon code."));
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="udemy-container py-10">
      <h1 className="text-3xl font-extrabold text-ink">
        {t("Shopping Cart")}
      </h1>
      <p className="mt-1 text-sm font-bold text-muted">
        {t("{0} {1} in Cart", cart.items.length, cart.items.length === 1 ? t("Course") : t("Courses"))}
      </p>

      {cart.items.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-12 text-center">
          <ShoppingBag className="mx-auto h-12 w-12 text-muted" />
          <p className="mt-4 text-base font-bold">
            {t("Your cart is empty. Keep shopping to find a course!")}
          </p>
          <Link href="/courses" className="mt-5 inline-block">
            <Button>{t("Keep shopping")}</Button>
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {cart.items.map((item) => (
              <div
                key={item.course_id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-line bg-card p-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-4">
                  <CourseThumbnail
                    src={item.thumbnail_url}
                    title={item.course_title}
                    className="h-20 w-32 shrink-0 rounded-2xl border border-line"
                  />
                  <div>
                    <h3 className="font-bold text-ink">
                      {item.course_title}
                    </h3>
                    {item.coupon_code ? (
                      <div className="mt-1.5 flex items-center gap-2">
                        <Badge variant="purple">{item.coupon_code}</Badge>
                        <span className="text-xs text-muted">
                          {t("Instructor Share: {0}%", item.instructor_share_pct)}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-6 sm:justify-end">
                  <div className="text-right">
                    <p className="text-base font-extrabold text-brand-ink">
                      {user ? formatPrice(item.final_price) : t("Sign in for price")}
                    </p>
                    {item.discount_amount > 0 ? (
                      <p className="text-xs text-muted line-through">
                        {formatPrice(item.original_price)}
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => void removeFromCart(item.course_id)}
                    aria-label={t("Remove item")}
                    className="p-2 text-muted hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-4">
            <div className="rounded-2xl border border-line bg-card p-6">
              <p className="text-sm font-bold text-muted">{t("Total:")}</p>
              <p className="mt-1 text-3xl font-extrabold text-ink">
                {formatPrice(cart.total)}
              </p>

              {cart.discount_total > 0 ? (
                <div className="mt-2 space-y-1 text-xs text-muted">
                  <p>{t("Original price: {0}", formatPrice(cart.subtotal))}</p>
                  <p className="font-bold text-success">
                    {t("Discount ({0}): -{1}", cart.coupon_code, formatPrice(cart.discount_total))}
                  </p>
                </div>
              ) : null}

              <Button
                size="lg"
                className="mt-5 w-full"
                onClick={() => router.push(user ? "/checkout" : "/login")}
              >
                {user ? t("Checkout") : t("Log in to Checkout")}
              </Button>

              {user?.role === "STUDENT" ? (
                <div className="mt-6 border-t border-line pt-5">
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
                    <Tag className="h-3.5 w-3.5" />{" "}{t("Promotions")}
                  </p>
                  <form onSubmit={handleApplyCoupon} className="flex gap-2">
                    <Input
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder={t("WELCOME50 or INSTRUCTOR97")}
                      className="h-10 font-mono text-xs uppercase"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      disabled={applying}
                      className="h-10 px-4"
                    >
                      {t("Apply")}
                    </Button>
                  </form>
                  {couponMsg ? (
                    <p className="mt-2 text-xs font-semibold text-success">
                      {couponMsg}
                    </p>
                  ) : null}
                  {couponErr ? (
                    <p className="mt-2 text-xs font-semibold text-danger">
                      {couponErr}
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {["WELCOME50", "INSTRUCTOR97"].map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setCouponInput(code)}
                        className="rounded-xl border border-dashed border-line px-2 py-0.5 font-mono text-[11px] text-muted hover:border-brand-ink hover:text-brand-ink"
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
