"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Award,
  CheckCircle2,
  Clock,
  FileText,
  Globe,
  HelpCircle,
  Lock,
  PlayCircle,
  ShieldCheck,
  Star,
} from "lucide-react";
import { CourseThumbnail } from "@/components/CourseThumbnail";
import { HlsPlayer } from "@/components/HlsPlayer";
import { RecommendationShelf } from "@/components/RecommendationShelf";
import { AccordionItem } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { apiRequest } from "@/lib/api";
import type { CourseDetail, Lecture, PaginatedReviews } from "@/lib/types";
import { formatDuration, formatPrice, levelLabel } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

export default function CourseDetailPage() {
  const { t } = useI18n();
  const params = useParams<{ slug: string }>();
  const slug = params?.slug ?? "";
  const router = useRouter();
  const { user } = useAuth();
  const { addToCart, cart } = useCart();

  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [reviews, setReviews] = useState<PaginatedReviews | null>(null);
  const [enrolled, setEnrolled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [previewLecture, setPreviewLecture] = useState<Lecture | null>(null);
  const [previewStreamUrl, setPreviewStreamUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [cartMsg, setCartMsg] = useState<string | null>(null);
  const [busyCart, setBusyCart] = useState(false);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiRequest<CourseDetail>(`/courses/${encodeURIComponent(slug)}`, {
      skipAuth: true,
    })
      .then(async (detail) => {
        setCourse(detail);
        try {
          const rev = await apiRequest<PaginatedReviews>(
            `/courses/${detail.id}/reviews?limit=10`,
            { skipAuth: true }
          );
          setReviews(rev);
        } catch {
          // ignore
        }
        if (user) {
          try {
            const enrs = await apiRequest<{ course_id: string }[]>("/enrollments/me");
            setEnrolled(enrs.some((e) => e.course_id === detail.id));
          } catch {
            // ignore
          }
        }
      })
      .catch(() => setCourse(null))
      .finally(() => setLoading(false));
  }, [slug, user]);

  useEffect(() => {
    setPreviewStreamUrl(null);
    setPreviewLoading(false);
    if (!previewLecture || previewLecture.content_type !== "VID") return;
    if (!previewLecture.media_id) {
      // External video (YouTube): there is nothing to sign.
      setPreviewStreamUrl(previewLecture.video_hls_url);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    apiRequest<{ stream_url: string }>(
      `/media/${previewLecture.media_id}/stream-url`,
      { skipAuth: true }
    )
      .then((res) => {
        if (!cancelled) setPreviewStreamUrl(res.stream_url);
      })
      .catch(() => {
        // no stream yet: the player shows its "not available" message
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [previewLecture]);

  if (loading) {
    return (
      <div className="udemy-container py-16 text-sm text-muted">
        {t("Loading course details...")}
      </div>
    );
  }

  if (!course) {
    return (
      <div className="udemy-container py-20 text-center">
        <h1 className="text-2xl font-bold">{t("Course not found")}</h1>
        <Link href="/courses" className="mt-4 inline-block">
          <Button variant="outline">{t("Back to catalog")}</Button>
        </Link>
      </div>
    );
  }

  const inCart = cart.items.some((item) => item.course_id === course.id);

  const handleAddToCart = async () => {
    setBusyCart(true);
    setCartMsg(null);
    try {
      await addToCart(course.id);
      setCartMsg(t("Added to cart!"));
    } catch (err) {
      setCartMsg(t((err as Error).message));
    } finally {
      setBusyCart(false);
    }
  };

  const handleBuyNow = async () => {
    setBusyCart(true);
    setCartMsg(null);
    try {
      if (!inCart) {
        await addToCart(course.id);
      }
      router.push(user ? "/checkout" : "/login");
    } catch (err) {
      setCartMsg(t((err as Error).message));
    } finally {
      setBusyCart(false);
    }
  };

  return (
    <div>
      {/* Dark Hero Banner */}
      <section className="bg-night text-white">
        <div className="udemy-container grid gap-10 py-10 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-night-accent">
              <Link href="/courses" className="hover:underline">
                {t("Courses")}
              </Link>
              <span>›</span>
              <Link
                href={`/courses?category=${course.category.slug}`}
                className="hover:underline"
              >
                {t(course.category.name)}
              </Link>
            </div>

            <h1 className="mt-3 text-2xl font-extrabold leading-tight sm:text-4xl">
              {course.title}
            </h1>
            <p className="mt-3 text-base text-neutral-200 sm:text-lg">
              {course.subtitle}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              <Badge variant="bestseller">{t("Bestseller")}</Badge>
              <span className="flex items-center gap-1 font-bold text-amber-300">
                {course.avg_rating.toFixed(1)}
                <Star className="h-4 w-4 fill-amber-300" />
              </span>
              <span className="text-neutral-300">
                {t("({0} students)", course.total_students.toLocaleString())}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-5 text-xs text-neutral-300">
              <span>
                {t("Created by")}{" "}
                <strong className="text-white">{course.instructor.full_name}</strong>
              </span>
              <span className="flex items-center gap-1">
                <Globe className="h-3.5 w-3.5" /> {course.language}
              </span>
              <span>{t("Level: {0}", t(levelLabel(course.level)))}</span>
            </div>
          </div>

          {/* Sticky Purchase Card */}
          <div className="lg:col-span-4">
            <div className="overflow-hidden rounded-2xl border border-line bg-card text-ink shadow-xl lg:sticky lg:top-24">
              <CourseThumbnail
                src={course.thumbnail_url}
                title={course.title}
                className="aspect-video w-full border-b border-line"
              />
              <div className="p-6">
                <div className="text-3xl font-extrabold">
                  {formatPrice(course.price)}
                </div>

                {enrolled ? (
                  <Link href={`/learn/${course.id}`} className="mt-4 block">
                    <Button size="lg" className="w-full">
                      {t("Go to course player")}
                    </Button>
                  </Link>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    <Button
                      size="lg"
                      className="w-full"
                      disabled={busyCart || inCart}
                      onClick={() => void handleAddToCart()}
                    >
                      {inCart ? t("In Cart") : busyCart ? t("Adding...") : t("Add to cart")}
                    </Button>
                    <Button
                      size="lg"
                      variant="outline"
                      className="w-full"
                      disabled={busyCart}
                      onClick={() => void handleBuyNow()}
                    >
                      {t("Buy now")}
                    </Button>
                  </div>
                )}

                {cartMsg ? (
                  <p className="mt-2 text-center text-xs font-bold text-brand-ink">
                    {cartMsg}
                  </p>
                ) : null}

                <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted">
                  <ShieldCheck className="h-4 w-4" />
                  {t("30-Day Money-Back Guarantee")}
                </p>

                <div className="mt-5 space-y-2 border-t border-line pt-4 text-xs text-ink">
                  <p className="font-bold">{t("This course includes:")}</p>
                  <p className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-muted" />
                    {t("{0} on-demand content", formatDuration(course.total_duration_sec))}
                  </p>
                  <p className="flex items-center gap-2">
                    <PlayCircle className="h-4 w-4 text-muted" />
                    {t("{0} lectures across {1} sections", course.total_lectures, course.sections.length)}
                  </p>
                  <p className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-muted" />
                    {t("Downloadable PDF Study Guide & Lab Notes")}
                  </p>
                  <p className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-muted" />
                    {t("Verified PDF Certificate of Completion")}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Body */}
      <section className="udemy-container py-10 lg:grid lg:grid-cols-12 lg:gap-10">
        <div className="space-y-10 lg:col-span-8">
          {/* Description */}
          <div className="rounded-2xl border border-line bg-card p-6">
            <h2 className="text-xl font-bold">{t("Course Description")}</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink">
              {course.description || course.subtitle}
            </p>
          </div>

          {/* Curriculum Accordion */}
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">{t("Course content")}</h2>
              <span className="text-xs text-muted">
                {t("{0} sections • {1} lectures • {2}", course.sections.length, course.total_lectures, formatDuration(course.total_duration_sec))}
              </span>
            </div>

            <div className="overflow-hidden rounded-2xl border border-line">
              {course.sections.map((sec, idx) => (
                <AccordionItem
                  key={sec.id}
                  title={sec.title}
                  subtitle={t("{0} lectures", sec.lectures.length)}
                  defaultOpen={idx === 0}
                >
                  <ul className="divide-y divide-line">
                    {sec.lectures.map((lec) => (
                      <li
                        key={lec.id}
                        className="flex items-center justify-between gap-4 px-4 py-3 text-sm"
                      >
                        <div className="flex items-center gap-3">
                          {lec.content_type === "VID" ? (
                            <PlayCircle className="h-4 w-4 shrink-0 text-ink" />
                          ) : lec.content_type === "QUIZ" ? (
                            <HelpCircle className="h-4 w-4 shrink-0 text-brand-ink" />
                          ) : (
                            <FileText className="h-4 w-4 shrink-0 text-muted" />
                          )}
                          <span>{lec.title}</span>
                        </div>

                        <div className="flex items-center gap-3 text-xs">
                          {lec.is_free_preview ? (
                            <button
                              type="button"
                              onClick={() => setPreviewLecture(lec)}
                              className="font-bold text-brand-ink underline"
                            >
                              {t("Preview")}
                            </button>
                          ) : (
                            <Lock className="h-3.5 w-3.5 text-muted" />
                          )}
                          <span className="font-mono text-muted">
                            {formatDuration(lec.duration_sec)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </AccordionItem>
              ))}
            </div>
          </div>

          {/* Instructor Bio */}
          <div className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="text-xl font-bold">{t("Instructor")}</h2>
            <div className="mt-4 flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-night text-xl font-extrabold text-white">
                {course.instructor.full_name.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <h3 className="text-lg font-bold text-brand-ink">
                  {course.instructor.full_name}
                </h3>
                {course.instructor.headline ? (
                  <p className="text-sm text-muted">
                    {course.instructor.headline}
                  </p>
                ) : null}
                <p className="mt-2 flex items-center gap-2 text-xs text-ink">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                  {t("Verified Platform Instructor")}
                </p>
              </div>
            </div>
          </div>

          {/* 1-5 Star Review Histogram & Student Reviews */}
          <div>
            <h2 className="text-xl font-bold">{t("Student feedback")}</h2>
            <div className="mt-4 grid gap-6 rounded-2xl border border-line bg-card p-6 sm:grid-cols-12">
              <div className="flex flex-col items-center justify-center sm:col-span-4">
                <span className="text-5xl font-extrabold text-rating">
                  {(reviews?.total_reviews ? reviews.avg_rating : course.avg_rating).toFixed(1)}
                </span>
                <div className="mt-2 flex text-rating">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className="h-4 w-4 fill-rating" />
                  ))}
                </div>
                <span className="mt-1 text-xs font-bold text-rating">
                  {t("{0} verified reviews", reviews?.total_reviews ?? 0)}
                </span>
              </div>

              <div className="space-y-2 sm:col-span-8">
                {["5", "4", "3", "2", "1"].map((star) => {
                  const count = reviews?.histogram?.[star] ?? 0;
                  const pct =
                    reviews && reviews.total_reviews > 0
                      ? Math.round((count / reviews.total_reviews) * 100)
                      : 0;
                  return (
                    <div key={star} className="flex items-center gap-3 text-xs">
                      <span className="w-10 font-bold">{t("{0} star", star)}</span>
                      <div className="h-2.5 flex-1 bg-line">
                        <div
                          className="h-full bg-muted"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-10 text-right font-mono text-muted">
                        {pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {reviews && reviews.items.length > 0 ? (
              <div className="mt-4 space-y-4">
                {reviews.items.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-line bg-card p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold">{rev.user_name}</span>
                      <span className="flex items-center gap-1 text-xs font-bold text-rating">
                        {rev.rating} <Star className="h-3.5 w-3.5 fill-rating" />
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-ink">
                      {rev.comment}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <RecommendationShelf
        title={t("You may also like")}
        courseId={course.id}
        className="udemy-container mt-4 pb-10"
      />

      {/* Free Preview Modal */}
      <Dialog
        open={previewLecture !== null}
        onClose={() => {
          setPreviewLecture(null);
          setPreviewStreamUrl(null);
        }}
        title={previewLecture ? t("Course Preview: {0}", previewLecture.title) : t("Preview")}
      >
        {previewLecture ? (
          previewLecture.content_type === "VID" ? (
            previewLoading ? (
              <div className="flex aspect-video w-full items-center justify-center bg-night text-sm text-neutral-300">
                {t("Loading signed HLS stream...")}
              </div>
            ) : (
              <HlsPlayer
                key={previewLecture.id}
                src={previewStreamUrl}
                title={previewLecture.title}
              />
            )
          ) : (
            <div className="whitespace-pre-line bg-surface p-4 text-sm rounded-xl">
              {previewLecture.article_content ?? t("Free preview article content.")}
            </div>
          )
        ) : null}
      </Dialog>
    </div>
  );
}
