"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Award, Heart, Star, TrendingUp } from "lucide-react";
import { CourseThumbnail } from "@/components/CourseThumbnail";
import { useCart } from "@/contexts/CartContext";
import { useWishlist } from "@/contexts/WishlistContext";
import type { CourseListItem } from "@/lib/types";
import { formatPrice } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

function computeOriginalListPrice(price: number): number {
  if (price <= 0) return 49.99;
  return Math.max(Math.floor(price * 1.85), Math.floor(price + 30)) + 0.99;
}

export function CourseCard({
  course,
}: {
  course: CourseListItem;
  showPopover?: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const { addToCart, cart } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();

  const [adding, setAdding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const inCart = cart.items.some((item) => item.course_id === course.id);
  const wishlisted = isWishlisted(course.id);
  const isTrending = course.avg_rating >= 4.7 || course.total_students >= 2000;
  const listPrice = computeOriginalListPrice(course.price);

  const handleToggleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(course);
  };

  const handleCartAction = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (inCart) {
      router.push("/cart");
      return;
    }
    setAdding(true);
    setErrorMsg(null);
    try {
      await addToCart(course.id);
    } catch (err) {
      setErrorMsg(t((err as Error).message));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="group flex h-full flex-col justify-between rounded-2xl border border-line bg-card p-3.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-ink/50 hover:shadow-lg">
      <div>
        {/* Rounded Thumbnail + Top-Right Circular Wishlist Heart */}
        <div className="relative">
          <Link href={`/courses/${course.slug}`} className="block">
            <CourseThumbnail
              src={course.thumbnail_url}
              title={course.title}
              className="aspect-video w-full rounded-xl"
            />
          </Link>
          <button
            type="button"
            onClick={handleToggleWishlist}
            aria-label={wishlisted ? t("Remove from wishlist") : t("Add to wishlist")}
            title={wishlisted ? t("Saved in wishlist") : t("Save to wishlist")}
            className="absolute right-2.5 top-2.5 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-card text-brand-ink shadow-md transition-transform duration-150 hover:scale-105 hover:bg-brand-soft"
          >
            <Heart
              className={`h-4 w-4 ${
                wishlisted ? "fill-brand-ink text-brand-ink" : "text-brand-ink"
              }`}
            />
          </button>
        </div>

        {/* Course Title & Instructor */}
        <Link href={`/courses/${course.slug}`} className="mt-3.5 block">
          <h3 className="line-clamp-3 text-[17px] font-extrabold leading-snug tracking-tight text-ink transition-colors group-hover:text-brand-ink">
            {course.title}
          </h3>
          <p className="mt-1.5 truncate text-xs text-muted">
            {course.category?.name ? `${t(course.category.name)} · ${course.instructor_name ?? t("Expert Instructor")}` : (course.instructor_name ?? t("Expert Instructor"))}
          </p>
        </Link>

        {/* Pill Row 1: Trending now / Bestseller + Course */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {isTrending ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-1 text-xs font-bold text-danger">
              <TrendingUp className="h-3.5 w-3.5 stroke-[2.25]" />
              <span>{t("Trending now")}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success">
              <Award className="h-3.5 w-3.5 stroke-[2.25]" />
              <span>{t("Bestseller")}</span>
            </span>
          )}
          <span className="inline-flex items-center rounded-full border border-line bg-card px-2.5 py-1 text-xs font-medium text-muted">
            {t("Course")}
          </span>
        </div>

        {/* Pill Row 2: Star Rating + Ratings Count */}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-2.5 py-0.5 text-xs font-semibold text-ink">
            <Star className="h-3.5 w-3.5 fill-rating text-rating" />
            <span>{course.avg_rating.toFixed(1)}</span>
          </span>
          <span className="inline-flex items-center rounded-full border border-line bg-card px-2.5 py-0.5 text-xs font-medium text-muted">
            {t("{0} students", course.total_students.toLocaleString())}
          </span>
        </div>
      </div>

      {/* Bottom Row: Stacked Price on Left + Rounded Purple Outline Add to cart Button */}
      <div className="mt-4 pt-1">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-lg font-extrabold leading-tight text-ink">
              {formatPrice(course.price)}
            </p>
            <p className="mt-0.5 text-sm text-muted line-through">
              {formatPrice(listPrice)}
            </p>
          </div>

          <button
            type="button"
            disabled={adding}
            onClick={(e) => void handleCartAction(e)}
            className={`shrink-0 rounded-xl border px-4 py-2 text-sm font-bold transition-colors disabled:opacity-60 ${
              inCart
                ? "border-brand-ink bg-brand-soft text-brand-ink hover:bg-brand-soft"
                : "border-brand bg-brand text-white hover:bg-brand-hover"
            }`}
          >
            {inCart ? t("Go to cart") : adding ? t("Adding...") : t("Add to cart")}
          </button>
        </div>

        {errorMsg ? (
          <p className="mt-1.5 text-right text-[11px] font-semibold text-danger">
            {errorMsg}
          </p>
        ) : null}
      </div>
    </div>
  );
}
