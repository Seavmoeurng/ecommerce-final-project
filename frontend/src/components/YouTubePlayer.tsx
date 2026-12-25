"use client";

import React, { useEffect, useRef } from "react";

const HEARTBEAT_MS = 10000;
const ENDED = 0;
const PLAYING = 1;

interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  cueVideoById(videoId: string, startSeconds?: number): void;
}

interface YTNamespace {
  Player: new (
    element: HTMLIFrameElement,
    options: {
      events: {
        onReady: () => void;
        onStateChange: (event: { data: number }) => void;
      };
    }
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: Partial<YTNamespace>;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT as YTNamespace);
  apiPromise ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT as YTNamespace);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("Could not load the YouTube player API."));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

export function YouTubePlayer({
  videoId,
  title,
  startAt,
  onHeartbeat,
  onEnded,
}: {
  videoId: string;
  title: string;
  /** Read once, when the player is created. */
  startAt: number;
  onHeartbeat: (seconds: number) => void;
  onEnded: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const startAtRef = useRef(startAt);
  const heartbeatRef = useRef(onHeartbeat);
  const endedRef = useRef(onEnded);

  useEffect(() => {
    heartbeatRef.current = onHeartbeat;
    endedRef.current = onEnded;
  }, [onHeartbeat, onEnded]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    // The YouTube API takes over this iframe, so it is created outside React's control.
    // If the API cannot load, the iframe still plays; only progress tracking is lost.
    const params = new URLSearchParams({
      rel: "0",
      playsinline: "1",
      enablejsapi: "1",
      origin: window.location.origin,
    });
    const resumeAt = Math.floor(startAtRef.current);
    if (resumeAt > 0) params.set("start", String(resumeAt));

    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
    iframe.title = title;
    iframe.allow =
      "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;
    iframe.className = "h-full w-full border-0";
    host.replaceChildren(iframe);

    let cancelled = false;
    let interval: number | undefined;

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        const player = new YT.Player(iframe, {
          events: {
            onReady: () => {
              if (cancelled) return;
              const duration = player.getDuration();
              if (duration > 0 && resumeAt >= duration - 2) {
                // Watched to the end before: start over.
                player.cueVideoById(videoId, 0);
              }
              interval = window.setInterval(() => {
                if (player.getPlayerState() === PLAYING) {
                  heartbeatRef.current(Math.floor(player.getCurrentTime()));
                }
              }, HEARTBEAT_MS);
            },
            onStateChange: ({ data }) => {
              if (!cancelled && data === ENDED) endedRef.current();
            },
          },
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      host.replaceChildren();
    };
  }, [videoId, title]);

  return <div ref={hostRef} className="aspect-video w-full bg-black" />;
}
