"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  DollarSign,
  Film,
  FolderPlus,
  Pencil,
  Plus,
  Send,
  Trash2,
  UploadCloud,
  Users,
} from "lucide-react";
import { EditCourseDialog } from "@/components/instructor/EditCourseDialog";
import { EditLectureDialog } from "@/components/instructor/EditLectureDialog";
import {
  buildQuizPayload,
  emptyQuizDraft,
  QuizEditor,
} from "@/components/instructor/QuizEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError, apiRequest, uploadLectureVideo } from "@/lib/api";
import type {
  CategoryNode,
  CategoryProposalItem,
  CourseDetail,
  CourseLevel,
  CourseListItem,
  Lecture,
  LectureContentType,
  Section,
} from "@/lib/types";
import { formatPrice, courseStatusLabel, requestStatusLabel } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

export default function InstructorStudioPage() {
  const { t } = useI18n();
  const { user, loading: authLoading } = useAuth();

  const [courses, setCourses] = useState<CourseListItem[]>([]);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<CourseDetail | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create draft form
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("49.99");
  const [level, setLevel] = useState<CourseLevel>("INT");
  const [creating, setCreating] = useState(false);

  // Section & Lecture builder
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [activeSectionId, setActiveSectionId] = useState("");
  const [lecTitle, setLecTitle] = useState("");
  const [lecType, setLecType] = useState<LectureContentType>("VID");
  const [lecArticle, setLecArticle] = useState("");
  const [lecPreview, setLecPreview] = useState(true);
  const [quizDraft, setQuizDraft] = useState(emptyQuizDraft);

  // Edit dialogs
  const [editingCourse, setEditingCourse] = useState(false);
  const [editingLecture, setEditingLecture] = useState<Lecture | null>(null);

  // Direct MinIO MP4 Upload or YouTube Video URL
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadedMediaId, setUploadedMediaId] = useState<string | null>(null);
  const [youtubeVideoUrl, setYoutubeVideoUrl] = useState("");

  // Category request modal & history
  const [categoryRequests, setCategoryRequests] = useState<CategoryProposalItem[]>([]);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [reqCatName, setReqCatName] = useState("");
  const [reqParentId, setReqParentId] = useState("");
  const [reqReason, setReqReason] = useState("");
  const [submittingCatReq, setSubmittingCatReq] = useState(false);
  const [editCourseCatId, setEditCourseCatId] = useState("");

  const loadCategories = useCallback(async () => {
    const cats = await apiRequest<CategoryNode[]>("/categories", { skipAuth: true });
    setCategories(cats);
    const firstLeaf = cats[0]?.children[0]?.id ?? cats[0]?.id ?? "";
    setCategoryId((prev) => prev || firstLeaf);
  }, []);

  const loadCourses = useCallback(async () => {
    const list = await apiRequest<CourseListItem[]>("/instructor/courses");
    setCourses(list);
  }, []);

  const loadCategoryRequests = useCallback(async () => {
    try {
      const reqs = await apiRequest<CategoryProposalItem[]>(
        "/instructor/category-requests"
      );
      setCategoryRequests(reqs);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadCategories().catch(() => {});
  }, [loadCategories]);

  useEffect(() => {
    if (user?.role === "INSTRUCTOR") {
      void loadCourses();
      void loadCategoryRequests();
    }
  }, [user, loadCourses, loadCategoryRequests]);

  const selectCourseForEditing = async (c: CourseListItem) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const detail = await apiRequest<CourseDetail>(`/instructor/courses/${c.id}`);
      setSelectedCourse(detail);
      setEditCourseCatId(detail.category_id);
      if (detail.sections.length > 0) setActiveSectionId(detail.sections[0].id);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? t(err.detail) : t("Could not load course details."));
    }
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const created = await apiRequest<CourseDetail>("/instructor/courses", {
        method: "POST",
        body: JSON.stringify({
          title,
          subtitle,
          category_id: categoryId,
          price: Number(price),
          level,
        }),
      });
      setTitle("");
      setSubtitle("");
      setSelectedCourse(created);
      setEditCourseCatId(created.category_id);
      await loadCourses();
      setStatusMsg(t("Created draft \"{0}\". Add sections & lectures below.", created.title));
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? t(err.detail) : t("Failed to create course."));
    } finally {
      setCreating(false);
    }
  };

  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !newSectionTitle.trim()) return;
    setErrorMsg(null);
    try {
      const sections = await apiRequest<Section[]>(
        `/instructor/courses/${selectedCourse.id}/sections`,
        {
          method: "POST",
          body: JSON.stringify({ title: newSectionTitle.trim() }),
        }
      );
      setSelectedCourse((prev) => (prev ? { ...prev, sections } : prev));
      setNewSectionTitle("");
      if (sections.length > 0) {
        setActiveSectionId(sections[sections.length - 1].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? t(err.detail) : t("Could not add section."));
    }
  };

  const handleMoveSection = async (index: number, delta: -1 | 1) => {
    if (!selectedCourse) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= selectedCourse.sections.length) return;
    const copy = [...selectedCourse.sections];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);

    const reorder = copy.map((sec, idx) => ({ id: sec.id, sort_order: idx + 1 }));
    const updated = await apiRequest<Section[]>(
      `/instructor/courses/${selectedCourse.id}/sections`,
      {
        method: "POST",
        body: JSON.stringify({ reorder }),
      }
    );
    setSelectedCourse((prev) => (prev ? { ...prev, sections: updated } : prev));
  };

  const handleUploadVideo = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setUploadPct(0);
    setErrorMsg(null);
    try {
      const mediaId = await uploadLectureVideo(selectedFile, setUploadPct);
      setUploadedMediaId(mediaId);
      setStatusMsg(
        t("Uploaded to MinIO & queued FFmpeg HLS transcode (media_id: {0}).", mediaId)
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? t(err.message) : t("Upload failed."));
    } finally {
      setUploading(false);
    }
  };

  const handleAddLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !activeSectionId || !lecTitle.trim()) return;
    setErrorMsg(null);

    const quiz = lecType === "QUIZ" ? buildQuizPayload(quizDraft) : null;
    if (quiz?.error) {
      setErrorMsg(t(quiz.error));
      return;
    }

    try {
      const lec = await apiRequest<Section["lectures"][number]>(
        `/instructor/sections/${activeSectionId}/lectures`,
        {
          method: "POST",
          body: JSON.stringify({
            title: lecTitle.trim(),
            content_type: lecType,
            article_content: lecType === "ART" ? lecArticle : null,
            media_id: lecType === "VID" && !youtubeVideoUrl.trim() ? uploadedMediaId : null,
            video_hls_url:
              lecType === "VID" && youtubeVideoUrl.trim()
                ? youtubeVideoUrl.trim()
                : null,
            is_free_preview: lecPreview,
          }),
        }
      );

      if (quiz) {
        await apiRequest(`/lectures/${lec.id}/quiz`, {
          method: "PUT",
          body: JSON.stringify(quiz.payload),
        });
      }

      setLecTitle("");
      setLecArticle("");
      setUploadedMediaId(null);
      setYoutubeVideoUrl("");
      setSelectedFile(null);
      setUploadPct(0);
      setQuizDraft(emptyQuizDraft());
      setSelectedCourse((prev) =>
        prev
          ? {
              ...prev,
              sections: prev.sections.map((s) =>
                s.id === activeSectionId
                  ? { ...s, lectures: [...s.lectures, lec] }
                  : s
              ),
            }
          : prev
      );
      setStatusMsg(
        lecType === "QUIZ" ? t("Quiz lecture and questions attached to section.") : t("Lecture attached to section.")
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? t(err.detail) : t("Failed to add lecture."));
    }
  };

  const handleRequestCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqCatName.trim()) return;
    setSubmittingCatReq(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest<CategoryProposalItem>("/instructor/category-requests", {
        method: "POST",
        body: JSON.stringify({
          name: reqCatName.trim(),
          parent_id: reqParentId || null,
          reason: reqReason.trim(),
        }),
      });
      setReqCatName("");
      setReqParentId("");
      setReqReason("");
      setCatModalOpen(false);
      await loadCategoryRequests();
      setStatusMsg(
        t("Category request sent to Admin! You can start drafting your course now and switch its category once approved.")
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? t(err.detail) : t("Could not submit category request.")
      );
    } finally {
      setSubmittingCatReq(false);
    }
  };

  const handleUpdateCourseCategory = async () => {
    if (!selectedCourse || !editCourseCatId || editCourseCatId === selectedCourse.category_id) {
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await apiRequest<CourseDetail>(
        `/instructor/courses/${selectedCourse.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ category_id: editCourseCatId }),
        }
      );
      setSelectedCourse(updated);
      await loadCourses();
      setStatusMsg(t("Updated course category to \"{0}\".", updated.category.name));
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? t(err.detail) : t("Could not update course category.")
      );
    }
  };

  const reloadSelectedCourse = async (message: string) => {
    if (!selectedCourse) return;
    const detail = await apiRequest<CourseDetail>(`/instructor/courses/${selectedCourse.id}`);
    setSelectedCourse(detail);
    setActiveSectionId((prev) =>
      detail.sections.some((s) => s.id === prev) ? prev : (detail.sections[0]?.id ?? "")
    );
    setStatusMsg(message);
  };

  const runEdit = async (action: () => Promise<void>) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await action();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? t(err.detail) : t("The change could not be saved."));
    }
  };

  const handleDeleteCourse = () => {
    if (!selectedCourse) return;
    const { id, title: courseTitle } = selectedCourse;
    if (!window.confirm(t("Delete \"{0}\" and all its lectures? This cannot be undone.", courseTitle))) {
      return;
    }
    void runEdit(async () => {
      await apiRequest(`/instructor/courses/${id}`, { method: "DELETE" });
      setSelectedCourse(null);
      await loadCourses();
      setStatusMsg(t("Deleted \"{0}\".", courseTitle));
    });
  };

  const handleRenameSection = (sec: Section) => {
    const next = window.prompt(t("Section title"), sec.title)?.trim();
    if (!next || next === sec.title) return;
    void runEdit(async () => {
      await apiRequest(`/instructor/sections/${sec.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: next }),
      });
      await reloadSelectedCourse(t("Section renamed."));
    });
  };

  const handleDeleteSection = (sec: Section) => {
    if (
      !window.confirm(
        t("Delete section \"{0}\" and its {1} lecture(s)? This cannot be undone.", sec.title, sec.lectures.length)
      )
    ) {
      return;
    }
    void runEdit(async () => {
      await apiRequest(`/instructor/sections/${sec.id}`, { method: "DELETE" });
      await reloadSelectedCourse(t("Section deleted."));
    });
  };

  const handleDeleteLecture = (lec: Lecture) => {
    if (!window.confirm(t("Delete lecture \"{0}\"? This cannot be undone.", lec.title))) return;
    void runEdit(async () => {
      await apiRequest(`/instructor/lectures/${lec.id}`, { method: "DELETE" });
      await reloadSelectedCourse(t("Lecture deleted."));
    });
  };

  const handleSubmitForReview = async () => {
    if (!selectedCourse) return;
    setErrorMsg(null);
    try {
      const updated = await apiRequest<CourseDetail>(
        `/instructor/courses/${selectedCourse.id}/submit`,
        { method: "POST", body: JSON.stringify({}) }
      );
      setSelectedCourse(updated);
      await loadCourses();
      setStatusMsg(t("Course submitted to Admin Moderation queue (status: REV)!"));
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? t(err.detail) : t("Submission failed."));
    }
  };

  if (authLoading) {
    return <div className="udemy-container py-16 text-sm">{t("Loading...")}</div>;
  }

  if (!user || user.role !== "INSTRUCTOR") {
    return (
      <div className="udemy-container py-20 text-center">
        <h1 className="text-2xl font-bold">{t("Instructor Access Required")}</h1>
        <p className="mt-2 text-sm text-muted">
          {t("Sign in with an Instructor account (e.g. instructor1@udemy-clone.local) to access the studio.")}
        </p>
        <Link href="/login" className="mt-5 inline-block">
          <Button>{t("Log in as Instructor")}</Button>
        </Link>
      </div>
    );
  }

  const totalStudents = courses.reduce((acc, c) => acc + c.total_students, 0);
  const estGross = courses.reduce((acc, c) => acc + c.total_students * c.price, 0);

  return (
    <div className="udemy-container py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="text-3xl font-extrabold">{t("Instructor Studio")}</h1>
          <p className="mt-1 text-sm text-muted">
            {t("Create courses, upload adaptive HLS lectures directly to MinIO, and submit for admin review.")}
          </p>
        </div>
      </div>

      {/* Revenue Split KPI Cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-muted">
              <span>{t("Published & Draft Courses")}</span>
              <Film className="h-4 w-4 text-brand-ink" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">{courses.length}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-muted">
              <span>{t("Total Enrolled Students")}</span>
              <Users className="h-4 w-4 text-brand-ink" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">{totalStudents.toLocaleString()}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-muted">
              <span>{t("Est. Organic Share (37%)")}</span>
              <DollarSign className="h-4 w-4 text-success" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">{formatPrice(estGross * 0.37)}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-muted">
              <span>{t("Referral Coupon Share (97%)")}</span>
              <DollarSign className="h-4 w-4 text-brand-ink" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">97.0%</p>
            <p className="text-xs text-muted">{t("Code: INSTRUCTOR97")}</p>
          </CardContent>
        </Card>
      </div>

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

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Left: Course List + Create Draft */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-2xl border border-line bg-card p-5">
            <h2 className="text-lg font-bold">{t("Create New Draft Course")}</h2>
            <form onSubmit={handleCreateDraft} className="mt-4 space-y-3">
              <Input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("Course title (e.g. Go Distributed Tracing)")}
              />
              <Input
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder={t("Short subtitle")}
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="h-11 rounded-xl border border-field bg-card px-2 text-xs font-semibold"
                >
                  {categories.map((p) => (
                    <optgroup key={p.id} label={t(p.name)}>
                      <option value={p.id}>{t("{0} (General)", p.name)}</option>
                      {p.children.map((c) => (
                        <option key={c.id} value={c.id}>
                          {t(c.name)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as CourseLevel)}
                  className="h-11 rounded-xl border border-field bg-card px-2 text-xs font-semibold"
                >
                  <option value="BEG">{t("Beginner")}</option>
                  <option value="INT">{t("Intermediate")}</option>
                  <option value="ADV">{t("Expert")}</option>
                </select>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted">
                  {t("Don't see a matching category?")}
                </span>
                <button
                  type="button"
                  onClick={() => setCatModalOpen(true)}
                  className="inline-flex items-center gap-1 font-bold text-brand-ink hover:underline"
                >
                  <FolderPlus className="h-3.5 w-3.5" />{" "}{t("Request new category")}
                </button>
              </div>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder={t("Price USD")}
              />
              <Button type="submit" className="w-full" disabled={creating}>
                <Plus className="mr-1.5 h-4 w-4" />
                {creating ? t("Creating...") : t("Create Draft Course")}
              </Button>
            </form>
          </div>

          <div className="rounded-2xl border border-line bg-card p-5">
            <h2 className="text-lg font-bold">{t("My Courses")}</h2>
            <ul className="mt-4 divide-y divide-line">
              {courses.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-bold">{c.title}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <Badge
                        variant={
                          c.status === "PUB"
                            ? "success"
                            : c.status === "REV"
                              ? "warning"
                              : "outline"
                        }
                      >
                        {t(courseStatusLabel(c.status))}
                      </Badge>
                      <span className="text-xs text-muted">
                        {formatPrice(c.price)}
                      </span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void selectCourseForEditing(c)}
                  >
                    {t("Manage")}
                  </Button>
                </li>
              ))}
            </ul>
          </div>

          {categoryRequests.length > 0 ? (
            <div className="rounded-2xl border border-line bg-card p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold">{t("My Category Requests")}</h2>
                <button
                  type="button"
                  onClick={() => {
                    void loadCategories();
                    void loadCategoryRequests();
                  }}
                  className="text-xs font-bold text-brand-ink hover:underline"
                >
                  {t("Refresh")}
                </button>
              </div>
              <ul className="mt-3 divide-y divide-line text-xs">
                {categoryRequests.map((req) => (
                  <li key={req.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink">
                        {req.parent_name ? `${req.parent_name} › ${req.name}` : req.name}
                      </span>
                      <Badge
                        variant={
                          req.status === "APPROVED"
                            ? "success"
                            : req.status === "PENDING"
                              ? "warning"
                              : "outline"
                        }
                      >
                        {t(requestStatusLabel(req.status))}
                      </Badge>
                    </div>
                    {req.admin_note ? (
                      <p className="mt-1 text-muted">
                        {t("Admin note: {0}", req.admin_note)}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* Right: Curriculum & MinIO Video Uploader */}
        <div className="lg:col-span-7">
          {!selectedCourse ? (
            <div className="rounded-2xl border border-line bg-surface p-12 text-center text-sm text-muted">
              {t("Select a course or create a new draft to build sections, upload MP4 lectures to MinIO, and submit for admin review.")}
            </div>
          ) : (
            <div className="space-y-6 rounded-2xl border border-line bg-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold">{selectedCourse.title}</h2>
                    <Badge
                      variant={
                        selectedCourse.status === "PUB"
                          ? "success"
                          : selectedCourse.status === "REV"
                            ? "warning"
                            : "outline"
                      }
                    >
                      {t(courseStatusLabel(selectedCourse.status))}
                    </Badge>
                  </div>
                  {selectedCourse.review_feedback ? (
                    <p className="mt-1 text-xs text-warning">
                      {t("Admin feedback: {0}", selectedCourse.review_feedback)}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setEditingCourse(true)}>
                    <Pencil className="mr-1.5 h-4 w-4" />{" "}{t("Edit Course")}
                  </Button>
                  <Button variant="outline" onClick={handleDeleteCourse}>
                    <Trash2 className="mr-1.5 h-4 w-4" />{" "}{t("Delete Course")}
                  </Button>
                  {selectedCourse.status === "DRAFT" ? (
                    <Button onClick={() => void handleSubmitForReview()}>
                      <Send className="mr-1.5 h-4 w-4" />{" "}{t("Submit for Review")}
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Course Category Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3 text-xs">
                <span className="font-bold text-ink">
                  {t("Course Category:")}
                </span>
                <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                  <select
                    value={editCourseCatId}
                    onChange={(e) => setEditCourseCatId(e.target.value)}
                    className="h-9 rounded-xl border border-field bg-card px-2 text-xs font-semibold"
                  >
                    {categories.map((p) => (
                      <optgroup key={p.id} label={t(p.name)}>
                        <option value={p.id}>{t("{0} (General)", p.name)}</option>
                        {p.children.map((c) => (
                          <option key={c.id} value={c.id}>
                            {t(c.name)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={editCourseCatId === selectedCourse.category_id}
                    onClick={() => void handleUpdateCourseCategory()}
                  >
                    {t("Update Category")}
                  </Button>
                </div>
              </div>

              {/* Section Builder */}
              <div>
                <h3 className="text-sm font-bold text-muted">
                  {t("Sections ({0})", selectedCourse.sections.length)}
                </h3>
                <form onSubmit={handleAddSection} className="mt-2 flex gap-2">
                  <Input
                    value={newSectionTitle}
                    onChange={(e) => setNewSectionTitle(e.target.value)}
                    placeholder={t("New section title")}
                  />
                  <Button type="submit" variant="secondary">
                    {t("Add Section")}
                  </Button>
                </form>

                <div className="mt-4 space-y-3">
                  {selectedCourse.sections.map((sec, idx) => (
                    <div
                      key={sec.id}
                      className="rounded-xl border border-line bg-surface p-3"
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setActiveSectionId(sec.id)}
                          className={`text-left text-sm font-bold ${
                            activeSectionId === sec.id
                              ? "text-brand-ink underline"
                              : "text-ink"
                          }`}
                        >
                          {t("{0}. {1} ({2} lectures)", idx + 1, sec.title, sec.lectures.length)}
                        </button>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => void handleMoveSection(idx, -1)}
                            className="rounded-lg border border-line bg-card p-1"
                            title={t("Move up")}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleMoveSection(idx, 1)}
                            className="rounded-lg border border-line bg-card p-1"
                            title={t("Move down")}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRenameSection(sec)}
                            className="rounded-lg border border-line bg-card p-1"
                            title={t("Rename section")}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSection(sec)}
                            className="rounded-lg border border-line bg-card p-1 text-danger"
                            title={t("Delete section")}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      {sec.lectures.length > 0 ? (
                        <ul className="mt-2 space-y-1 pl-4 text-xs text-muted">
                          {sec.lectures.map((l) => (
                            <li key={l.id} className="flex items-center justify-between gap-2">
                              <span>
                                • [{l.content_type}] {l.title}
                                {l.media_id ? t(" (media: {0}...)", l.media_id.slice(0, 8)) : ""}
                              </span>
                              <span className="flex shrink-0 gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingLecture(l)}
                                  className="rounded-lg border border-line bg-card p-1 text-ink"
                                  title={t("Edit lecture")}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLecture(l)}
                                  className="rounded-lg border border-line bg-card p-1 text-danger"
                                  title={t("Delete lecture")}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>

              {/* Direct-to-MinIO Video Uploader + Lecture Attachment */}
              {selectedCourse.sections.length > 0 ? (
                <div className="border-t border-line pt-5">
                  <h3 className="text-sm font-bold text-muted">
                    {t("Add Lecture to Selected Section")}
                  </h3>

                  <div className="mt-3 space-y-3 rounded-xl border border-dashed border-line bg-surface p-4">
                    <p className="flex items-center gap-2 text-xs font-bold">
                      <UploadCloud className="h-4 w-4 text-brand-ink" />
                      {t("Video Source: Upload MP4 to MinIO (HLS) OR Paste YouTube URL")}
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="file"
                        accept="video/mp4,video/*"
                        onChange={(e) =>
                          setSelectedFile(e.target.files?.[0] ?? null)
                        }
                        className="max-w-full text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-xl file:border-0 file:bg-brand-soft file:px-3.5 file:py-2 file:text-xs file:font-bold file:text-brand-ink hover:file:bg-hover"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={!selectedFile || uploading}
                        onClick={() => void handleUploadVideo()}
                      >
                        {uploading ? t("Uploading {0}%", uploadPct) : t("Upload to MinIO")}
                      </Button>
                    </div>
                    {uploading || uploadPct > 0 ? <Progress value={uploadPct} /> : null}
                    {uploadedMediaId ? (
                      <p className="flex items-center gap-1.5 font-mono text-xs text-success">
                        <CheckCircle2 className="h-4 w-4" />
                        {t("Ready to attach media_id: {0}", uploadedMediaId)}
                      </p>
                    ) : null}
                    <div className="pt-1">
                      <Input
                        value={youtubeVideoUrl}
                        onChange={(e) => setYoutubeVideoUrl(e.target.value)}
                        placeholder={t("Or paste a YouTube URL (e.g. https://www.youtube.com/watch?v=...)")}
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>

                  <form onSubmit={handleAddLecture} className="mt-4 space-y-3">
                    <select
                      value={activeSectionId}
                      onChange={(e) => setActiveSectionId(e.target.value)}
                      className="h-11 w-full rounded-xl border border-field bg-card px-3 text-sm"
                    >
                      {selectedCourse.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {t("Section: {0}", s.title)}
                        </option>
                      ))}
                    </select>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Input
                        required
                        className="sm:col-span-2"
                        value={lecTitle}
                        onChange={(e) => setLecTitle(e.target.value)}
                        placeholder={t("Lecture title")}
                      />
                      <select
                        value={lecType}
                        onChange={(e) =>
                          setLecType(e.target.value as LectureContentType)
                        }
                        className="h-11 rounded-xl border border-field bg-card px-2 text-sm font-semibold"
                      >
                        <option value="VID">{t("Video (VID)")}</option>
                        <option value="ART">{t("Article (ART)")}</option>
                        <option value="QUIZ">{t("Quiz (QUIZ)")}</option>
                      </select>
                    </div>

                    {lecType === "ART" ? (
                      <textarea
                        rows={3}
                        value={lecArticle}
                        onChange={(e) => setLecArticle(e.target.value)}
                        placeholder={t("Markdown or plain text article content...")}
                        className="w-full rounded-xl border border-field bg-card p-3 text-sm text-ink placeholder:text-muted focus:border-brand-ink"
                      />
                    ) : null}

                    {lecType === "QUIZ" ? (
                      <QuizEditor draft={quizDraft} onChange={setQuizDraft} />
                    ) : null}

                    <label className="flex items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={lecPreview}
                        onChange={(e) => setLecPreview(e.target.checked)}
                      />
                      {t("Allow Free Preview")}
                    </label>

                    <Button type="submit" variant="secondary">
                      {t("Attach Lecture")}
                    </Button>
                  </form>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {editingCourse && selectedCourse ? (
        <EditCourseDialog
          key={selectedCourse.id}
          course={selectedCourse}
          onClose={() => setEditingCourse(false)}
          onSaved={(updated) => {
            setEditingCourse(false);
            setSelectedCourse(updated);
            setStatusMsg(t("Course details saved."));
            void loadCourses();
          }}
        />
      ) : null}

      {editingLecture ? (
        <EditLectureDialog
          key={editingLecture.id}
          lecture={editingLecture}
          onClose={() => setEditingLecture(null)}
          onSaved={() => {
            setEditingLecture(null);
            void runEdit(() => reloadSelectedCourse(t("Lecture saved.")));
          }}
        />
      ) : null}

      {/* Request New Category Modal */}
      <Dialog
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={t("Request a New Course Category")}
      >
        <form onSubmit={handleRequestCategory} className="space-y-4 text-sm">
          <p className="text-xs text-muted">
            {t("Propose a new top-level category or subcategory. Once an Admin approves it in 1 click, it immediately appears in the catalog and you can assign your course to it.")}
          </p>
          <div>
            <label className="mb-1 block text-sm font-semibold">
              {t("Placement")}
            </label>
            <select
              value={reqParentId}
              onChange={(e) => setReqParentId(e.target.value)}
              className="h-11 w-full rounded-xl border border-field bg-card px-3 text-sm"
            >
              <option value="">{t("New Top-Level Parent Category")}</option>
              {categories.map((p) => (
                <option key={p.id} value={p.id}>
                  {t("Subcategory under: {0}", p.name)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold">
              {t("Proposed Category Name")}
            </label>
            <Input
              required
              minLength={2}
              maxLength={120}
              value={reqCatName}
              onChange={(e) => setReqCatName(e.target.value)}
              placeholder={t("e.g. Cybersecurity or Mobile Flutter")}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold">
              {t("Note for Admin (Optional)")}
            </label>
            <Input
              maxLength={500}
              value={reqReason}
              onChange={(e) => setReqReason(e.target.value)}
              placeholder={t("What courses will fit in this category?")}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCatModalOpen(false)}
            >
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={submittingCatReq}>
              {submittingCatReq ? t("Submitting...") : t("Submit Request")}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
