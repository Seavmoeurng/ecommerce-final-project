"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  Heart,
  LogOut,
  Menu,
  Search,
  ShoppingCart,
  User as UserIcon,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { useWishlist } from "@/contexts/WishlistContext";
import { apiRequest } from "@/lib/api";
import type { CategoryNode } from "@/lib/types";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { itemCount } = useCart();
  const { wishlistCount } = useWishlist();

  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [catOpen, setCatOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    apiRequest<CategoryNode[]>("/categories", { skipAuth: true })
      .then(setCategories)
      .catch(() => {});
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  if (pathname?.startsWith("/learn")) {
    return null;
  }

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setMenuOpen(false);
    const q = searchTerm.trim();
    router.push(q ? `/courses?q=${encodeURIComponent(q)}` : "/courses");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-card/90 backdrop-blur">
      <div className="udemy-container flex h-[72px] items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 lg:gap-5">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            className="-ml-2 p-2 text-ink lg:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Link
            href="/"
            className="flex items-center gap-1.5 text-2xl font-extrabold tracking-tight text-ink"
          >
            <span className="inline-block h-6 w-2 rounded-full bg-brand" />
            <span>udemy</span>
            <span className="text-xs font-mono uppercase text-brand-ink">
              LMS
            </span>
          </Link>

          <div
            className="relative hidden md:block"
            onMouseEnter={() => setCatOpen(true)}
            onMouseLeave={() => setCatOpen(false)}
          >
            <button
              type="button"
              onClick={() => setCatOpen((v) => !v)}
              className="flex items-center gap-1 py-2 text-sm font-medium text-ink hover:text-brand-ink"
            >
              <span>Categories</span>
              <ChevronDown className="h-4 w-4" />
            </button>

            {catOpen && categories.length > 0 ? (
              <div className="absolute left-0 top-full w-72 rounded-2xl border border-line bg-card p-2 shadow-xl">
                {categories.map((parent) => (
                  <div key={parent.id} className="group/cat relative rounded-xl px-3 py-2 hover:bg-hover">
                    <Link
                      href={`/courses?category=${parent.slug}`}
                      onClick={() => setCatOpen(false)}
                      className="flex items-center justify-between text-sm font-semibold text-ink hover:text-brand-ink"
                    >
                      <span>{parent.name}</span>
                    </Link>
                    {parent.children.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                        {parent.children.map((sub) => (
                          <Link
                            key={sub.id}
                            href={`/courses?category=${sub.slug}`}
                            onClick={() => setCatOpen(false)}
                            className="text-xs text-muted hover:text-brand-ink"
                          >
                            {sub.name}
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <form onSubmit={handleSearch} className="relative hidden flex-1 max-w-xl sm:block">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search for courses, Go, Next.js, AWS, AI..."
            className="h-11 w-full rounded-full border border-line bg-surface pl-10 pr-4 text-sm text-ink placeholder:text-muted focus:border-brand-ink focus:bg-card"
          />
        </form>

        <nav className="flex shrink-0 items-center gap-1 sm:gap-4">
          <Link
            href="/courses"
            className="hidden text-sm font-medium text-ink hover:text-brand-ink lg:inline"
          >
            Browse
          </Link>

          {user?.role === "INSTRUCTOR" ? (
            <Link
              href="/instructor"
              className="hidden text-sm font-semibold text-brand-ink hover:underline lg:inline"
            >
              Instructor
            </Link>
          ) : null}

          {user?.role === "ADMIN" ? (
            <Link
              href="/admin"
              className="hidden text-sm font-semibold text-brand-ink hover:underline lg:inline"
            >
              Admin
            </Link>
          ) : null}

          {user ? (
            <Link
              href="/my-learning"
              className="hidden text-sm font-medium text-ink hover:text-brand-ink lg:inline"
            >
              My learning
            </Link>
          ) : null}

          <ThemeToggle className="hidden sm:inline-flex" />

          <Link
            href="/my-learning?tab=wishlist"
            aria-label="Wishlist"
            title="Wishlist"
            className="relative rounded-full p-2 text-ink transition-colors hover:bg-hover hover:text-brand-ink"
          >
            <Heart className="h-5 w-5" />
            {wishlistCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold text-white">
                {wishlistCount}
              </span>
            ) : null}
          </Link>

          <Link
            href="/cart"
            aria-label="Shopping Cart"
            className="relative rounded-full p-2 text-ink transition-colors hover:bg-hover hover:text-brand-ink"
          >
            <ShoppingCart className="h-5 w-5" />
            {itemCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold text-white">
                {itemCount}
              </span>
            ) : null}
          </Link>

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/my-learning"
                className="flex items-center gap-2 border border-line bg-surface rounded-full px-3 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-hover"
              >
                {user.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.avatar_url}
                    alt={user.full_name}
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 rounded-full object-cover"
                  />
                ) : (
                  <UserIcon className="h-3.5 w-3.5" />
                )}
                <span className="hidden max-w-[110px] truncate md:inline">
                  {user.full_name}
                </span>
              </Link>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void logout().then(() => router.push("/"));
                }}
                aria-label="Log out"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login">
                <Button variant="outline" size="sm">
                  Log in
                </Button>
              </Link>
              <Link href="/register" className="hidden sm:inline-block">
                <Button variant="secondary" size="sm">
                  Sign up
                </Button>
              </Link>
            </div>
          )}
        </nav>
      </div>

      {menuOpen ? (
        <div
          id="mobile-menu"
          className="max-h-[calc(100vh-72px)] overflow-y-auto border-t border-line bg-card lg:hidden"
        >
          <div className="udemy-container space-y-4 py-4">
            <form onSubmit={handleSearch} className="relative sm:hidden">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                aria-label="Search for courses"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search for courses"
                className="h-11 w-full rounded-full border border-line bg-surface pl-10 pr-4 text-base focus:border-brand-ink focus:bg-card"
              />
            </form>

            <ul className="divide-y divide-line text-sm font-semibold">
              {[
                { href: "/courses", label: "Browse all courses", show: true },
                { href: "/my-learning", label: "My learning", show: Boolean(user) },
                { href: "/instructor", label: "Instructor Studio", show: user?.role === "INSTRUCTOR" },
                { href: "/admin", label: "Admin Console", show: user?.role === "ADMIN" },
                { href: "/register", label: "Sign up", show: !user },
              ]
                .filter((link) => link.show)
                .map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      onClick={() => setMenuOpen(false)}
                      className="block py-3 hover:text-brand-ink"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
            </ul>

            <ThemeToggle showLabel className="-ml-2 rounded-xl text-sm font-semibold sm:hidden" />

            {categories.length > 0 ? (
              <div className="md:hidden">
                <p className="text-sm font-semibold text-muted">Categories</p>
                <ul className="mt-1 text-sm">
                  {categories.map((cat) => (
                    <li key={cat.id}>
                      <Link
                        href={`/courses?category=${cat.slug}`}
                        onClick={() => setMenuOpen(false)}
                        className="block py-2.5 hover:text-brand-ink"
                      >
                        {cat.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </header>
  );
}
