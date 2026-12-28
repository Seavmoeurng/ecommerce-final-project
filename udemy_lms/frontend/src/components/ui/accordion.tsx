"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function AccordionItem({
  title,
  subtitle,
  defaultOpen = false,
  children,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <div className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between bg-surface px-4 py-3.5 text-left transition-colors hover:bg-hover"
      >
        <div className="flex items-center gap-3">
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-ink transition-transform",
              open && "rotate-180"
            )}
          />
          <span className="font-bold text-ink">{title}</span>
        </div>
        {subtitle ? (
          <span className="text-xs text-muted">{subtitle}</span>
        ) : null}
      </button>
      {open ? <div className="bg-card">{children}</div> : null}
    </div>
  );
}
