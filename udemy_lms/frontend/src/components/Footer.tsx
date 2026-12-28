"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/contexts/LanguageContext";

export function Footer() {
  const { t } = useI18n();
  const pathname = usePathname();
  if (pathname?.startsWith("/learn")) {
    return null;
  }

  return (
    <footer className="mt-20 bg-night py-12 text-white">
      <div className="udemy-container">
        <div className="grid gap-8 border-b border-night-line pb-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <h4 className="mb-3 text-sm font-bold">{t("Platform")}</h4>
            <ul className="space-y-2 text-xs text-neutral-300">
              <li>
                <Link href="/courses" className="hover:underline">
                  {t("Explore Courses")}
                </Link>
              </li>
              <li>
                <Link href="/my-learning" className="hover:underline">
                  {t("My Learning")}
                </Link>
              </li>
              <li>
                <Link href="/cart" className="hover:underline">
                  {t("Shopping Cart")}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-bold">{t("Teaching & Moderation")}</h4>
            <ul className="space-y-2 text-xs text-neutral-300">
              <li>
                <Link href="/instructor" className="hover:underline">
                  {t("Instructor Studio")}
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:underline">
                  {t("Admin Moderation")}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-bold">{t("Microservices Stack")}</h4>
            <ul className="space-y-2 font-mono text-xs text-neutral-400">
              <li>{t("Gateway: :8000 (Nginx)")}</li>
              <li>{t("Identity & Catalog: :8001 / :8002")}</li>
              <li>{t("Orders & Learning: :8003 / :8004")}</li>
              <li>{t("Media Worker: :8005 gRPC / :8006 HTTP")}</li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-bold">{t("Sandbox Coupons")}</h4>
            <p className="text-xs text-neutral-300">
              {t("Use")}{" "}<code className="font-mono text-amber-200">WELCOME50</code>{" "}{t("(50% off, 37% share) or")}{" "}
              <code className="font-mono text-amber-200">INSTRUCTOR97</code>{" "}{t("(30% off, 97% referral share).")}
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-xs text-neutral-400">
          <div className="flex items-center gap-2 text-base font-extrabold text-white">
            <span className="inline-block h-5 w-1.5 rounded-full bg-brand" />
            <span>{t("udemy LMS")}</span>
          </div>
          <span>{t("© {0} Udemy-Class Distributed LMS Platform", new Date().getFullYear())}</span>
        </div>
      </div>
    </footer>
  );
}
