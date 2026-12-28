"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError, apiRequest } from "@/lib/api";
import type { CourseDetail, CourseLevel } from "@/lib/types";
import { useI18n } from "@/contexts/LanguageContext";

/** Mount with a `key` per course: the form is filled in once from `course`. */
export function EditCourseDialog({
  course,
  onClose,
  onSaved,
}: {
  course: CourseDetail;
  onClose: () => void;
  onSaved: (course: CourseDetail) => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState(course.title);
  const [subtitle, setSubtitle] = useState(course.subtitle);
  const [description, setDescription] = useState(course.description);
  const [language, setLanguage] = useState(course.language);
  const [price, setPrice] = useState(String(course.price));
  const [level, setLevel] = useState<CourseLevel>(course.level);
  const [thumbnailUrl, setThumbnailUrl] = useState(course.thumbnail_url ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiRequest<CourseDetail>(`/instructor/courses/${course.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: title.trim(),
            subtitle: subtitle.trim(),
            description,
            language: language.trim(),
            price: Number(price),
            level,
            thumbnail_url: thumbnailUrl.trim() || null,
          }),
        })
      );
    } catch (err) {
      setError(err instanceof ApiError ? t(err.detail) : t("Could not save the course."));
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={t("Edit Course")}>
      <form onSubmit={handleSubmit} className="space-y-4 text-sm">
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">{t("Title")}</span>
          <Input required minLength={3} maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">{t("Subtitle")}</span>
          <Input maxLength={500} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">{t("Description")}</span>
          <textarea
            rows={5}
            maxLength={20000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-field bg-card p-3 text-sm text-ink placeholder:text-muted focus:border-brand-ink"
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">{t("Price (USD)")}</span>
            <Input
              required
              type="number"
              min="0"
              max="99999.99"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">{t("Level")}</span>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as CourseLevel)}
              className="h-11 w-full rounded-xl border border-field bg-card px-2 text-sm"
            >
              <option value="BEG">{t("Beginner")}</option>
              <option value="INT">{t("Intermediate")}</option>
              <option value="ADV">{t("Expert")}</option>
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">{t("Language")}</span>
            <Input required minLength={2} maxLength={64} value={language} onChange={(e) => setLanguage(e.target.value)} />
          </label>
        </div>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">{t("Image URL (optional)")}</span>
          <Input type="url" maxLength={512} value={thumbnailUrl} onChange={(e) => setThumbnailUrl(e.target.value)} />
        </label>

        {error ? <p className="font-semibold text-danger">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? t("Saving...") : t("Save Course")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
