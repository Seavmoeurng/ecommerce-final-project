"use client";

import React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { QuizManageResponse } from "@/lib/types";
import { useI18n } from "@/contexts/LanguageContext";

const MIN_OPTION_FIELDS = 4;

export interface QuizDraftQuestion {
  /** Kept when editing, so answers stay matched to the same question. */
  id?: string;
  question: string;
  options: string[];
  correct_index: number;
}

export interface QuizDraft {
  passingScore: number;
  questions: QuizDraftQuestion[];
}

const emptyQuestion = (): QuizDraftQuestion => ({
  question: "",
  options: Array<string>(MIN_OPTION_FIELDS).fill(""),
  correct_index: 0,
});

export const emptyQuizDraft = (): QuizDraft => ({
  passingScore: 70,
  questions: [emptyQuestion()],
});

export function toQuizDraft(quiz: QuizManageResponse): QuizDraft {
  return {
    passingScore: quiz.passing_score,
    questions: quiz.questions_payload.map((q) => ({
      id: q.id,
      question: q.question,
      options: [
        ...q.options,
        ...Array<string>(Math.max(0, MIN_OPTION_FIELDS - q.options.length)).fill(""),
      ],
      correct_index: q.correct_index,
    })),
  };
}

/** Returns the API payload, or a message saying what is missing. */
export function buildQuizPayload(
  draft: QuizDraft
): { payload: object; error?: undefined } | { payload?: undefined; error: string } {
  const filled = draft.questions.filter((q) => q.question.trim());
  if (filled.length === 0) return { error: "Add at least one quiz question." };

  const usedIds = new Set(filled.map((q) => q.id).filter(Boolean));
  let nextId = 1;
  const newId = () => {
    while (usedIds.has(`q${nextId}`)) nextId += 1;
    usedIds.add(`q${nextId}`);
    return `q${nextId}`;
  };

  const questions = [];
  for (const q of filled) {
    const options = q.options.map((o) => o.trim());
    if (options.filter(Boolean).length < 2) {
      return { error: `"${q.question.trim()}" needs at least two answer options.` };
    }
    if (!options[q.correct_index]) {
      return { error: `Choose the correct answer for "${q.question.trim()}".` };
    }
    questions.push({
      id: q.id ?? newId(),
      question: q.question.trim(),
      options: options.filter(Boolean),
      // Blank options are dropped, so shift the index to match.
      correct_index: options.slice(0, q.correct_index).filter(Boolean).length,
    });
  }
  return { payload: { passing_score: draft.passingScore, questions_payload: questions } };
}

export function QuizEditor({
  draft,
  onChange,
}: {
  draft: QuizDraft;
  onChange: (draft: QuizDraft) => void;
}) {
  const { t } = useI18n();
  const groupId = React.useId();
  const updateQuestion = (index: number, patch: Partial<QuizDraftQuestion>) =>
    onChange({
      ...draft,
      questions: draft.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)),
    });

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold text-ink">
          {t("Quiz Questions ({0})", draft.questions.length)}
        </span>
        <label className="flex items-center gap-2 text-xs font-semibold">
          {t("Passing %:")}
          <input
            type="number"
            min={1}
            max={100}
            value={draft.passingScore}
            onChange={(e) => onChange({ ...draft, passingScore: Number(e.target.value) || 70 })}
            className="w-16 rounded-xl border border-field bg-card px-2 py-1 text-xs"
          />
        </label>
      </div>

      {draft.questions.map((q, qIdx) => (
        <div key={qIdx} className="space-y-2 rounded-xl border border-line bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <Input
              value={q.question}
              onChange={(e) => updateQuestion(qIdx, { question: e.target.value })}
              placeholder={t("Question {0}", qIdx + 1)}
              className="h-9 text-xs"
            />
            {draft.questions.length > 1 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...draft,
                    questions: draft.questions.filter((_, i) => i !== qIdx),
                  })
                }
              >
                {t("Remove")}
              </Button>
            ) : null}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((opt, oIdx) => (
              <div key={oIdx} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name={`${groupId}_correct_${qIdx}`}
                  checked={q.correct_index === oIdx}
                  onChange={() => updateQuestion(qIdx, { correct_index: oIdx })}
                  title={t("Mark as correct answer")}
                />
                <Input
                  value={opt}
                  onChange={(e) =>
                    updateQuestion(qIdx, {
                      options: q.options.map((o, i) => (i === oIdx ? e.target.value : o)),
                    })
                  }
                  placeholder={t("Option {0}{1}", oIdx + 1, oIdx < 2 ? t(" (required)") : "")}
                  className="h-8 text-xs"
                />
              </div>
            ))}
          </div>
        </div>
      ))}

      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => onChange({ ...draft, questions: [...draft.questions, emptyQuestion()] })}
      >
        <Plus className="mr-1 h-3.5 w-3.5" />{" "}{t("Add Question")}
      </Button>
    </div>
  );
}
