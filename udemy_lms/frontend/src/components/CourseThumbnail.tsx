"use client";

import React, { useState } from "react";
import { PlayCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

const PALETTES = [
  "from-[#1E1533] via-[#4C1D95] to-[#8B5CF6]",
  "from-[#0F172A] via-[#1E3A8A] to-[#2563EB]",
  "from-[#10231F] via-[#134E4A] to-[#0D9488]",
  "from-[#271C3A] via-[#6D28D9] to-[#9333EA]",
  "from-[#1E293B] via-[#334155] to-[#475569]",
];

export function CourseThumbnail({
  src,
  title,
  className,
}: {
  src: string | null | undefined;
  title: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const idx =
    title.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) %
    PALETTES.length;

  if (src && !failed) {
    return (
      <div className={cn("relative overflow-hidden bg-night", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={title}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative flex flex-col justify-between overflow-hidden bg-gradient-to-br p-4 text-white",
        PALETTES[idx],
        className
      )}
    >
      <div className="flex items-center justify-between opacity-80">
        <span className="font-mono text-[10px] uppercase tracking-widest">
          {t("COURSE")}
        </span>
        <PlayCircle className="h-5 w-5" />
      </div>
      <p className="line-clamp-2 text-sm font-bold leading-snug">{title}</p>
    </div>
  );
}
