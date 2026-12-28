"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export function Tabs({
  tabs,
  active,
  onChange,
  className,
  dark = false,
}: {
  tabs: { key: string; label: string }[];
  active: string;
  onChange: (key: string) => void;
  className?: string;
  dark?: boolean;
}) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          aria-pressed={tab.key === active}
          onClick={() => onChange(tab.key)}
          className={cn(
            "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
            tab.key === active
              ? dark
                ? "bg-white text-night"
                : "bg-brand text-white"
              : dark
                ? "bg-night-raised text-neutral-300 hover:text-white"
                : "bg-surface text-muted hover:bg-hover hover:text-ink"
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
