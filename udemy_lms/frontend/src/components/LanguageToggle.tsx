"use client";

import React from "react";
import { Languages } from "lucide-react";
import { useI18n } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

/** Each option is written in its own language, so people can find theirs from the other one. */
export function LanguageToggle({ className }: { className?: string }) {
  const { language, setLanguage } = useI18n();
  const next = language === "en" ? "km" : "en";
  const label = next === "km" ? "ប្ដូរទៅភាសាខ្មែរ" : "Switch to English";

  return (
    <button
      type="button"
      lang={next}
      onClick={() => setLanguage(next)}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full p-2 text-sm font-semibold text-ink transition-colors hover:bg-hover",
        className
      )}
    >
      <Languages className="h-5 w-5 shrink-0" />
      <span>{next === "km" ? "ខ្មែរ" : "English"}</span>
    </button>
  );
}
