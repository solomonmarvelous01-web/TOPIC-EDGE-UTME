import { memo, useEffect, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { OptionKey, Question, QuestionStatus, SubjectId, SubjectMeta, Topic } from '../types';

interface QuestionEditModalProps {
  question: Question;
  subjects: SubjectMeta[];
  topics: Topic[];
  singleExpBusyId: string | null;
  onClose: () => void;
  onSave: (updated: Question) => void;
  onAutoWriteSummary: (
    draft: Question,
    onResult: (explanation: string) => void
  ) => void;
}

/**
 * Isolated local-state edit modal so typing into Option A–D, question text,
 * or explanation never triggers re-renders of the full AdminDashboard question list.
 */
export const QuestionEditModal = memo(function QuestionEditModal({
  question,
  subjects,
  topics,
  singleExpBusyId,
  onClose,
  onSave,
  onAutoWriteSummary,
}: QuestionEditModalProps) {
  const [draft, setDraft] = useState<Question>(() => ({
    ...question,
    options: { ...question.options },
  }));

  useEffect(() => {
    setDraft({
      ...question,
      options: { ...question.options },
    });
  }, [question]);

  const subjectTopics = useMemo(
    () =>
      topics
        .filter((t) => t.subjectId === draft.subjectId)
        .sort((a, b) => a.order - b.order),
    [topics, draft.subjectId]
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
          <h3 className="font-display text-base font-bold text-[#0B1F3A]">
            Edit Question Details
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#CBD5E1] p-1.5 text-[#475569] hover:bg-[#F1F5F9]"
            aria-label="Close edit modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <select
            value={draft.subjectId}
            onChange={(e) => {
              const sid = e.target.value as SubjectId;
              const firstTopic = topics.find((t) => t.subjectId === sid);
              setDraft((prev) => ({
                ...prev,
                subjectId: sid,
                topicId: firstTopic?.id || prev.topicId,
              }));
            }}
            className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={draft.topicId}
            onChange={(e) => setDraft((prev) => ({ ...prev, topicId: e.target.value }))}
            className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
          >
            {subjectTopics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.order}. {t.name}
              </option>
            ))}
          </select>
          <select
            value={draft.status}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, status: e.target.value as QuestionStatus }))
            }
            className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
          >
            <option value="draft">Draft (Awaiting Review)</option>
            <option value="approved">Approved (Live)</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
            Question Text
          </label>
          <textarea
            rows={3}
            value={draft.text}
            onChange={(e) => setDraft((prev) => ({ ...prev, text: e.target.value }))}
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
          />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {(['A', 'B', 'C', 'D'] as OptionKey[]).map((k) => (
            <div key={k}>
              <label className="block text-[11px] font-bold text-[#475569] mb-1">
                Option {k}
              </label>
              <input
                value={draft.options?.[k] || ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    options: { ...prev.options, [k]: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
            </div>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-bold text-[#475569] mb-1">
              Correct Answer
            </label>
            <select
              value={draft.correctAnswer}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, correctAnswer: e.target.value as OptionKey }))
              }
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold"
            >
              {(['A', 'B', 'C', 'D'] as OptionKey[]).map((k) => (
                <option key={k} value={k}>
                  Option {k}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#475569] mb-1">
              Exam Year (Optional)
            </label>
            <input
              value={draft.examYear ?? ''}
              onChange={(e) => {
                const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                setDraft((prev) => ({ ...prev, examYear: digits ? Number(digits) : null }));
              }}
              placeholder="e.g. 2023"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="block text-[11px] font-bold text-[#475569]">
              Summary Explanation
            </label>
            <button
              type="button"
              disabled={singleExpBusyId === draft.id || !draft.text.trim()}
              onClick={() =>
                onAutoWriteSummary(draft, (exp) =>
                  setDraft((prev) => (prev.id === draft.id ? { ...prev, explanation: exp } : prev))
                )
              }
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-[#EEF2F7] px-2.5 py-1 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#E2E8F0] disabled:opacity-60"
            >
              <Sparkles className="h-3 w-3" />
              {singleExpBusyId === draft.id ? 'Writing…' : 'Auto-Write Summary'}
            </button>
          </div>
          <textarea
            rows={3}
            value={draft.explanation}
            placeholder="Brief 1–2 sentence summary explaining why the correct answer is right..."
            onChange={(e) => setDraft((prev) => ({ ...prev, explanation: e.target.value }))}
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-bold text-[#0B1F3A]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (!draft.text.trim()) return;
              onSave({
                ...draft,
                text: draft.text.trim(),
                explanation:
                  draft.explanation.trim() || `Correct answer is ${draft.correctAnswer}.`,
              });
            }}
            className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
          >
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
});
