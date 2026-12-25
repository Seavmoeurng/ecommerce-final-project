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
      setErrorMsg((err as Error).message);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="group flex h-full flex-col justify-between rounded-2xl border border-[#D1D7DC] bg-white p-3.5 shadow-sm transition-all duration-200 hover:border-[#B4BCC4] hover:shadow-md">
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
            aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
            title={wishlisted ? "Saved in wishlist" : "Save to wishlist"}
            className="absolute right-2.5 top-2.5 z-10 flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-[#6D28D9] bg-white text-[#6D28D9] shadow-sm transition-transform duration-150 hover:scale-105 hover:bg-[#F5F3FF]"
          >
            <Heart
              className={`h-4 w-4 ${
                wishlisted ? "fill-[#6D28D9] text-[#6D28D9]" : "text-[#6D28D9]"
              }`}
            />
          </button>
        </div>

        {/* Course Title & Instructor */}
        <Link href={`/courses/${course.slug}`} className="mt-3.5 block">
          <h3 className="line-clamp-3 text-[17px] font-extrabold leading-snug tracking-tight text-[#1C1D1F] transition-colors group-hover:text-[#6D28D9]">
            {course.title}
          </h3>
          <p className="mt-1.5 truncate text-xs text-[#6A6F73]">
            {course.category?.name
              ? `${course.category.name} , ${course.instructor_name ?? "Expert Instructor"}`
              : (course.instructor_name ?? "Expert Instructor")}
          </p>
        </Link>

        {/* Pill Row 1: Trending now / Bestseller + Course */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {isTrending ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#FDE2E1] px-2 py-1 text-xs font-bold text-[#8C1D18]">
              <TrendingUp className="h-3.5 w-3.5 stroke-[2.25]" />
              <span>Trending now</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#C2E9EB] px-2 py-1 text-xs font-bold text-[#0D5257]">
              <Award className="h-3.5 w-3.5 stroke-[2.25]" />
              <span>Bestseller</span>
            </span>
          )}
          <span className="inline-flex items-center rounded-md border border-[#D1D7DC] bg-white px-2 py-1 text-xs font-medium text-[#6A6F73]">
            Course
          </span>
        </div>

        {/* Pill Row 2: Star Rating + Ratings Count */}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md border border-[#D1D7DC] bg-white px-2 py-0.5 text-xs font-semibold text-[#1C1D1F]">
            <Star className="h-3.5 w-3.5 fill-[#B4690E] text-[#B4690E]" />
            <span>{course.avg_rating.toFixed(1)}</span>
          </span>
          <span className="inline-flex items-center rounded-md border border-[#D1D7DC] bg-white px-2 py-0.5 text-xs font-medium text-[#6A6F73]">
            {course.total_students.toLocaleString()} ratings
          </span>
        </div>
      </div>

      {/* Bottom Row: Stacked Price on Left + Rounded Purple Outline Add to cart Button */}
      <div className="mt-4 pt-1">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-lg font-extrabold leading-tight text-[#1C1D1F]">
              {formatPrice(course.price)}
            </p>
            <p className="mt-0.5 text-sm text-[#6A6F73] line-through">
              {formatPrice(listPrice)}
            </p>
          </div>

          <button
            type="button"
            disabled={adding}
            onClick={(e) => void handleCartAction(e)}
            className={`shrink-0 rounded-lg border-[1.5px] px-4 py-2 text-sm font-bold transition-colors disabled:opacity-60 ${
              inCart
                ? "border-[#6D28D9] bg-[#F5F3FF] text-[#6D28D9] hover:bg-[#EDE9FE]"
                : "border-[#6D28D9] bg-white text-[#6D28D9] hover:bg-[#F5F3FF]"
            }`}
          >
            {inCart ? "Go to cart" : adding ? "Adding..." : "Add to cart"}
          </button>
        </div>

        {errorMsg ? (
          <p className="mt-1.5 text-right text-[11px] font-semibold text-red-600">
            {errorMsg}
          </p>
        ) : null}
      </div>
    </div>
  );
}
