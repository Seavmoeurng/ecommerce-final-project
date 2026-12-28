"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import { ExternalLink, Maximize2, Minimize2, PlayCircle, Youtube } from "lucide-react";
import { Button } from "@/components/ui/button";
import { YouTubePlayer } from "@/components/YouTubePlayer";
import { useI18n } from "@/contexts/LanguageContext";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface YouTubeEmbedInfo {
  videoId: string;
  startSec: number;
  watchUrl: string;
}

export function parseYouTubeUrl(rawUrl: string | null | undefined): YouTubeEmbedInfo | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    let videoId = "";
    let startSec = 0;

    const rawStart = parsed.searchParams.get("start") || parsed.searchParams.get("t");
    if (rawStart) {
      const numeric = parseInt(rawStart.replace(/s$/i, ""), 10);
      if (!Number.isNaN(numeric) && numeric > 0) {
        startSec = numeric;
      }
    }

    if (host === "youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    } else if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v") ?? "";
      } else if (
        parsed.pathname.startsWith("/embed/") ||
        parsed.pathname.startsWith("/shorts/") ||
        parsed.pathname.startsWith("/live/")
      ) {
        videoId = parsed.pathname.split("/").filter(Boolean)[1] ?? "";
      }
    }

    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      return null;
    }

    const watchParams = new URLSearchParams({ v: videoId });
    if (startSec > 0) {
      watchParams.set("t", `${startSec}s`);
    }

    return {
      videoId,
      startSec,
      watchUrl: `https://www.youtube.com/watch?${watchParams.toString()}`,
    };
  } catch {
    return null;
  }
}

export function HlsPlayer({
  src,
  title,
  initialPosition = 0,
  theaterMode = false,
  onToggleTheater,
  onHeartbeat,
  onEnded,
}: {
  src: string | null;
  title: string;
  initialPosition?: number;
  theaterMode?: boolean;
  onToggleTheater?: () => void;
  onHeartbeat?: (watchedSeconds: number) => void;
  onEnded?: () => void;
}) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const heartbeatRef = useRef(onHeartbeat);
  const endedRef = useRef(onEnded);
  // Resume point is read once: saving progress updates the prop during playback and
  // must not rebuild the player. Render with a `key` per lecture to reset it.
  const resumeAtRef = useRef(initialPosition);
  const [speed, setSpeed] = useState(1);
  const [streamError, setStreamError] = useState<string | null>(null);

  const youtube = useMemo(() => parseYouTubeUrl(src), [src]);

  useEffect(() => {
    heartbeatRef.current = onHeartbeat;
    endedRef.current = onEnded;
  }, [onHeartbeat, onEnded]);

  useEffect(() => {
    setStreamError(null);
    if (youtube) return;

    const video = videoRef.current;
    if (!video || !src) return;

    let hls: Hls | null = null;
    const seekInitial = () => {
      const resumeAt = resumeAtRef.current;
      // A lecture watched to the end starts over instead of resuming on its last frame.
      if (resumeAt > 0 && resumeAt < video.duration - 2) {
        video.currentTime = resumeAt;
      }
    };
    video.addEventListener("loadedmetadata", seekInitial, { once: true });

    if (src.includes(".m3u8")) {
      if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true });
        hls.loadSource(src);
        hls.attachMedia(video);
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal) {
            setStreamError(
              t("This video could not be loaded. Refresh the page to get a new stream link and try again.")
            );
          }
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = src;
      }
    } else {
      video.src = src;
    }

    const interval = window.setInterval(() => {
      if (!video.paused && !video.ended) {
        heartbeatRef.current?.(Math.floor(video.currentTime));
      }
    }, 10000);

    return () => {
      window.clearInterval(interval);
      video.removeEventListener("loadedmetadata", seekInitial);
      if (hls) {
        hls.destroy();
      }
    };
  }, [src, youtube]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  }, [speed]);

  return (
    <div className="w-full bg-black text-white">
      <div
        className={`relative mx-auto w-full ${
          theaterMode ? "max-w-full" : "max-w-5xl"
        }`}
      >
        {youtube ? (
          <YouTubePlayer
            videoId={youtube.videoId}
            title={title}
            startAt={initialPosition || youtube.startSec}
            onHeartbeat={(seconds) => heartbeatRef.current?.(seconds)}
            onEnded={() => endedRef.current?.()}
          />
        ) : !src || streamError ? (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-night px-6 text-center">
            <PlayCircle className="h-14 w-14 text-night-accent" />
            <h3 className="text-lg font-bold">{title}</h3>
            <p className="max-w-lg text-sm text-neutral-300">
              {streamError ?? t("Video stream URL is not available yet for this lecture.")}
            </p>
            {src ? (
              <code className="max-w-full truncate rounded-lg bg-black/50 px-3 py-1 font-mono text-xs text-neutral-400">
                {src}
              </code>
            ) : null}
          </div>
        ) : (
          <video
            ref={videoRef}
            controls
            playsInline
            onEnded={() => endedRef.current?.()}
            onError={() =>
              setStreamError(
                t("Unable to load video stream. Upload an MP4 in Instructor Studio or verify MinIO.")
              )
            }
            className="aspect-video w-full bg-black"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-night-line bg-night px-4 py-2 text-xs">
          {youtube ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-bold text-neutral-200">
                <Youtube className="h-4 w-4 text-red-500" />
                {t("YouTube HD Video Lecture")}
              </span>
              <a
                href={youtube.watchUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-night-accent hover:underline"
              >
                {t("Watch on YouTube")}{" "}<ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-neutral-400">{t("Playback Speed:")}</span>
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`rounded-full px-2.5 py-1 font-mono font-bold transition-colors ${
                    speed === s
                      ? "bg-brand text-white"
                      : "bg-night-raised text-neutral-300 hover:text-white"
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          )}

          {onToggleTheater ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onToggleTheater}
              className="text-neutral-200 hover:bg-night-raised hover:text-white"
            >
              {theaterMode ? (
                <>
                  <Minimize2 className="mr-1.5 h-3.5 w-3.5" />{" "}{t("Default View")}
                </>
              ) : (
                <>
                  <Maximize2 className="mr-1.5 h-3.5 w-3.5" />{" "}{t("Theater Mode")}
                </>
              )}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
