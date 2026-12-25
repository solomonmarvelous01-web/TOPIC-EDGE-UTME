import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ExternalLink,
  History,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { UserProfile } from '../types';
import {
  type AiHistoryMessage,
  isSupabaseConfigured,
  supabaseFetchAiHistory,
  supabaseSaveAiHistory,
} from '../lib/supabase';

interface AIAssistantPanelProps {
  user: UserProfile | null;
  onRequireLogin: () => void;
}

const QUICK_PROMPTS = [
  'Who scored the highest in the latest competition?',
  'What was the overall pass percentage?',
  'Who has improved the most across competitions?',
  'Which students appear likely to perform well next?',
  'What is the difference between mitosis and meiosis?',
  'When will the next JAMB examination take place?',
];

function getLocalHistoryKey(uid?: string): string {
  return `topicedge_ai_assistant_history_${uid || 'guest'}`;
}

function loadLocalHistory(uid?: string): AiHistoryMessage[] {
  try {
    const raw = localStorage.getItem(getLocalHistoryKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalHistory(uid: string | undefined, items: AiHistoryMessage[]) {
  try {
    localStorage.setItem(getLocalHistoryKey(uid), JSON.stringify(items.slice(-60)));
  } catch {
    // Ignore storage quota issues
  }
}

export function AIAssistantPanel({ user, onRequireLogin }: AIAssistantPanelProps) {
  const [messages, setMessages] = useState<AiHistoryMessage[]>(() =>
    loadLocalHistory(user?.uid)
  );
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const local = loadLocalHistory(user?.uid);
    setMessages(local);
    if (!user?.uid || !isSupabaseConfigured) return;
    let cancelled = false;
    void supabaseFetchAiHistory(user.uid).then((remote) => {
      if (cancelled || remote.length === 0) return;
      setMessages(remote);
      saveLocalHistory(user.uid, remote);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, loading]);

  const submitQuestion = async (rawQuestion?: string) => {
    const question = (rawQuestion ?? input).trim();
    if (!question || loading) return;
    if (!user) {
      onRequireLogin();
      return;
    }

    setError('');
    setInput('');
    setLoading(true);

    try {
      const resp = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          history: messages.slice(-4).map((m) => ({
            question: m.question,
            answer: m.answer,
          })),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        answer?: string;
        sources?: Array<{ url: string; title?: string }>;
        googleSearchUrl?: string;
        error?: string;
      };

      if (!resp.ok || !data.answer) {
        setError(
          data.error ||
            'Could not generate an answer right now. Please try again in a moment.'
        );
        setLoading(false);
        return;
      }

      const entry: AiHistoryMessage = {
        id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        userId: user.uid,
        question,
        answer: data.answer,
        sources: Array.isArray(data.sources) ? data.sources : [],
        googleSearchUrl:
          data.googleSearchUrl ||
          `https://www.google.com/search?q=${encodeURIComponent(question)}`,
        createdAt: Date.now(),
      };

      setMessages((prev) => {
        const next = [...prev, entry];
        saveLocalHistory(user.uid, next);
        return next;
      });

      if (isSupabaseConfigured) {
        void supabaseSaveAiHistory(entry);
      }
    } catch {
      setError('Network error while contacting the AI Question Assistant. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const clearLocalHistory = () => {
    setMessages([]);
    saveLocalHistory(user?.uid, []);
  };

  return (
    <div className="rounded-2xl border border-[#CBD5E1] bg-white overflow-hidden shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#0B1F3A] px-5 py-4 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4A017] text-[#0B1F3A]">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              TopicEdge AI Question Assistant
            </h2>
            <p className="text-xs text-[#CBD5E1]">
              Ask about real Saturday competition results, academic topics, or current JAMB updates.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            <History className="h-3.5 w-3.5" />
            History ({messages.length})
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearLocalHistory}
              className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-2.5 py-1.5 text-xs font-semibold text-[#CBD5E1] hover:bg-white/10 hover:text-white"
              title="Clear visible chat history"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Optional History Drawer */}
      {showHistory && (
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
          <div className="text-xs font-bold uppercase tracking-wider text-[#475569] mb-2">
            Your Previous Questions
          </div>
          {messages.length === 0 ? (
            <p className="text-xs text-[#64748B]">No previous questions recorded yet.</p>
          ) : (
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {[...messages].reverse().map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setInput(m.question);
                    setShowHistory(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-left text-xs text-[#0B1F3A] hover:border-[#0B1F3A]"
                >
                  <span className="truncate font-medium">{m.question}</span>
                  <span className="shrink-0 text-[10px] text-[#64748B] tabular-nums">
                    {new Date(m.createdAt).toLocaleDateString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Conversational Thread */}
      <div className="h-[46vh] min-h-[320px] max-h-[540px] overflow-y-auto bg-[#F8FAFC] p-4 sm:p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="space-y-4 py-4">
            <div className="mx-auto max-w-lg text-center">
              <Sparkles className="mx-auto h-8 w-8 text-[#D4A017]" />
              <h3 className="mt-2 font-display text-base font-bold text-[#0B1F3A]">
                How can I help you prepare today?
              </h3>
              <p className="mt-1 text-xs text-[#475569]">
                Ask about live competition standings, pass percentages, student improvement,
                biology/chemistry/physics/maths/English questions, or JAMB updates.
                All competition answers use verified database records without exposing private
                account information.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void submitQuestion(q)}
                  className="rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-[#0B1F3A] transition hover:border-[#0B1F3A] hover:bg-[#EEF2F7]"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="space-y-2.5">
              {/* Student Message */}
              <div className="flex justify-end">
                <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tr-sm bg-[#0B1F3A] px-4 py-2.5 text-sm text-white shadow-sm">
                  <div className="text-[10px] font-bold text-[#FDE047] mb-0.5">
                    {user?.fullName || 'You'} ·{' '}
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{m.question}</p>
                </div>
              </div>

              {/* AI Response */}
              <div className="flex justify-start gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D4A017] text-[#0B1F3A]">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-tl-sm border border-[#CBD5E1] bg-white px-4 py-3 text-sm text-[#0F172A] shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                    <span>TopicEdge AI Assistant</span>
                  </div>
                  <div className="whitespace-pre-wrap leading-relaxed text-[13px] sm:text-sm">
                    {m.answer}
                  </div>
                  {(m.sources.length > 0 || m.googleSearchUrl) && (
                    <div className="border-t border-[#E2E8F0] pt-2 flex flex-wrap gap-1.5">
                      {m.sources.map((src, idx) => (
                        <a
                          key={`${src.url}-${idx}`}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[11px] font-semibold text-[#0B1F3A] hover:bg-[#EEF2F7]"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0 text-[#D4A017]" />
                          <span className="max-w-[180px] truncate">
                            {src.title || 'Verified Source'}
                          </span>
                        </a>
                      ))}
                      {m.googleSearchUrl && (
                        <a
                          href={m.googleSearchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-900 hover:bg-sky-100"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          Verify on Google Search
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#475569]">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FEF9C3] text-[#0B1F3A]">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
            <span>Checking competition records and generating your answer...</span>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Error Bar */}
      {error && (
        <div className="border-t border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800">
          {error}
        </div>
      )}

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion();
        }}
        className="border-t border-[#E2E8F0] bg-white p-3 sm:p-4 flex items-end gap-2.5"
      >
        <textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submitQuestion();
            }
          }}
          placeholder={
            user
              ? 'Ask about competition scores, a JAMB topic, or exam dates...'
              : 'Sign in to ask the AI Question Assistant...'
          }
          className="flex-1 resize-none rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0B1F3A] focus:border-[#0B1F3A] focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || (!user ? false : !input.trim())}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0B1F3A] px-4 text-xs sm:text-sm font-bold text-[#FDE047] transition hover:bg-[#132E54] disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          <span>{user ? 'Send' : 'Sign In'}</span>
        </button>
      </form>
    </div>
  );
}
