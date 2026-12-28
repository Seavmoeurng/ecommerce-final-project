"use client";

import React, { useEffect, useState } from "react";
import {
  buildQuizPayload,
  emptyQuizDraft,
  QuizEditor,
  toQuizDraft,
  type QuizDraft,
} from "@/components/instructor/QuizEditor";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError, apiRequest, uploadLectureVideo } from "@/lib/api";
import type { Lecture, QuizManageResponse } from "@/lib/types";
import { useI18n } from "@/contexts/LanguageContext";

/** Mount with a `key` per lecture: the form is filled in once from `lecture`. */
export function EditLectureDialog({
  lecture,
  onClose,
  onSaved,
}: {
  lecture: Lecture;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  // For uploaded videos video_hls_url is an internal stream address, not something to edit.
  const originalUrl = lecture.media_id ? "" : (lecture.video_hls_url ?? "");
  const [title, setTitle] = useState(lecture.title);
  const [isPreview, setIsPreview] = useState(lecture.is_free_preview);
  const [article, setArticle] = useState(lecture.article_content ?? "");
  const [videoUrl, setVideoUrl] = useState(originalUrl);
  const [file, setFile] = useState<File | null>(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [quiz, setQuiz] = useState<QuizDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (lecture.content_type !== "QUIZ") return;
    let cancelled = false;
    apiRequest<QuizManageResponse>(`/lectures/${lecture.id}/quiz/manage`)
      .then((res) => {
        if (!cancelled) setQuiz(toQuizDraft(res));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setQuiz(emptyQuizDraft());
        else setError(t("The quiz questions could not be loaded. Close this window and try again."));
      });
    return () => {
      cancelled = true;
    };
  }, [lecture]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const quizResult = quiz ? buildQuizPayload(quiz) : null;
    if (quizResult?.error) {
      setError(t(quizResult.error));
      return;
    }

    setSaving(true);
    try {
      const updates: Record<string, unknown> = {
        title: title.trim(),
        is_free_preview: isPreview,
      };
      if (lecture.content_type === "ART") updates.article_content = article;
      if (lecture.content_type === "VID") {
        if (file) {
          updates.media_id = await uploadLectureVideo(file, setUploadPct);
        } else if (videoUrl.trim() && videoUrl.trim() !== originalUrl) {
          updates.video_hls_url = videoUrl.trim();
        }
      }
      if (quizResult) {
        await apiRequest(`/lectures/${lecture.id}/quiz`, {
          method: "PUT",
          body: JSON.stringify(quizResult.payload),
        });
      }
      await apiRequest<Lecture>(`/instructor/lectures/${lecture.id}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      onSaved();
    } catch (err) {
      setError(
        err instanceof ApiError ? t(err.detail) : err instanceof Error ? t(err.message) : t("Could not save the lecture.")
      );
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={t("Edit Lecture")}>
      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">{t("Title")}</span>
          <Input required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>

        {lecture.content_type === "ART" ? (
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">{t("Article")}</span>
            <textarea
              rows={8}
              value={article}
              onChange={(e) => setArticle(e.target.value)}
              className="w-full rounded-xl border border-field bg-card p-3 text-sm text-ink placeholder:text-muted focus:border-brand-ink"
            />
          </label>
        ) : null}

        {lecture.content_type === "VID" ? (
          <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-xs text-muted">
              {lecture.media_id ? t("This lecture uses an uploaded video. To replace it, paste a YouTube URL or upload a new file.") : t("Change the YouTube URL, or upload a file to replace it.")}
            </p>
            <Input
              type="url"
              maxLength={1024}
              aria-label={t("YouTube URL")}
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder={t("https://www.youtube.com/watch?v=...")}
            />
            <input
              type="file"
              accept="video/mp4,video/*"
              aria-label={t("Video file")}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="max-w-full text-xs text-muted file:mr-3 file:cursor-pointer file:rounded-xl file:border-0 file:bg-brand-soft file:px-3.5 file:py-2 file:text-xs file:font-bold file:text-brand-ink hover:file:bg-hover"
            />
          </div>
        ) : null}

        {lecture.content_type === "QUIZ" ? (
          quiz ? (
            <QuizEditor draft={quiz} onChange={setQuiz} />
          ) : error ? null : (
            <p className="text-muted">{t("Loading quiz...")}</p>
          )
        ) : null}

        <label className="flex items-center gap-2 text-xs font-semibold">
          <input type="checkbox" checked={isPreview} onChange={(e) => setIsPreview(e.target.checked)} />
          {t("Allow Free Preview")}
        </label>

        {error ? <p className="font-semibold text-danger">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={saving || (lecture.content_type === "QUIZ" && !quiz)}>
            {!saving ? t("Save Lecture") : file ? t("Uploading {0}%", uploadPct) : t("Saving...")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
