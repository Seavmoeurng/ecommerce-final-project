"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Award, PlayCircle, Sparkles } from "lucide-react";
import { CourseCard } from "@/components/CourseCard";
import { RecommendationShelf } from "@/components/RecommendationShelf";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import type { CategoryNode, CourseListItem, PaginatedCourses } from "@/lib/types";
import { useI18n } from "@/contexts/LanguageContext";

export default function HomePage() {
  const { t } = useI18n();
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [activeSlug, setActiveSlug] = useState<string>("all");
  const [shelfCourses, setShelfCourses] = useState<CourseListItem[]>([]);
  const [topRated, setTopRated] = useState<CourseListItem[]>([]);
  const [loadingShelf, setLoadingShelf] = useState(true);

  useEffect(() => {
    apiRequest<CategoryNode[]>("/categories", { skipAuth: true })
      .then(setCategories)
      .catch(() => {});

    apiRequest<PaginatedCourses>("/courses?sort=rating&limit=8", { skipAuth: true })
      .then((res) => setTopRated(res.items))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoadingShelf(true);
    const query =
      activeSlug === "all"
        ? "/courses?sort=popular&limit=8"
        : `/courses?category=${encodeURIComponent(activeSlug)}&sort=popular&limit=8`;

    apiRequest<PaginatedCourses>(query, { skipAuth: true })
      .then((res) => setShelfCourses(res.items))
      .catch(() => setShelfCourses([]))
      .finally(() => setLoadingShelf(false));
  }, [activeSlug]);

  const activeCategory = categories.find((c) => c.slug === activeSlug);

  return (
    <div>
      {/* Promotional Hero Banner */}
      <section className="bg-gradient-to-br from-night via-night to-[#4C1D95] text-white">
        <div className="udemy-container grid items-center gap-8 py-12 lg:grid-cols-12 lg:py-16">
          <div className="lg:col-span-7">
            <Badge variant="bestseller" className="mb-4">
              {t("NEW SEASON SALE • USE CODE WELCOME50")}
            </Badge>
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              {t("Skills that drive your engineering career forward")}
            </h1>
            <p className="mt-4 max-w-2xl text-base text-neutral-300 sm:text-lg">
              {t("Learn production microservices, Next.js, AWS architecture, Python AI, and distributed systems from top practitioners—complete with adaptive HLS streaming and verified certificates.")}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/courses">
                <Button size="lg">
                  {t("Explore all courses")}{" "}<ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link href="/register">
                <Button
                  size="lg"
                  variant="outline"
                  className="border-white bg-transparent text-white hover:bg-white hover:text-night"
                >
                  {t("Become an instructor")}
                </Button>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-night-line bg-night-raised p-6">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                <Sparkles className="h-4 w-4" />
                <span>{t("Platform Highlights")}</span>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-night-line bg-night p-4">
                  <PlayCircle className="h-5 w-5 text-night-accent" />
                  <p className="mt-2 text-sm font-bold">{t("Adaptive HLS Player")}</p>
                  <p className="mt-1 text-xs text-neutral-400">
                    {t("720p & 480p FFmpeg transcoding with resume heartbeats.")}
                  </p>
                </div>
                <div className="rounded-xl border border-night-line bg-night p-4">
                  <Award className="h-5 w-5 text-night-accent" />
                  <p className="mt-2 text-sm font-bold">{t("Verified PDF Certs")}</p>
                  <p className="mt-1 text-xs text-neutral-400">
                    {t("Instant ReportLab certificates & public verification codes.")}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Category Tabs + Curated Shelf */}
      <section className="udemy-container py-12">
        <h2 className="text-2xl font-extrabold text-ink sm:text-3xl">
          {t("A broad selection of engineering courses")}
        </h2>
        <p className="mt-2 text-base text-muted">
          {t("Choose from curated IT tracks taught by industry architects.")}
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveSlug("all")}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
              activeSlug === "all"
                ? "bg-brand text-white"
                : "bg-surface text-muted hover:bg-hover hover:text-ink"
            }`}
          >
            {t("All Featured")}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveSlug(cat.slug)}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                activeSlug === cat.slug
                  ? "bg-brand text-white"
                  : "bg-surface text-muted hover:bg-hover hover:text-ink"
              }`}
            >
              {t(cat.name)}
            </button>
          ))}
        </div>

        <div className="mt-6 rounded-3xl border border-line bg-surface p-4 sm:p-6">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-bold text-ink">
                {activeCategory ? t("Expand your career in {0}", activeCategory.name) : t("Build production systems end-to-end")}
              </h3>
              <p className="mt-1 text-sm text-muted">
                {t("Popular with learners right now.")}
              </p>
            </div>
            <Link
              href={
                activeSlug === "all"
                  ? "/courses"
                  : `/courses?category=${encodeURIComponent(activeSlug)}`
              }
            >
              <Button variant="outline" size="sm">
                {t("Explore {0}", activeCategory ? activeCategory.name : t("Catalog"))}
              </Button>
            </Link>
          </div>

          {loadingShelf ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-64 animate-pulse rounded-2xl border border-line bg-card"
                />
              ))}
            </div>
          ) : shelfCourses.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              {t("No published courses found in this category yet.")}
            </p>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {shelfCourses.map((course) => (
                <CourseCard key={course.id} course={course} />
              ))}
            </div>
          )}
        </div>
      </section>

      <RecommendationShelf title={t("Recommended for you")} className="udemy-container pb-12" />

      {/* Top Rated Horizontal Shelf */}
      <section className="udemy-container pb-10">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-2xl font-extrabold text-ink">
            {t("Learners are viewing")}
          </h2>
          <Link
            href="/courses?sort=rating"
            className="text-sm font-bold text-brand-ink hover:underline"
          >
            {t("View all top rated")}
          </Link>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {topRated.slice(0, 4).map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </div>
      </section>
    </div>
  );
}
