"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  HelpCircle,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  PlayCircle,
  Star,
} from "lucide-react";
import { HlsPlayer } from "@/components/HlsPlayer";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError, apiRequest } from "@/lib/api";
import type {
  CourseLearnResponse,
  LearnLectureItem,
  ProgressUpdateResponse,
  QAThreadNode,
  QuizSubmitResponse,
  ReviewItem,
} from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import { useI18n } from "@/contexts/LanguageContext";

const MINIO_PUBLIC_URL = (
  process.env.NEXT_PUBLIC_MINIO_URL ?? "http://localhost:9000"
).replace(/\/+$/, "");

const COURSE_RESOURCES: Record<
  string,
  {
    pdfTitle: string;
    pdfSummary: string;
    externalLinks: { label: string; url: string }[];
  }
> = {
  "nextjs-14-app-router-fullstack": {
    pdfTitle: "Next.js App Router Architecture & Caching Handbook (PDF)",
    pdfSummary:
      "Complete reference covering RSC vs Client boundaries, the 4 Next.js caching layers, Server Actions validation, and standalone Docker deployment.",
    externalLinks: [
      { label: "Official Next.js App Router Docs", url: "https://nextjs.org/docs/app" },
      { label: "React Server Components Spec", url: "https://react.dev/reference/rsc/server-components" },
    ],
  },
  "microservices-with-go-grpc": {
    pdfTitle: "Go Microservices, Protobuf & RabbitMQ Playbook (PDF)",
    pdfSummary:
      "Production patterns for proto3 service contracts, gRPC interceptors, durable RabbitMQ topic exchanges, dead-letter queues, and transactional outbox.",
    externalLinks: [
      { label: "gRPC Go Quickstart & Docs", url: "https://grpc.io/docs/languages/go/" },
      { label: "RabbitMQ Topic Exchange Tutorial (Go)", url: "https://www.rabbitmq.com/tutorials/tutorial-five-go" },
    ],
  },
  "aws-cloud-solutions-architect": {
    pdfTitle: "AWS Solutions Architect SAA-C03 Study Guide & Cheat Sheet (PDF)",
    pdfSummary:
      "Multi-AZ VPC subnetting diagrams, NAT Gateway routing, IAM least-privilege policies, S3 pre-signed URL security, and Well-Architected pillars.",
    externalLinks: [
      { label: "AWS Well-Architected Framework", url: "https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html" },
      { label: "Amazon S3 Pre-signed URLs Guide", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html" },
    ],
  },
  "python-ai-llm-engineering": {
    pdfTitle: "Python RAG & FastAPI LLM Engineering Reference Guide (PDF)",
    pdfSummary:
      "Chunking heuristics, vector + lexical hybrid search, query rewriting (HyDE / Multi-Query), faithfulness evaluation metrics, and async FastAPI streaming.",
    externalLinks: [
      { label: "FastAPI Official Documentation", url: "https://fastapi.tiangolo.com/" },
      { label: "LangChain RAG From Scratch Repo", url: "https://github.com/langchain-ai/rag-from-scratch" },
    ],
  },
  "docker-kubernetes-production": {
    pdfTitle: "Docker Hardening & Kubernetes Production Cheat Sheet (PDF)",
    pdfSummary:
      "Multi-stage Dockerfile templates, non-root containers, healthchecks, Kubernetes Deployment/Service/Ingress YAML specs, probes, and HPA autoscaling.",
    externalLinks: [
      { label: "Dockerfile Best Practices", url: "https://docs.docker.com/build/building/best-practices/" },
      { label: "Kubernetes Official Concepts Guide", url: "https://kubernetes.io/docs/concepts/" },
    ],
  },
  "system-design-distributed-caching": {
    pdfTitle: "Large-Scale System Design & Distributed Caching Blueprint (PDF)",
    pdfSummary:
      "Back-of-the-envelope capacity formulas, consistent hashing rings, Redis cache-aside vs write-through, stampede locking, and adaptive HLS video pipelines.",
    externalLinks: [
      { label: "Redis Caching Patterns", url: "https://redis.io/solutions/caching/" },
      { label: "RFC 8216 — HTTP Live Streaming (HLS)", url: "https://datatracker.ietf.org/doc/html/rfc8216" },
    ],
  },
};

function FormattedArticle({ content }: { content: string }) {
  const blocks = content.split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-3 text-sm leading-relaxed text-ink">
      {blocks.map((block, idx) => {
        if (block.startsWith("```") && block.endsWith("```")) {
          const lines = block.slice(3, -3).split("\n");
          const code = lines.slice(1).join("\n").trim();
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded-xl border border-night-line bg-night p-4 font-mono text-xs text-neutral-100"
            >
              <code>{code || block.slice(3, -3)}</code>
            </pre>
          );
        }
        return block
          .split("\n")
          .map((line, lIdx) => {
            const trimmed = line.trim();
            if (!trimmed) return null;
            if (trimmed.startsWith("# ")) {
              return (
                <h3 key={`${idx}-${lIdx}`} className="pt-2 text-xl font-extrabold">
                  {trimmed.slice(2)}
                </h3>
              );
            }
            if (trimmed.startsWith("## ")) {
              return (
                <h4
                  key={`${idx}-${lIdx}`}
                  className="pt-2 text-base font-bold text-brand-ink"
                >
                  {trimmed.slice(3)}
                </h4>
              );
            }
            if (trimmed.startsWith("- ")) {
              return (
                <p key={`${idx}-${lIdx}`} className="pl-4">
                  • {trimmed.slice(2)}
                </p>
              );
            }
            return <p key={`${idx}-${lIdx}`}>{trimmed}</p>;
          });
      })}
    </div>
  );
}

