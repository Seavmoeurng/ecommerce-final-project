"use client";

import React, { useEffect } from "react";
import { Info, X } from "lucide-react";

export interface ToastNotice {
  id: number;
  title: string;
  description: string;
}

interface ToastBannerProps {
  toast: ToastNotice | null;
  onDismiss: () => void;
  durationMs?: number;
}

export function ToastBanner({
  toast,
  onDismiss,
  durationMs = 6000,
}: ToastBannerProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss, durationMs]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 w-full max-w-md border border-[#1C1D1F] bg-[#1C1D1F] p-4 text-white shadow-xl"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center bg-[#A435F0] text-white">
          <Info className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-snug text-white">
            {toast.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#D1D7DC]">
            {toast.description}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="shrink-0 p-1 text-[#D1D7DC] transition-colors hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
