"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/lib/api";
import type { CourseListItem } from "@/lib/types";

// Guests keep their wishlist in the browser. It moves into the account at login.
const GUEST_STORAGE_KEY = "udemy_wishlist_courses_v1";

interface WishlistContextValue {
  items: CourseListItem[];
  wishlistCount: number;
  isWishlisted: (courseId: string) => boolean;
  toggleWishlist: (course: CourseListItem) => void;
}

const WishlistContext = createContext<WishlistContextValue | undefined>(
  undefined
);

function readGuestItems(): CourseListItem[] {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(GUEST_STORAGE_KEY) ?? "[]"
    );
    return Array.isArray(parsed) ? (parsed as CourseListItem[]) : [];
  } catch {
    return [];
  }
}

function writeGuestItems(items: CourseListItem[]): void {
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;
  const [items, setItems] = useState<CourseListItem[]>([]);

  useEffect(() => {
    if (loading) return;
    if (!userId) {
      setItems(readGuestItems());
      return;
    }
    let cancelled = false;
    const load = async () => {
      const guestItems = readGuestItems();
      if (guestItems.length > 0) {
        // Courses that no longer exist are rejected by the server and simply dropped.
        await Promise.allSettled(
          guestItems.map((c) => apiRequest(`/wishlist/${c.id}`, { method: "PUT" }))
        );
      }
      const saved = await apiRequest<CourseListItem[]>("/wishlist");
      window.localStorage.removeItem(GUEST_STORAGE_KEY);
      if (!cancelled) setItems(saved);
    };
    setItems([]);
    load().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, loading]);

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
      setItems(next);

      if (!userId) {
        writeGuestItems(next);
        return;
      }
      apiRequest(`/wishlist/${course.id}`, {
        method: exists ? "DELETE" : "PUT",
      }).catch(() => {
        // Not saved: put this course back the way it was.
        setItems((prev) =>
          exists
            ? [course, ...prev.filter((c) => c.id !== course.id)]
            : prev.filter((c) => c.id !== course.id)
        );
      });
    },
    [items, userId]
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
