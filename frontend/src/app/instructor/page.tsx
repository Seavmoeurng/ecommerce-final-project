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
import { formatPrice } from "@/lib/utils";

export default function InstructorStudioPage() {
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
      setErrorMsg(err instanceof ApiError ? err.detail : "Could not load course details.");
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
      setStatusMsg(`Created draft "${created.title}". Add sections & lectures below.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : "Failed to create course.");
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
      setErrorMsg(err instanceof ApiError ? err.detail : "Could not add section.");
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
        `Uploaded to MinIO & queued FFmpeg HLS transcode (media_id: ${mediaId}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed.");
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
      setErrorMsg(quiz.error);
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
        lecType === "QUIZ"
          ? "Quiz lecture and questions attached to section."
          : "Lecture attached to section."
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : "Failed to add lecture.");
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
        "Category request sent to Admin! You can start drafting your course now and switch its category once approved."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.detail : "Could not submit category request."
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
      setStatusMsg(`Updated course category to "${updated.category.name}".`);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.detail : "Could not update course category."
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
      setErrorMsg(err instanceof ApiError ? err.detail : "The change could not be saved.");
    }
  };

  const handleDeleteCourse = () => {
    if (!selectedCourse) return;
    const { id, title: courseTitle } = selectedCourse;
    if (!window.confirm(`Delete "${courseTitle}" and all its lectures? This cannot be undone.`)) {
      return;
    }
    void runEdit(async () => {
      await apiRequest(`/instructor/courses/${id}`, { method: "DELETE" });
      setSelectedCourse(null);
      await loadCourses();
      setStatusMsg(`Deleted "${courseTitle}".`);
    });
  };

  const handleRenameSection = (sec: Section) => {
    const next = window.prompt("Section title", sec.title)?.trim();
    if (!next || next === sec.title) return;
    void runEdit(async () => {
      await apiRequest(`/instructor/sections/${sec.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: next }),
      });
      await reloadSelectedCourse("Section renamed.");
    });
  };

  const handleDeleteSection = (sec: Section) => {
    if (
      !window.confirm(
        `Delete section "${sec.title}" and its ${sec.lectures.length} lecture(s)? This cannot be undone.`
      )
    ) {
      return;
    }
    void runEdit(async () => {
      await apiRequest(`/instructor/sections/${sec.id}`, { method: "DELETE" });
      await reloadSelectedCourse("Section deleted.");
    });
  };

  const handleDeleteLecture = (lec: Lecture) => {
    if (!window.confirm(`Delete lecture "${lec.title}"? This cannot be undone.`)) return;
    void runEdit(async () => {
      await apiRequest(`/instructor/lectures/${lec.id}`, { method: "DELETE" });
      await reloadSelectedCourse("Lecture deleted.");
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
      setStatusMsg("Course submitted to Admin Moderation queue (status: REV)!");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.detail : "Submission failed.");
    }
  };

  if (authLoading) {
    return <div className="udemy-container py-16 text-sm">Loading...</div>;
  }

  if (!user || user.role !== "INSTRUCTOR") {
    return (
      <div className="udemy-container py-20 text-center">
        <h1 className="text-2xl font-bold">Instructor Access Required</h1>
        <p className="mt-2 text-sm text-[var(--udemy-muted)]">
          Sign in with an Instructor account (e.g. instructor1@udemy-clone.local) to access the studio.
        </p>
        <Link href="/login" className="mt-5 inline-block">
          <Button>Log in as Instructor</Button>
        </Link>
      </div>
    );
  }

  const totalStudents = courses.reduce((acc, c) => acc + c.total_students, 0);
  const estGross = courses.reduce((acc, c) => acc + c.total_students * c.price, 0);

  return (
    <div className="udemy-container py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--udemy-border)] pb-5">
        <div>
          <h1 className="text-3xl font-extrabold">Instructor Studio</h1>
          <p className="mt-1 text-sm text-[var(--udemy-muted)]">
            Create courses, upload adaptive HLS lectures directly to MinIO, and submit for admin review.
          </p>
        </div>
      </div>

      {/* Revenue Split KPI Cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-[var(--udemy-muted)]">
              <span>Published &amp; Draft Courses</span>
              <Film className="h-4 w-4 text-[var(--udemy-purple)]" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">{courses.length}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-[var(--udemy-muted)]">
              <span>Total Enrolled Students</span>
              <Users className="h-4 w-4 text-[var(--udemy-purple)]" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">{totalStudents.toLocaleString()}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-[var(--udemy-muted)]">
              <span>Est. Organic Share (37%)</span>
              <DollarSign className="h-4 w-4 text-emerald-600" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">{formatPrice(estGross * 0.37)}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-sm text-[var(--udemy-muted)]">
              <span>Referral Coupon Share (97%)</span>
              <DollarSign className="h-4 w-4 text-[var(--udemy-purple)]" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-extrabold">97.0%</p>
            <p className="text-xs text-[var(--udemy-muted)]">Code: INSTRUCTOR97</p>
          </CardContent>
        </Card>
      </div>

      {statusMsg ? (
        <div className="mt-6 border border-emerald-300 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
          {statusMsg}
        </div>
      ) : null}
      {errorMsg ? (
        <div className="mt-6 border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-700">
          {errorMsg}
        </div>
      ) : null}

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Left: Course List + Create Draft */}
        <div className="space-y-6 lg:col-span-5">
          <div className="border border-[var(--udemy-border)] bg-white p-5">
            <h2 className="text-lg font-bold">Create New Draft Course</h2>
            <form onSubmit={handleCreateDraft} className="mt-4 space-y-3">
              <Input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Course title (e.g. Go Distributed Tracing)"
              />
              <Input
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Short subtitle"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="h-11 border border-[var(--udemy-black)] bg-white px-2 text-xs font-semibold"
                >
                  {categories.map((p) => (
                    <optgroup key={p.id} label={p.name}>
                      <option value={p.id}>{p.name} (General)</option>
                      {p.children.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as CourseLevel)}
                  className="h-11 border border-[var(--udemy-black)] bg-white px-2 text-xs font-semibold"
                >
                  <option value="BEG">Beginner</option>
                  <option value="INT">Intermediate</option>
                  <option value="ADV">Expert</option>
                </select>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--udemy-muted)]">
                  Don&apos;t see a matching category?
                </span>
                <button
                  type="button"
                  onClick={() => setCatModalOpen(true)}
                  className="inline-flex items-center gap-1 font-bold text-[var(--udemy-purple-deep)] hover:underline"
                >
                  <FolderPlus className="h-3.5 w-3.5" /> Request new category
                </button>
              </div>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Price USD"
              />
              <Button type="submit" className="w-full" disabled={creating}>
                <Plus className="mr-1.5 h-4 w-4" />
                {creating ? "Creating..." : "Create Draft Course"}
              </Button>
            </form>
          </div>

          <div className="border border-[var(--udemy-border)] bg-white p-5">
            <h2 className="text-lg font-bold">My Courses</h2>
            <ul className="mt-4 divide-y divide-[var(--udemy-border)]">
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
                        {c.status}
                      </Badge>
                      <span className="text-xs text-[var(--udemy-muted)]">
                        {formatPrice(c.price)}
                      </span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void selectCourseForEditing(c)}
                  >
                    Manage
                  </Button>
                </li>
              ))}
            </ul>
          </div>

          {categoryRequests.length > 0 ? (
            <div className="border border-[var(--udemy-border)] bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold">My Category Requests</h2>
                <button
                  type="button"
                  onClick={() => {
                    void loadCategories();
                    void loadCategoryRequests();
                  }}
                  className="text-xs font-bold text-[var(--udemy-purple-deep)] hover:underline"
                >
                  Refresh
                </button>
              </div>
              <ul className="mt-3 divide-y divide-[var(--udemy-border)] text-xs">
                {categoryRequests.map((req) => (
                  <li key={req.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--udemy-black)]">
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
                        {req.status}
                      </Badge>
                    </div>
                    {req.admin_note ? (
                      <p className="mt-1 text-[var(--udemy-muted)]">
                        Admin note: {req.admin_note}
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
            <div className="border border-[var(--udemy-border)] bg-[var(--udemy-surface)] p-12 text-center text-sm text-[var(--udemy-muted)]">
              Select a course or create a new draft to build sections, upload MP4 lectures to MinIO, and submit for admin review.
            </div>
          ) : (
            <div className="space-y-6 border border-[var(--udemy-border)] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--udemy-border)] pb-4">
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
                      {selectedCourse.status}
                    </Badge>
                  </div>
                  {selectedCourse.review_feedback ? (
                    <p className="mt-1 text-xs text-amber-800">
                      Admin feedback: {selectedCourse.review_feedback}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setEditingCourse(true)}>
                    <Pencil className="mr-1.5 h-4 w-4" /> Edit Course
                  </Button>
                  <Button variant="outline" onClick={handleDeleteCourse}>
                    <Trash2 className="mr-1.5 h-4 w-4" /> Delete Course
                  </Button>
                  {selectedCourse.status === "DRAFT" ? (
                    <Button onClick={() => void handleSubmitForReview()}>
                      <Send className="mr-1.5 h-4 w-4" /> Submit for Review
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Course Category Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--udemy-border)] bg-[var(--udemy-surface)] p-3 text-xs">
                <span className="font-bold text-[var(--udemy-black)]">
                  Course Category:
                </span>
                <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                  <select
                    value={editCourseCatId}
                    onChange={(e) => setEditCourseCatId(e.target.value)}
                    className="h-9 border border-[var(--udemy-black)] bg-white px-2 text-xs font-semibold"
                  >
                    {categories.map((p) => (
                      <optgroup key={p.id} label={p.name}>
                        <option value={p.id}>{p.name} (General)</option>
                        {p.children.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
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
                    Update Category
                  </Button>
                </div>
              </div>

              {/* Section Builder */}
              <div>
                <h3 className="text-sm font-bold uppercase text-[var(--udemy-muted)]">
                  Sections ({selectedCourse.sections.length})
                </h3>
                <form onSubmit={handleAddSection} className="mt-2 flex gap-2">
                  <Input
                    value={newSectionTitle}
                    onChange={(e) => setNewSectionTitle(e.target.value)}
                    placeholder="New section title"
                  />
                  <Button type="submit" variant="secondary">
                    Add Section
                  </Button>
                </form>

                <div className="mt-4 space-y-3">
                  {selectedCourse.sections.map((sec, idx) => (
                    <div
                      key={sec.id}
                      className="border border-[var(--udemy-border)] bg-[var(--udemy-surface)] p-3"
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setActiveSectionId(sec.id)}
                          className={`text-sm font-bold ${
                            activeSectionId === sec.id
                              ? "text-[var(--udemy-purple-deep)] underline"
                              : "text-[var(--udemy-black)]"
                          }`}
                        >
                          {idx + 1}. {sec.title} ({sec.lectures.length} lectures)
                        </button>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => void handleMoveSection(idx, -1)}
                            className="border border-[var(--udemy-border)] bg-white p-1"
                            title="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleMoveSection(idx, 1)}
                            className="border border-[var(--udemy-border)] bg-white p-1"
                            title="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRenameSection(sec)}
                            className="border border-[var(--udemy-border)] bg-white p-1"
                            title="Rename section"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSection(sec)}
                            className="border border-[var(--udemy-border)] bg-white p-1 text-red-700"
                            title="Delete section"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      {sec.lectures.length > 0 ? (
                        <ul className="mt-2 space-y-1 pl-4 text-xs text-[var(--udemy-muted)]">
                          {sec.lectures.map((l) => (
                            <li key={l.id} className="flex items-center justify-between gap-2">
                              <span>
                                • [{l.content_type}] {l.title}
                                {l.media_id ? ` (media: ${l.media_id.slice(0, 8)}...)` : ""}
                              </span>
                              <span className="flex shrink-0 gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingLecture(l)}
                                  className="border border-[var(--udemy-border)] bg-white p-1 text-[var(--udemy-black)]"
                                  title="Edit lecture"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLecture(l)}
                                  className="border border-[var(--udemy-border)] bg-white p-1 text-red-700"
                                  title="Delete lecture"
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
                <div className="border-t border-[var(--udemy-border)] pt-5">
                  <h3 className="text-sm font-bold uppercase text-[var(--udemy-muted)]">
                    Add Lecture to Selected Section
                  </h3>

                  <div className="mt-3 space-y-3 border border-dashed border-[var(--udemy-border)] bg-[var(--udemy-surface)] p-4">
                    <p className="flex items-center gap-2 text-xs font-bold">
                      <UploadCloud className="h-4 w-4 text-[var(--udemy-purple)]" />
                      Video Source: Upload MP4 to MinIO (HLS) OR Paste YouTube URL
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="file"
                        accept="video/mp4,video/*"
                        onChange={(e) =>
                          setSelectedFile(e.target.files?.[0] ?? null)
                        }
                        className="text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={!selectedFile || uploading}
                        onClick={() => void handleUploadVideo()}
                      >
                        {uploading ? `Uploading ${uploadPct}%` : "Upload to MinIO"}
                      </Button>
                    </div>
                    {uploading || uploadPct > 0 ? <Progress value={uploadPct} /> : null}
                    {uploadedMediaId ? (
                      <p className="flex items-center gap-1.5 font-mono text-xs text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" />
                        Ready to attach media_id: {uploadedMediaId}
                      </p>
                    ) : null}
                    <div className="pt-1">
                      <Input
                        value={youtubeVideoUrl}
                        onChange={(e) => setYoutubeVideoUrl(e.target.value)}
                        placeholder="Or paste a YouTube URL (e.g. https://www.youtube.com/watch?v=...)"
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>

                  <form onSubmit={handleAddLecture} className="mt-4 space-y-3">
                    <select
                      value={activeSectionId}
                      onChange={(e) => setActiveSectionId(e.target.value)}
                      className="h-11 w-full border border-[var(--udemy-black)] bg-white px-3 text-sm"
                    >
                      {selectedCourse.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          Section: {s.title}
                        </option>
                      ))}
                    </select>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Input
                        required
                        className="sm:col-span-2"
                        value={lecTitle}
                        onChange={(e) => setLecTitle(e.target.value)}
                        placeholder="Lecture title"
                      />
                      <select
                        value={lecType}
                        onChange={(e) =>
                          setLecType(e.target.value as LectureContentType)
                        }
                        className="h-11 border border-[var(--udemy-black)] bg-white px-2 text-sm font-semibold"
                      >
                        <option value="VID">Video (VID)</option>
                        <option value="ART">Article (ART)</option>
                        <option value="QUIZ">Quiz (QUIZ)</option>
                      </select>
                    </div>

                    {lecType === "ART" ? (
                      <textarea
                        rows={3}
                        value={lecArticle}
                        onChange={(e) => setLecArticle(e.target.value)}
                        placeholder="Markdown or plain text article content..."
                        className="w-full border border-[var(--udemy-black)] p-3 text-sm"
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
                      Allow Free Preview
                    </label>

                    <Button type="submit" variant="secondary">
                      Attach Lecture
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
            setStatusMsg("Course details saved.");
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
            void runEdit(() => reloadSelectedCourse("Lecture saved."));
          }}
        />
      ) : null}

      {/* Request New Category Modal */}
      <Dialog
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Request a New Course Category"
      >
        <form onSubmit={handleRequestCategory} className="space-y-4 text-sm">
          <p className="text-xs text-[var(--udemy-muted)]">
            Propose a new top-level category or subcategory. Once an Admin approves it in 1 click, it immediately appears in the catalog and you can assign your course to it.
          </p>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase">
              Placement
            </label>
            <select
              value={reqParentId}
              onChange={(e) => setReqParentId(e.target.value)}
              className="h-11 w-full border border-[var(--udemy-black)] bg-white px-3 text-sm"
            >
              <option value="">New Top-Level Parent Category</option>
              {categories.map((p) => (
                <option key={p.id} value={p.id}>
                  Subcategory under: {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase">
              Proposed Category Name
            </label>
            <Input
              required
              minLength={2}
              maxLength={120}
              value={reqCatName}
              onChange={(e) => setReqCatName(e.target.value)}
              placeholder="e.g. Cybersecurity or Mobile Flutter"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase">
              Note for Admin (Optional)
            </label>
            <Input
              maxLength={500}
              value={reqReason}
              onChange={(e) => setReqReason(e.target.value)}
              placeholder="What courses will fit in this category?"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCatModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submittingCatReq}>
              {submittingCatReq ? "Submitting..." : "Submit Request"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
