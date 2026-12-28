"use client";

import React, { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { useI18n } from "@/contexts/LanguageContext";

const isDark = () => document.documentElement.classList.contains("dark");

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  // Until the visitor picks a theme, keep following the device setting.
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const followDevice = () => {
    if (!window.localStorage.getItem(THEME_STORAGE_KEY)) {
      document.documentElement.classList.toggle("dark", media.matches);
    }
  };
  // Keep other open tabs in step.
  const followOtherTab = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY && e.newValue) {
      document.documentElement.classList.toggle("dark", e.newValue === "dark");
    }
  };
  media.addEventListener("change", followDevice);
  window.addEventListener("storage", followOtherTab);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", followDevice);
    window.removeEventListener("storage", followOtherTab);
  };
}

export function ThemeToggle({
  className,
  showLabel = false,
}: {
  className?: string;
  showLabel?: boolean;
}) {
  const { t } = useI18n();
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  const label = dark ? t("Switch to light mode") : t("Switch to dark mode");

  const toggle = () => {
    document.documentElement.classList.toggle("dark", !dark);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, dark ? "light" : "dark");
    } catch {
      // The choice still applies to this page.
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center gap-2 rounded-full p-2 text-ink transition-colors hover:bg-hover",
        className
      )}
    >
      {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      {showLabel ? <span>{dark ? t("Light mode") : t("Dark mode")}</span> : null}
    </button>
  );
}
