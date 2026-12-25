"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { CourseListItem } from "@/lib/types";

const WISHLIST_STORAGE_KEY = "udemy_wishlist_courses_v1";

interface WishlistContextValue {
  items: CourseListItem[];
  wishlistCount: number;
  isWishlisted: (courseId: string) => boolean;
  toggleWishlist: (course: CourseListItem) => void;
}

const WishlistContext = createContext<WishlistContextValue | undefined>(
  undefined
);

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CourseListItem[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CourseListItem[];
        if (Array.isArray(parsed)) {
          setItems(parsed);
        }
      }
    } catch {
      // ignore corrupted storage
    }
  }, []);

  const persist = useCallback((next: CourseListItem[]) => {
    setItems(next);
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }, []);

  const isWishlisted = useCallback(
    (courseId: string) => items.some((c) => c.id === courseId),
    [items]
  );

  const toggleWishlist = useCallback(
    (course: CourseListItem) => {
      const exists = items.some((c) => c.id === course.id);
      const next = exists
        ? items.filter((c) => c.id !== course.id)
        : [course, ...items];
      persist(next);
    },
    [items, persist]
  );

  return (
    <WishlistContext.Provider
      value={{
        items,
        wishlistCount: items.length,
        isWishlisted,
        toggleWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext);
  if (!ctx) {
    throw new Error("useWishlist must be used inside WishlistProvider");
  }
  return ctx;
}
