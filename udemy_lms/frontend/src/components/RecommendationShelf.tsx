"use client";

import React, { useEffect, useState } from "react";
import { CourseCard } from "@/components/CourseCard";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/lib/api";
import type { Recommendation } from "@/lib/types";
import { useI18n } from "@/contexts/LanguageContext";

function Reason({ item }: { item: Recommendation }) {
  const { t } = useI18n();
  switch (item.reason) {
    case "PURCHASE":
      return <>{t("Because you bought {0}", item.based_on_title)}</>;
    case "WISHLIST":
      return <>{t("Because you saved {0}", item.based_on_title)}</>;
    case "RELATED":
      return <>{t("Similar topic")}</>;
    default:
      return <>{t("Popular with learners")}</>;
  }
}

/** Personal suggestions, or courses related to courseId when one is given. */
export function RecommendationShelf({
  title,
  courseId,
  className,
}: {
  title: string;
  courseId?: string;
  className?: string;
}) {
  const { user, loading } = useAuth();
  const [items, setItems] = useState<Recommendation[]>([]);
  const userId = user?.id;

  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    const path = courseId ? `/courses/${courseId}/related` : "/recommendations";
    apiRequest<Recommendation[]>(`${path}?limit=4`, { skipAuth: Boolean(courseId) || !userId })
      .then((res) => {
        if (!cancelled) setItems(res);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, userId, loading]);

  if (items.length === 0) return null;

  return (
    <section className={className}>
      <h2 className="mb-5 text-2xl font-extrabold text-ink">{title}</h2>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.course.id} className="flex flex-col">
            <p className="mb-2 line-clamp-1 text-xs font-semibold text-brand-ink">
              <Reason item={item} />
            </p>
            <CourseCard course={item.course} />
          </div>
        ))}
      </div>
    </section>
  );
}
