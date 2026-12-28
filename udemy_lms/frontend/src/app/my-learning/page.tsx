"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Award, Heart, PlayCircle, Receipt } from "lucide-react";
import { CourseCard } from "@/components/CourseCard";
import { CourseThumbnail } from "@/components/CourseThumbnail";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { RecommendationShelf } from "@/components/RecommendationShelf";
import { RefundDialog } from "@/components/RefundDialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useWishlist } from "@/contexts/WishlistContext";
import { apiRequest } from "@/lib/api";
import type { EnrollmentCourseItem, OrderResponse } from "@/lib/types";
import { formatPrice, roleLabel } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

function MyLearningContent() {
  const { t, locale } = useI18n();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { items: wishlistItems } = useWishlist();

  const initialTab = searchParams.get("tab") === "wishlist" ? "wishlist" : "courses";
  const [tab, setTab] = useState(initialTab);
  const [enrollments, setEnrollments] = useState<EnrollmentCourseItem[]>([]);
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [refundOrder, setRefundOrder] = useState<OrderResponse | null>(null);

  useEffect(() => {
    if (searchParams.get("tab") === "wishlist") {
      setTab("wishlist");
    }
  }, [searchParams]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    Promise.all([
      apiRequest<EnrollmentCourseItem[]>("/enrollments/me").catch(() => []),
      user.role === "STUDENT"
        ? apiRequest<OrderResponse[]>("/orders").catch(() => [])
        : Promise.resolve([]),
    ])
      .then(([enrs, ords]) => {
        setEnrollments(enrs);
        setOrders(ords);
      })
      .finally(() => setLoading(false));
  }, [user]);

  if (authLoading || loading) {
    return (
      <div className="udemy-container py-16 text-sm text-muted">
        {t("Loading your dashboard...")}
      </div>
    );
  }

  if (!user && tab !== "wishlist") {
    return (
      <div className="udemy-container py-20 text-center">
        <h1 className="text-2xl font-bold">{t("Sign in to view your learning dashboard")}</h1>
        <Link href="/login" className="mt-5 inline-block">
          <Button>{t("Log in")}</Button>
        </Link>
      </div>
    );
  }

  return (
    <div>
      <section className="bg-night py-10 text-white">
        <div className="udemy-container">
          <h1 className="text-3xl font-extrabold">{t("My learning")}</h1>
          <p className="mt-1 text-sm text-neutral-300">
            {user ? t("Welcome back, {0} ({1})", user.full_name, t(roleLabel(user.role))) : t("Your saved wishlist courses")}
          </p>
          <Tabs
            dark
            className="mt-6"
            active={tab}
            onChange={setTab}
            tabs={[
              ...(user
                ? [{ key: "courses", label: t("All courses ({0})", enrollments.length) }]
                : []),
              { key: "wishlist", label: t("Wishlist ({0})", wishlistItems.length) },
              ...(user
                ? [{ key: "orders", label: t("Purchase History ({0})", orders.length) }]
                : []),
            ]}
          />
        </div>
      </section>

      <section className="udemy-container py-10">
        {tab === "wishlist" ? (
          wishlistItems.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface p-12 text-center">
              <Heart className="mx-auto h-10 w-10 text-brand-ink" />
              <p className="mt-3 font-bold">{t("Your wishlist is empty.")}</p>
              <p className="mt-1 text-sm text-muted">
                {t("Click the heart icon on any course card to save it for later.")}
              </p>
              <Link href="/courses" className="mt-5 inline-block">
                <Button>{t("Browse courses")}</Button>
              </Link>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {wishlistItems.map((course) => (
                <CourseCard key={course.id} course={course} />
              ))}
            </div>
          )
        ) : tab === "courses" ? (
          enrollments.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface p-12 text-center">
              <p className="font-bold">{t("You are not enrolled in any courses yet.")}</p>
              <Link href="/courses" className="mt-4 inline-block">
                <Button>{t("Explore courses")}</Button>
              </Link>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {enrollments.map((enr) => (
                <div
                  key={enr.enrollment_id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-sm"
                >
                  <CourseThumbnail
                    src={enr.thumbnail_url}
                    title={enr.course_title}
                    className="aspect-video w-full border-b border-line"
                  />
                  <div className="flex flex-1 flex-col p-4">
                    <h3 className="line-clamp-2 font-bold text-ink">
                      {enr.course_title}
                    </h3>

                    <div className="mt-4">
                      <div className="mb-1 flex justify-between text-xs font-bold">
                        <span>{t("{0}% complete", Math.round(enr.progress_pct))}</span>
                        {enr.completed_at ? (
                          <span className="text-success">{t("Completed")}</span>
                        ) : null}
                      </div>
                      <Progress value={enr.progress_pct} />
                    </div>

                    <div className="mt-5 flex flex-wrap gap-2 pt-2">
                      <Link href={`/learn/${enr.course_id}`} className="flex-1">
                        <Button size="sm" className="w-full">
                          <PlayCircle className="mr-1.5 h-4 w-4" />
                          {enr.progress_pct > 0 ? t("Resume") : t("Start learning")}
                        </Button>
                      </Link>
                      {enr.certificate_code ? (
                        <Link href={`/certificates/${enr.certificate_code}`}>
                          <Button size="sm" variant="outline">
                            <Award className="mr-1 h-4 w-4 text-brand-ink" />
                            {t("Cert")}
                          </Button>
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-line bg-surface p-12 text-center">
            <Receipt className="mx-auto h-10 w-10 text-muted" />
            <p className="mt-3 font-bold">{t("No purchases found yet.")}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((ord) => (
              <div
                key={ord.id}
                className="rounded-2xl border border-line bg-card p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                  <div>
                    <span className="font-mono text-xs text-muted">
                      {t("Order #{0}", ord.id)}
                    </span>
                    <p className="text-xs text-muted">
                      {new Date(ord.created_at).toLocaleString(locale)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <OrderStatusBadge status={ord.status} />
                    <span className="text-lg font-extrabold">
                      {formatPrice(ord.total_amount)}
                    </span>
                  </div>
                </div>
                <ul className="mt-3 space-y-2 text-sm">
                  {ord.items.map((item) => (
                    <li key={item.id} className="flex justify-between">
                      <span className="font-medium">{item.course_title}</span>
                      <span className="font-mono text-xs">
                        {formatPrice(item.unit_price)}{" "}
                        {item.coupon_code ? `(${item.coupon_code})` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
                {ord.refund ? (
                  <div className="mt-4 rounded-xl border border-line bg-surface p-3 text-sm">
                    <p className="font-semibold">
                      {ord.refund.status === "PENDING" ? t("Refund requested. An admin will review it.") : ord.refund.status === "APPROVED" ? t("Refund approved. You no longer have access to these courses.") : t("Refund rejected. You keep access to these courses.")}
                    </p>
                    {ord.refund.admin_note ? (
                      <p className="mt-1 text-muted">{t("Admin note: {0}", ord.refund.admin_note)}</p>
                    ) : null}
                  </div>
                ) : ord.can_request_refund && ord.refund_deadline ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                    <p className="text-xs text-muted">
                      {t("Refund available until {0}", new Date(ord.refund_deadline).toLocaleDateString(locale))}
                    </p>
                    <Button size="sm" variant="outline" onClick={() => setRefundOrder(ord)}>
                      {t("Request a refund")}
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}

        {tab === "courses" && user?.role === "STUDENT" ? (
          <RecommendationShelf title={t("Recommended for you")} className="mt-14" />
        ) : null}
      </section>

      {refundOrder ? (
        <RefundDialog
          order={refundOrder}
          onClose={() => setRefundOrder(null)}
          onRequested={(updated) => {
            setOrders((list) => list.map((o) => (o.id === updated.id ? updated : o)));
            setRefundOrder(null);
          }}
        />
      ) : null}
    </div>
  );
}

export default function MyLearningPage() {
  const { t, locale } = useI18n();
  return (
    <Suspense
      fallback={
        <div className="udemy-container py-16 text-sm text-muted">
          {t("Loading your dashboard...")}
        </div>
      }
    >
      <MyLearningContent />
    </Suspense>
  );
}