export default function LearnCoursePage() {
  const { t, locale } = useI18n();
  const params = useParams<{ courseId: string }>();
  const courseId = params?.courseId ?? "";
  const { user } = useAuth();

  const [data, setData] = useState<CourseLearnResponse | null>(null);
  const [activeLectureId, setActiveLectureId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [theaterMode, setTheaterMode] = useState(false);
  const [autoComplete, setAutoComplete] = useState(true);
  const [bottomTab, setBottomTab] = useState("overview");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Quiz state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizResult, setQuizResult] = useState<QuizSubmitResponse | null>(null);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);

  // Q&A state
  const [qaTree, setQaTree] = useState<QAThreadNode[]>([]);
  const [questionText, setQuestionText] = useState("");
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [qaError, setQaError] = useState<string | null>(null);

  // Review state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSaved, setReviewSaved] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const loadLearn = useCallback(async () => {
    if (!courseId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<CourseLearnResponse>(`/courses/${courseId}/learn`);
      setData(res);
      const flat = res.sections.flatMap((s) => s.lectures);
      if (flat.length > 0) {
        setActiveLectureId((prev) => prev ?? flat[0].id);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? t(err.detail) : t("Unable to load course player. Confirm you are enrolled.")
      );
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    if (user) {
      void loadLearn();
    } else {
      setLoading(false);
    }
  }, [user, loadLearn]);

  const flatLectures = useMemo(
    () => (data ? data.sections.flatMap((s) => s.lectures) : []),
    [data]
  );

  const activeLecture: LearnLectureItem | null = useMemo(() => {
    if (!flatLectures.length) return null;
    return flatLectures.find((l) => l.id === activeLectureId) ?? flatLectures[0];
  }, [flatLectures, activeLectureId]);

  useEffect(() => {
    setQuizAnswers({});
    setQuizResult(null);
    if (!activeLecture) return;
    apiRequest<QAThreadNode[]>(`/lectures/${activeLecture.id}/qa`, { skipAuth: true })
      .then(setQaTree)
      .catch(() => setQaTree([]));
  }, [activeLecture]);

  const saveProgress = useCallback(
    async (lectureId: string, watchedSeconds: number, isCompleted: boolean) => {
      if (!data) return;
      try {
        const res = await apiRequest<ProgressUpdateResponse>(
          `/enrollments/${data.enrollment_id}/lectures/${lectureId}/progress`,
          {
            method: "PUT",
            body: JSON.stringify({
              watched_seconds: watchedSeconds,
              is_completed: isCompleted,
            }),
          }
        );
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            progress_pct: res.progress_pct,
            completed_at: res.completed_at,
            certificate: res.certificate ?? prev.certificate,
            sections: prev.sections.map((sec) => ({
              ...sec,
              lectures: sec.lectures.map((lec) =>
                lec.id === lectureId
                  ? {
                      ...lec,
                      watched_seconds: res.watched_seconds,
                      is_completed: res.is_completed,
                    }
                  : lec
              ),
            })),
          };
        });
      } catch {
        // ignore transient heartbeat failure
      }
    },
    [data]
  );

  const handleQuizSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLecture?.quiz) return;
    setSubmittingQuiz(true);
    try {
      const res = await apiRequest<QuizSubmitResponse>(
        `/lectures/${activeLecture.id}/quiz/submit`,
        {
          method: "POST",
          body: JSON.stringify({ answers: quizAnswers }),
        }
      );
      setQuizResult(res);
      if (res.passed) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                progress_pct: res.progress_pct,
                certificate: res.certificate ?? prev.certificate,
                sections: prev.sections.map((sec) => ({
                  ...sec,
                  lectures: sec.lectures.map((lec) =>
                    lec.id === activeLecture.id
                      ? { ...lec, is_completed: true }
                      : lec
                  ),
                })),
              }
            : prev
        );
      }
    } catch (err) {
      setError(err instanceof ApiError ? t(err.detail) : t("Quiz submission failed."));
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLecture || !questionText.trim()) return;
    setQaError(null);
    try {
      const created = await apiRequest<QAThreadNode>(
        `/lectures/${activeLecture.id}/qa`,
        {
          method: "POST",
          body: JSON.stringify({ body: questionText.trim() }),
        }
      );
      setQaTree((prev) => [...prev, created]);
      setQuestionText("");
    } catch (err) {
      setQaError(err instanceof ApiError ? t(err.detail) : t("Could not post your question."));
    }
  };

  const handleReply = async (parentId: string) => {
    if (!activeLecture) return;
    const text = (replyTexts[parentId] ?? "").trim();
    if (!text) return;
    setQaError(null);
    try {
      const reply = await apiRequest<QAThreadNode>(
        `/lectures/${activeLecture.id}/qa`,
        {
          method: "POST",
          body: JSON.stringify({ body: text, parent_id: parentId }),
        }
      );
      setQaTree((prev) =>
        prev.map((q) =>
          q.id === parentId ? { ...q, replies: [...q.replies, reply] } : q
        )
      );
      setReplyTexts((prev) => ({ ...prev, [parentId]: "" }));
    } catch (err) {
      setQaError(err instanceof ApiError ? t(err.detail) : t("Could not post your reply."));
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setReviewSaved(null);
    setReviewError(null);
    try {
      await apiRequest<ReviewItem>(`/courses/${data.course_id}/reviews`, {
        method: "POST",
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
      });
      setReviewSaved(t("Your review was saved and published!"));
    } catch (err) {
      setReviewError(
        err instanceof ApiError ? t(err.detail) : t("Could not submit your review.")
      );
    }
  };

  if (!user) {
    return (
      <div className="udemy-container py-20 text-center">
        <h1 className="text-2xl font-bold">{t("Please sign in to access the classroom")}</h1>
        <Link href="/login" className="mt-4 inline-block">
          <Button>{t("Log in")}</Button>
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-night text-white">
        {t("Loading classroom...")}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="udemy-container py-20 text-center">
        <h1 className="text-2xl font-bold text-danger">{t("Access Denied")}</h1>
        <p className="mt-2 text-sm text-muted">
          {error ?? t("Enrollment not found.")}
        </p>
        <Link href="/my-learning" className="mt-5 inline-block">
          <Button variant="outline">{t("Back to My Learning")}</Button>
        </Link>
      </div>
    );
  }

  const pct = Math.round(data.progress_pct);
  const ringRadius = 14;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (pct / 100) * ringCircumference;

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      {/* Classroom top bar */}
      <header className="flex h-14 items-center justify-between gap-3 border-b border-night-line bg-night px-3 text-white sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <Link
            href="/my-learning"
            aria-label={t("Back to My Learning")}
            className="flex shrink-0 items-center gap-1 text-xs font-bold text-neutral-300 hover:text-white"
          >
            <ChevronLeft className="h-5 w-5 sm:h-4 sm:w-4" />
            <span className="hidden sm:inline">{t("My Learning")}</span>
          </Link>
          <span className="hidden h-4 w-px bg-night-line sm:inline-block" />
          <h1 className="truncate text-sm font-bold sm:max-w-lg">
            {data.course_title}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-4">
          <div className="flex items-center gap-2 text-xs font-bold">
            <svg className="h-9 w-9 -rotate-90" viewBox="0 0 36 36">
              <circle
                cx="18"
                cy="18"
                r={ringRadius}
                fill="none"
                className="stroke-night-line"
                strokeWidth="3"
              />
              <circle
                cx="18"
                cy="18"
                r={ringRadius}
                fill="none"
                className="stroke-night-accent"
                strokeWidth="3"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                strokeLinecap="round"
              />
            </svg>
            <span>
              {pct}%<span className="hidden sm:inline">{" "}{t("complete")}</span>
            </span>
          </div>

          {data.certificate ? (
            <Link href={`/certificates/${data.certificate.verification_code}`}>
              <Button size="sm" variant="default">
                <Award className="h-3.5 w-3.5 sm:mr-1.5" />
                <span className="sr-only sm:not-sr-only">{t("Certificate")}</span>
              </Button>
            </Link>
          ) : null}

          <ThemeToggle className="text-neutral-300 hover:bg-night-raised hover:text-white" />

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded-xl border border-night-line px-2.5 py-1.5 text-xs font-bold text-neutral-200 hover:text-white"
          >
            {drawerOpen ? (
              <>
                <PanelRightClose className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">{t("Hide curriculum")}</span>
              </>
            ) : (
              <>
                <PanelRightOpen className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">{t("Course content")}</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Left Player + Bottom Tabs */}
        <div className="flex-1 overflow-y-auto">
          {activeLecture ? (
            <>
              {activeLecture.content_type === "VID" ? (
                <HlsPlayer
                  key={activeLecture.id}
                  src={activeLecture.stream_url}
                  title={activeLecture.title}
                  initialPosition={activeLecture.watched_seconds}
                  theaterMode={theaterMode}
                  onToggleTheater={() => setTheaterMode((v) => !v)}
                  onHeartbeat={(secs) =>
                    void saveProgress(activeLecture.id, secs, activeLecture.is_completed)
                  }
                  onEnded={() =>
                    void saveProgress(
                      activeLecture.id,
                      activeLecture.duration_sec || activeLecture.watched_seconds,
                      autoComplete || activeLecture.is_completed
                    )
                  }
                />
              ) : activeLecture.content_type === "ART" ? (
                <div className="border-b border-line bg-surface p-8">
                  <div className="mx-auto max-w-3xl rounded-2xl border border-line bg-card p-6">
                    <Badge variant="purple" className="mb-3">
                      {t("Article & Lab Guide")}
                    </Badge>
                    <h2 className="text-2xl font-bold">{activeLecture.title}</h2>
                    <div className="mt-4">
                      <FormattedArticle
                        content={activeLecture.article_content ?? t("No article body provided.")}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="border-b border-line bg-night p-8 text-white">
                  <div className="mx-auto flex max-w-3xl items-center justify-between">
                    <div>
                      <Badge variant="bestseller" className="mb-2">
                        {t("Interactive Quiz")}
                      </Badge>
                      <h2 className="text-2xl font-bold">{activeLecture.title}</h2>
                    </div>
                    {activeLecture.quiz ? (
                      <Button onClick={() => setBottomTab("quiz")}>
                        {t("Open Quiz Runner")}{" "}<ChevronRight className="ml-1 h-4 w-4" />
                      </Button>
                    ) : (
                      <span className="text-xs text-neutral-300">
                        {t("Quiz questions have not been added by the instructor yet.")}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Quick Completion Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-surface px-6 py-3 text-xs">
                <div className="flex items-center gap-4">
                  <label className="flex cursor-pointer items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      checked={autoComplete}
                      onChange={(e) => setAutoComplete(e.target.checked)}
                    />
                    {t("Auto-complete on video end")}
                  </label>
                </div>
                {activeLecture.quiz && !activeLecture.is_completed ? (
                  <span className="font-bold text-muted">
                    {t("Score {0}% or more on the quiz to complete this lecture", activeLecture.quiz.passing_score)}
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant={activeLecture.is_completed ? "outline" : "default"}
                    onClick={() =>
                      void saveProgress(
                        activeLecture.id,
                        activeLecture.watched_seconds,
                        !activeLecture.is_completed
                      )
                    }
                  >
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                    {activeLecture.is_completed ? t("Completed") : t("Mark as complete")}
                  </Button>
                )}
              </div>

              {/* Bottom Tabs */}
              <div className="mx-auto max-w-5xl p-6">
                <Tabs
                  active={bottomTab}
                  onChange={setBottomTab}
                  tabs={[
                    { key: "overview", label: t("Overview") },
                    { key: "resources", label: t("Resources & PDF") },
                    { key: "qa", label: t("Q&A ({0})", qaTree.length) },
                    ...(activeLecture.quiz
                      ? [{ key: "quiz", label: t("Quiz") }]
                      : []),
                    { key: "review", label: t("Leave a Review") },
                  ]}
                />

                <div className="mt-6">
                  {bottomTab === "overview" ? (
                    <div className="space-y-4">
                      <div>
                        <h3 className="text-lg font-bold">{activeLecture.title}</h3>
                        <p className="mt-1 text-sm text-muted">
                          {t("Course: {0} • Progress: {1}%", data.course_title, Math.round(data.progress_pct))}
                        </p>
                      </div>

                      {COURSE_RESOURCES[data.course_slug] ? (
                        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface p-4">
                          <div className="flex items-start gap-3">
                            <FileDown className="mt-0.5 h-5 w-5 shrink-0 text-brand-ink" />
                            <div>
                              <p className="text-sm font-bold">
                                {COURSE_RESOURCES[data.course_slug].pdfTitle}
                              </p>
                              <p className="mt-0.5 text-xs text-muted">
                                {COURSE_RESOURCES[data.course_slug].pdfSummary}
                              </p>
                            </div>
                          </div>
                          <a
                            href={`${MINIO_PUBLIC_URL}/thumbnails/resources/${data.course_slug}-guide.pdf`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <Button size="sm" variant="outline">
                              <Download className="mr-1.5 h-3.5 w-3.5" />{" "}{t("Download PDF")}
                            </Button>
                          </a>
                        </div>
                      ) : null}

                      {data.certificate ? (
                        <div className="rounded-xl border border-success/40 bg-success-soft p-4 text-sm text-success">
                          {t("Course completed! Certificate code:")}{" "}
                          <Link
                            href={`/certificates/${data.certificate.verification_code}`}
                            className="font-mono font-bold underline"
                          >
                            {data.certificate.verification_code}
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {bottomTab === "resources" ? (
                    <div className="space-y-4">
                      {COURSE_RESOURCES[data.course_slug] ? (
                        <>
                          <div className="rounded-2xl border border-line bg-card p-5">
                            <div className="flex flex-wrap items-center justify-between gap-4">
                              <div>
                                <Badge variant="purple" className="mb-2">
                                  {t("Downloadable Study Guide")}
                                </Badge>
                                <h4 className="text-base font-bold">
                                  {COURSE_RESOURCES[data.course_slug].pdfTitle}
                                </h4>
                                <p className="mt-1 text-sm text-muted">
                                  {COURSE_RESOURCES[data.course_slug].pdfSummary}
                                </p>
                              </div>
                              <a
                                href={`${MINIO_PUBLIC_URL}/thumbnails/resources/${data.course_slug}-guide.pdf`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <Button>
                                  <Download className="mr-2 h-4 w-4" />{" "}{t("Download Course PDF")}
                                </Button>
                              </a>
                            </div>
                          </div>

                          <div className="rounded-2xl border border-line bg-surface p-5">
                            <h4 className="text-sm font-bold text-ink">
                              {t("Official Companion Documentation & Repos")}
                            </h4>
                            <ul className="mt-3 space-y-2 text-sm">
                              {COURSE_RESOURCES[data.course_slug].externalLinks.map((lnk) => (
                                <li key={lnk.url}>
                                  <a
                                    href={lnk.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 font-semibold text-brand-ink hover:underline"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    {lnk.label}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </>
                      ) : (
                        <p className="text-sm text-muted">
                          {t("Check the lecture articles and Q&A tab for supplementary notes and code snippets.")}
                        </p>
                      )}
                    </div>
                  ) : null}

                  {bottomTab === "qa" ? (
                    <div className="space-y-6">
                      {qaError ? (
                        <div className="rounded-xl border border-danger/40 bg-danger-soft p-3 text-xs font-semibold text-danger">
                          {qaError}
                        </div>
                      ) : null}
                      <form onSubmit={handleAskQuestion} className="flex gap-2">
                        <Input
                          value={questionText}
                          onChange={(e) => setQuestionText(e.target.value)}
                          placeholder={t("Ask a question about this lecture...")}
                        />
                        <Button type="submit">{t("Ask")}</Button>
                      </form>

                      <div className="space-y-4">
                        {qaTree.length === 0 ? (
                          <p className="text-sm text-muted">
                            {t("No questions yet. Start the discussion!")}
                          </p>
                        ) : (
                          qaTree.map((q) => (
                            <div
                              key={q.id}
                              className="rounded-xl border border-line bg-card p-4"
                            >
                              <div className="flex items-center justify-between text-xs text-muted">
                                <span className="font-bold text-ink">
                                  {q.user_name}
                                </span>
                                <span>
                                  {new Date(q.created_at).toLocaleDateString(locale)}
                                </span>
                              </div>
                              <p className="mt-2 text-sm">{q.body}</p>

                              {q.replies.length > 0 ? (
                                <div className="mt-3 space-y-2 border-l-2 border-brand-ink pl-4">
                                  {q.replies.map((r) => (
                                    <div key={r.id} className="bg-surface p-2.5 rounded-xl">
                                      <p className="text-xs font-bold">{r.user_name}</p>
                                      <p className="mt-1 text-sm">{r.body}</p>
                                    </div>
                                  ))}
                                </div>
                              ) : null}

                              <div className="mt-3 flex gap-2">
                                <Input
                                  value={replyTexts[q.id] ?? ""}
                                  onChange={(e) =>
                                    setReplyTexts((prev) => ({
                                      ...prev,
                                      [q.id]: e.target.value,
                                    }))
                                  }
                                  placeholder={t("Write a reply...")}
                                  className="h-9 text-xs"
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void handleReply(q.id)}
                                >
                                  <MessageSquare className="mr-1 h-3.5 w-3.5" />{" "}{t("Reply")}
                                </Button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ) : null}

                  {bottomTab === "quiz" && activeLecture.quiz ? (
                    <form onSubmit={handleQuizSubmit} className="space-y-6">
                      <div className="flex items-center justify-between rounded-xl border border-line bg-surface p-4">
                        <span className="text-sm font-bold">
                          {t("Passing score: {0}%", activeLecture.quiz.passing_score)}
                        </span>
                        {quizResult ? (
                          <Badge variant={quizResult.passed ? "success" : "warning"}>
                            {t("Score: {0}% ({1})", quizResult.score, quizResult.passed ? "PASSED" : t("TRY AGAIN"))}
                          </Badge>
                        ) : null}
                      </div>

                      {activeLecture.quiz.questions.map((q, idx) => (
                        <div
                          key={q.id}
                          className="rounded-xl border border-line p-4"
                        >
                          <p className="font-bold">
                            {idx + 1}. {q.question}
                          </p>
                          <div className="mt-3 space-y-2">
                            {q.options.map((opt, optIdx) => (
                              <label
                                key={optIdx}
                                className="flex cursor-pointer items-center gap-2.5 text-sm"
                              >
                                <input
                                  type="radio"
                                  name={`quiz_${q.id}`}
                                  checked={quizAnswers[q.id] === optIdx}
                                  onChange={() =>
                                    setQuizAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: optIdx,
                                    }))
                                  }
                                />
                                <span>{opt}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}

                      <Button type="submit" disabled={submittingQuiz}>
                        {submittingQuiz ? t("Grading...") : t("Submit Quiz")}
                      </Button>
                    </form>
                  ) : null}

                  {bottomTab === "review" ? (
                    <form onSubmit={handleSubmitReview} className="max-w-lg space-y-4">
                      <div>
                        <label className="mb-1.5 block text-sm font-semibold">
                          {t("Rating (1–5 Stars)")}
                        </label>
                        <div className="flex gap-2">
                          {[1, 2, 3, 4, 5].map((num) => (
                            <button
                              key={num}
                              type="button"
                              onClick={() => setReviewRating(num)}
                              className="p-1"
                            >
                              <Star
                                className={`h-6 w-6 ${
                                  num <= reviewRating
                                    ? "fill-rating text-rating"
                                    : "text-neutral-300"
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-sm font-semibold">
                          {t("Review Comment")}
                        </label>
                        <textarea
                          rows={4}
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder={t("Share your experience with this course...")}
                          className="w-full rounded-xl border border-field bg-card p-3 text-sm text-ink placeholder:text-muted focus:border-brand-ink"
                        />
                      </div>

                      <Button type="submit">{t("Submit Review")}</Button>
                      {reviewSaved ? (
                        <p className="text-sm font-bold text-success">
                          {reviewSaved}
                        </p>
                      ) : null}
                      {reviewError ? (
                        <p className="text-sm font-bold text-danger">
                          {reviewError}
                        </p>
                      ) : null}
                    </form>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Collapsible Right Curriculum Drawer */}
        {drawerOpen ? (
          <aside className="w-full border-t border-line bg-surface lg:w-96 lg:border-l lg:border-t-0">
            <div className="border-b border-line bg-card px-4 py-3 font-bold">
              {t("Course content")}
            </div>
            <div className="max-h-[calc(100vh-7rem)] overflow-y-auto">
              {data.sections.map((sec) => (
                <div key={sec.id} className="border-b border-line">
                  <div className="bg-surface px-4 py-3 text-xs font-bold text-muted">
                    {sec.title}
                  </div>
                  <ul className="divide-y divide-line bg-card">
                    {sec.lectures.map((lec) => {
                      const isCurrent = activeLecture?.id === lec.id;
                      return (
                        <li
                          key={lec.id}
                          className={`flex items-start gap-3 px-4 py-3 text-sm transition-colors ${
                            isCurrent ? "bg-brand-soft" : "hover:bg-hover"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={lec.is_completed}
                            disabled={Boolean(lec.quiz) && !lec.is_completed}
                            title={
                              lec.quiz && !lec.is_completed ? t("Pass the quiz to complete this lecture") : undefined
                            }
                            onChange={(e) =>
                              void saveProgress(
                                lec.id,
                                lec.watched_seconds,
                                e.target.checked
                              )
                            }
                            className="mt-1"
                          />
                          <button
                            type="button"
                            onClick={() => setActiveLectureId(lec.id)}
                            className="flex-1 text-left"
                          >
                            <p className="font-semibold text-ink">
                              {lec.title}
                            </p>
                            <p className="mt-1 flex items-center gap-2 text-xs text-muted">
                              {lec.content_type === "VID" ? (
                                <PlayCircle className="h-3.5 w-3.5" />
                              ) : lec.content_type === "QUIZ" ? (
                                <HelpCircle className="h-3.5 w-3.5 text-brand-ink" />
                              ) : (
                                <FileText className="h-3.5 w-3.5" />
                              )}
                              <span>{formatDuration(lec.duration_sec)}</span>
                            </p>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
