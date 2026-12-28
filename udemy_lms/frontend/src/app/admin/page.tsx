"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle,
  DollarSign,
  Eye,
  FolderPlus,
  Pencil,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  XCircle,
} from "lucide-react";
import { RefundQueue } from "@/components/admin/RefundQueue";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError, apiRequest } from "@/lib/api";
import type {
  AdminDashboard,
  AdminRefundItem,
  CategoryNode,
  CategoryProposalItem,
  PendingCourseItem,
} from "@/lib/types";
import { formatPrice, levelLabel } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

export default function AdminModerationPage() {
  const { t, locale } = useI18n();
  const { user, loading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState("moderation");
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [pending, setPending] = useState<PendingCourseItem[]>([]);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [categoryRequests, setCategoryRequests] = useState<CategoryProposalItem[]>([]);

  const [refunds, setRefunds] = useState<AdminRefundItem[]>([]);

  const [previewItem, setPreviewItem] = useState<PendingCourseItem | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin Create Category state
  const [newCatName, setNewCatName] = useState("");
  const [newCatParentId, setNewCatParentId] = useState("");
  const [creatingCat, setCreatingCat] = useState(false);

  // Admin Rename Category modal state
  const [editingCat, setEditingCat] = useState<{ id: string; name: string } | null>(
    null
  );
  const [renameValue, setRenameValue] = useState("");

  const loadAdminData = useCallback(async () => {
    try {
      const [dash, pend, cats, catReqs, refundList] = await Promise.all([
        apiRequest<AdminDashboard>("/admin/dashboard"),
        apiRequest<PendingCourseItem[]>("/admin/courses/pending"),
        apiRequest<CategoryNode[]>("/categories", { skipAuth: true }),
        apiRequest<CategoryProposalItem[]>("/admin/category-requests"),
        apiRequest<AdminRefundItem[]>("/admin/refunds"),
      ]);
      setDashboard(dash);
      setPending(pend);
      setCategories(cats);
      setCategoryRequests(catReqs);
      setRefunds(refundList);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? t(err.detail) : t("Failed to load admin metrics.")
      );
    }
  }, []);

  useEffect(() => {
    if (user?.role === "ADMIN") {
      void loadAdminData();
    }
  }, [user, loadAdminData]);

  const handleReview = async (
    courseId: string,
    action: "APPROVE" | "REJECT",
    note?: string
  ) => {
    setBusyId(courseId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/admin/courses/${courseId}/review`, {
        method: "PATCH",
        body: JSON.stringify({
          action,
          feedback: note || undefined,
        }),
      });
      setPreviewItem(null);
      setFeedback("");
      setStatusMsg(
        action === "APPROVE" ? t("Course approved and published to catalog!") : t("Course returned to instructor as DRAFT with feedback.")
      );
      await loadAdminData();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? t(err.detail) : t("Review action failed."));
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setCreatingCat(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest("/admin/categories", {
        method: "POST",
        body: JSON.stringify({
          name: newCatName.trim(),
          parent_id: newCatParentId || null,
        }),
      });
      setNewCatName("");
      setStatusMsg(t("Category \"{0}\" created and published!", newCatName.trim()));
      await loadAdminData();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? t(err.detail) : t("Could not create category.")
      );
    } finally {
      setCreatingCat(false);
    }
  };

  const handleRenameCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat || !renameValue.trim()) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/admin/categories/${editingCat.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: renameValue.trim() }),
      });
      setEditingCat(null);
      setRenameValue("");
      setStatusMsg(t("Category renamed successfully."));
      await loadAdminData();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? t(err.detail) : t("Could not rename category.")
      );
    }
  };

  const handleDeleteCategory = async (catId: string, catName: string) => {
    setBusyId(catId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/admin/categories/${catId}`, {
        method: "DELETE",
      });
      setStatusMsg(t("Deleted category \"{0}\".", catName));
      await loadAdminData();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? t(err.detail) : t("Could not delete category.")
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewCategoryRequest = async (
    reqId: string,
    action: "APPROVE" | "REJECT"
  ) => {
    setBusyId(reqId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const reviewed = await apiRequest<CategoryProposalItem>(
        `/admin/category-requests/${reqId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action,
            admin_note:
              action === "APPROVE"
                ? "Approved and added to catalog."
                : "Please use an existing category or refine topic scope.",
          }),
        }
      );
      setStatusMsg(
        action === "APPROVE" ? t("Approved & created category \"{0}\"!", reviewed.name) : t("Declined category request \"{0}\".", reviewed.name)
      );
      await loadAdminData();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? t(err.detail) : t("Could not process category request.")
      );
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading) {
    return <div className="udemy-container py-16 text-sm">{t("Loading...")}</div>;
  }

  if (!user || user.role !== "ADMIN") {
    return (
      <div className="udemy-container py-20 text-center">
        <ShieldAlert className="mx-auto h-12 w-12 text-danger" />
        <h1 className="mt-3 text-2xl font-bold">{t("Admin Console Access Required")}</h1>
        <p className="mt-2 text-sm text-muted">
          {t("Sign in with an Admin account (admin@udemy-clone.local) to review pending courses, categories, and platform revenue.")}
        </p>
        <Link href="/login" className="mt-5 inline-block">
          <Button>{t("Log in as Admin")}</Button>
        </Link>
      </div>
    );
  }

  const pendingCatReqs = categoryRequests.filter((r) => r.status === "PENDING");

  return (
    <div className="udemy-container py-10">
      <h1 className="text-3xl font-extrabold">{t("Admin Console")}</h1>
      <p className="mt-1 text-sm text-muted">
        {t("Moderate courses, manage catalog categories & instructor requests, and monitor real-time platform GMV.")}
      </p>

      {statusMsg ? (
        <div className="mt-6 rounded-xl border border-success/40 bg-success-soft p-3 text-sm font-semibold text-success">
          {statusMsg}
        </div>
      ) : null}
      {errorMsg ? (
        <div className="mt-6 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm font-semibold text-danger">
          {errorMsg}
        </div>
      ) : null}

      {/* KPI Cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-muted">
              <span>{t("Gross Merchandise Value")}</span>
              <DollarSign className="h-4 w-4 text-brand-ink" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">
              {formatPrice(dashboard?.gmv ?? 0)}
            </p>
            {dashboard && dashboard.total_refunded > 0 ? (
              <p className="mt-1 text-xs text-muted">
                {t("Refunded: {0}", formatPrice(dashboard.total_refunded))}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-muted">
              <span>{t("Paid Orders / Enrollments")}</span>
              <ShoppingBag className="h-4 w-4 text-brand-ink" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">
              {t("{0} ({1} items)", dashboard?.total_paid_orders ?? 0, dashboard?.total_items_sold ?? 0)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-muted">
              <span>{t("Platform Net Revenue")}</span>
              <DollarSign className="h-4 w-4 text-success" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">
              {formatPrice(dashboard?.platform_net_revenue ?? 0)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-muted">
              <span>{t("Instructor Payouts")}</span>
              <DollarSign className="h-4 w-4 text-rating" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">
              {formatPrice(dashboard?.instructor_payout_total ?? 0)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Workspace Tabs */}
      <Tabs
        className="mt-8"
        active={activeTab}
        onChange={setActiveTab}
        tabs={[
          {
            key: "moderation",
            label: t("Courses & Orders ({0} pending)", pending.length),
          },
          {
            key: "categories",
            label: t("Categories & Requests ({0} requests)", pendingCatReqs.length),
          },
          {
            key: "refunds",
            label: t("Refunds ({0} waiting)", refunds.filter((r) => r.status === "PENDING").length),
          },
        ]}
      />

      {activeTab === "moderation" ? (
        <>
          {/* Pending Course Review Queue */}
          <section className="mt-8">
            <h2 className="text-xl font-bold">
              {t("Pending Course Moderation Queue ({0})", pending.length)}
            </h2>

            {pending.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">
                {t("All caught up! No courses are currently awaiting review.")}
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {pending.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-card p-5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant="warning">{t("PENDING REVIEW")}</Badge>
                        <span className="text-xs text-muted">
                          {t(item.category.name)} • {t(levelLabel(item.level))}
                        </span>
                      </div>
                      <h3 className="mt-2 text-lg font-bold">{item.title}</h3>
                      <p className="mt-1 text-xs text-muted">
                        {t("Instructor:")}{" "}<strong>{item.instructor.full_name}</strong>{" "}{t("• {0} sections • {1} lectures • {2}", item.total_sections, item.total_lectures, formatPrice(item.price))}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setPreviewItem(item);
                          setFeedback("");
                        }}
                      >
                        <Eye className="mr-1.5 h-4 w-4" />{" "}{t("Preview")}
                      </Button>
                      <Button
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => void handleReview(item.id, "APPROVE")}
                      >
                        <CheckCircle className="mr-1.5 h-4 w-4" />{" "}{t("Approve")}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busyId === item.id}
                        onClick={() =>
                          void handleReview(
                            item.id,
                            "REJECT",
                            "Please expand curriculum and preview video."
                          )
                        }
                      >
                        <XCircle className="mr-1.5 h-4 w-4" />{" "}{t("Reject")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Paid Orders */}
          <section className="mt-10">
            <h2 className="text-xl font-bold">
              {t("Recent Orders ({0})", dashboard?.recent_orders.length ?? 0)}
            </h2>
            {!dashboard || dashboard.recent_orders.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">
                {t("No paid orders recorded yet.")}
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-card">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-surface text-xs text-muted">
                    <tr>
                      <th className="px-4 py-3">{t("Order ID")}</th>
                      <th className="px-4 py-3">{t("Courses")}</th>
                      <th className="px-4 py-3">{t("Status")}</th>
                      <th className="px-4 py-3 text-right">{t("Amount")}</th>
                      <th className="px-4 py-3 text-right">{t("Date")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {dashboard.recent_orders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="px-4 py-3 font-mono text-xs text-muted">
                          {ord.id.slice(0, 8)}...
                        </td>
                        <td className="px-4 py-3">
                          {ord.items.map((it) => (
                            <div key={it.id} className="text-xs font-semibold">
                              {it.course_title}{" "}
                              {it.coupon_code ? (
                                <span className="font-mono text-brand-ink">
                                  {t("({0} • {1}% split)", it.coupon_code, it.instructor_share_pct)}
                                </span>
                              ) : null}
                            </div>
                          ))}
                        </td>
                        <td className="px-4 py-3">
                          <OrderStatusBadge status={ord.status} />
                        </td>
                        <td className="px-4 py-3 text-right font-bold">
                          {formatPrice(ord.total_amount)}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-muted">
                          {new Date(ord.created_at).toLocaleDateString(locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : activeTab === "refunds" ? (
        <RefundQueue
          refunds={refunds}
          onReviewed={(message) => {
            setErrorMsg(null);
            setStatusMsg(message);
            void loadAdminData();
          }}
        />
      ) : (
        <div className="mt-8 space-y-10">
          {/* 1. Instructor Category Requests Queue */}
          <section>
            <h2 className="text-xl font-bold">
              {t("Instructor Category Requests ({0} pending)", pendingCatReqs.length)}
            </h2>
            {pendingCatReqs.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-line bg-surface p-6 text-center text-sm text-muted">
                {t("No pending category requests from instructors right now.")}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {pendingCatReqs.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-card p-5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="warning">{t("CATEGORY REQUEST")}</Badge>
                        <span className="text-xs text-muted">
                          {req.parent_name ? t("Subcategory under \"{0}\"", req.parent_name) : t("New Top-Level Parent Category")}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-lg font-bold">
                        {req.parent_name ? `${req.parent_name} › ${req.name}` : req.name}
                      </h3>
                      <p className="mt-1 text-xs text-muted">
                        {t("Requested by")}{" "}
                        <strong>{req.instructor?.full_name ?? t("Instructor")}</strong>
                        {req.reason ? ` — "${req.reason}"` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        disabled={busyId === req.id}
                        onClick={() =>
                          void handleReviewCategoryRequest(req.id, "APPROVE")
                        }
                      >
                        <CheckCircle className="mr-1.5 h-4 w-4" />{" "}{t("Approve & Create")}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busyId === req.id}
                        onClick={() =>
                          void handleReviewCategoryRequest(req.id, "REJECT")
                        }
                      >
                        <XCircle className="mr-1.5 h-4 w-4" />{" "}{t("Decline")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2. Create Category + Live Category Tree */}
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-line bg-card p-5">
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <FolderPlus className="h-5 w-5 text-brand-ink" />
                  {t("Create Category or Subcategory")}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  {t("Add a new top-level navbar category or a subcategory under an existing parent.")}
                </p>
                <form onSubmit={handleCreateCategory} className="mt-4 space-y-3">
                  <div>
                    <label className="mb-1 block text-sm font-semibold">
                      {t("Placement")}
                    </label>
                    <select
                      value={newCatParentId}
                      onChange={(e) => setNewCatParentId(e.target.value)}
                      className="h-11 w-full rounded-xl border border-field bg-card px-3 text-sm"
                    >
                      <option value="">{t("Top-Level Parent Category")}</option>
                      {categories.map((parent) => (
                        <option key={parent.id} value={parent.id}>
                          {t("Subcategory under: {0}", parent.name)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold">
                      {t("Category Name")}
                    </label>
                    <Input
                      required
                      minLength={2}
                      maxLength={120}
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder={t("e.g. Cybersecurity or Flutter & Dart")}
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={creatingCat}>
                    {creatingCat ? t("Creating...") : t("Create Category")}
                  </Button>
                </form>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-line bg-card p-5">
                <h2 className="text-lg font-bold">
                  {t("Catalog Category Tree ({0} top-level)", categories.length)}
                </h2>
                <div className="mt-4 space-y-3">
                  {categories.map((parent) => (
                    <div
                      key={parent.id}
                      className="rounded-xl border border-line bg-surface p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-extrabold text-ink">
                            {t(parent.name)}
                          </span>
                          <span className="ml-2 font-mono text-xs text-muted">
                            /{parent.slug}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCat({ id: parent.id, name: parent.name });
                              setRenameValue(parent.name);
                            }}
                            title={t("Rename category")}
                            className="rounded-lg border border-line bg-card p-1.5 text-ink hover:border-field"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === parent.id}
                            onClick={() =>
                              void handleDeleteCategory(parent.id, parent.name)
                            }
                            title={t("Delete category (only if empty)")}
                            className="rounded-lg border border-line bg-card p-1.5 text-danger hover:border-danger/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {parent.children.length > 0 ? (
                        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
                          {parent.children.map((sub) => (
                            <li
                              key={sub.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                            >
                              <div>
                                <span className="font-semibold text-ink">
                                  {t(sub.name)}
                                </span>
                                <span className="ml-2 font-mono text-muted">
                                  /{sub.slug}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCat({ id: sub.id, name: sub.name });
                                    setRenameValue(sub.name);
                                  }}
                                  title={t("Rename subcategory")}
                                  className="p-1 text-muted hover:text-ink"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === sub.id}
                                  onClick={() =>
                                    void handleDeleteCategory(sub.id, sub.name)
                                  }
                                  title={t("Delete subcategory")}
                                  className="p-1 text-muted hover:text-danger"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-xs text-muted">
                          {t("No subcategories yet.")}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Course Preview & Custom Feedback Modal */}
      <Dialog
        open={previewItem !== null}
        onClose={() => setPreviewItem(null)}
        title={previewItem ? t("Review: {0}", previewItem.title) : t("Course Preview")}
      >
        {previewItem ? (
          <div className="space-y-4 text-sm">
            <p className="text-muted">{previewItem.subtitle}</p>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface p-4 text-xs">
              <div>
                <strong>{t("Instructor:")}</strong> {previewItem.instructor.full_name}
              </div>
              <div>
                <strong>{t("Price:")}</strong> {formatPrice(previewItem.price)}
              </div>
              <div>
                <strong>{t("Sections:")}</strong> {previewItem.total_sections}
              </div>
              <div>
                <strong>{t("Lectures:")}</strong> {previewItem.total_lectures}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">
                {t("Reviewer Feedback")}
              </label>
              <Input
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder={t("Optional approval note or required rejection feedback...")}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="destructive"
                disabled={busyId === previewItem.id}
                onClick={() =>
                  void handleReview(
                    previewItem.id,
                    "REJECT",
                    feedback || "Needs revisions before publishing."
                  )
                }
              >
                {t("Reject to Draft")}
              </Button>
              <Button
                disabled={busyId === previewItem.id}
                onClick={() =>
                  void handleReview(previewItem.id, "APPROVE", feedback)
                }
              >
                {t("Approve & Publish")}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Rename Category Modal */}
      <Dialog
        open={editingCat !== null}
        onClose={() => setEditingCat(null)}
        title={editingCat ? t("Rename \"{0}\"", editingCat.name) : t("Rename Category")}
      >
        <form onSubmit={handleRenameCategory} className="space-y-4 text-sm">
          <div>
            <label className="mb-1 block text-sm font-semibold">
              {t("New Category Name")}
            </label>
            <Input
              required
              minLength={2}
              maxLength={120}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingCat(null)}
            >
              {t("Cancel")}
            </Button>
            <Button type="submit">{t("Save Name")}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
