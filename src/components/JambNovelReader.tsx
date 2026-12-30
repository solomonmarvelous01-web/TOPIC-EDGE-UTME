import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ListMusic,
  Loader2,
  Square,
  Volume2,
} from 'lucide-react';
import { JambNovel, JambNovelChapter } from '../types';
import { loadNovelChapterContent } from '../lib/novelsStore';

interface JambNovelReaderProps {
  novel: JambNovel;
  initialChapterId?: string | null;
  autoPlayFromStart?: boolean;
  onOpenCbtPractice?: () => void;
  onOpenQAStudy?: () => void;
  onBack: () => void;
}

const READ_STORAGE_PREFIX = 'topicedge_novel_read_v1_';

function loadReadChapterIds(novelId: string): string[] {
  try {
    const raw = window.localStorage.getItem(`${READ_STORAGE_PREFIX}${novelId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Splits a long chapter into natural sentence-sized chunks (<= 260 chars) so browser
 * SpeechSynthesis plays every single sentence smoothly without silent mid-chapter cutoffs.
 */
function splitIntoSpeechChunks(text: string): string[] {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const sentences = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [cleaned];
  const chunks: string[] = [];
  let buffer = '';
  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if (!buffer) {
      if (trimmed.length <= 260) {
        buffer = trimmed;
      } else {
        // Hard-wrap very long sentences on commas or spaces
        const words = trimmed.split(' ');
        for (const w of words) {
          if ((buffer + ' ' + w).trim().length > 260) {
            if (buffer) chunks.push(buffer);
            buffer = w;
          } else {
            buffer = buffer ? `${buffer} ${w}` : w;
          }
        }
      }
    } else if ((buffer + ' ' + trimmed).length <= 260) {
      buffer = `${buffer} ${trimmed}`;
    } else {
      chunks.push(buffer);
      buffer = trimmed;
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

export function JambNovelReader({
  novel,
  initialChapterId = null,
  autoPlayFromStart = false,
  onOpenCbtPractice,
  onOpenQAStudy,
  onBack,
}: JambNovelReaderProps) {
  const orderedChapters = useMemo(
    () => [...novel.chapters].sort((a, b) => a.chapterNumber - b.chapterNumber),
    [novel.chapters]
  );

  const [activeChapterId, setActiveChapterId] = useState<string | null>(() => {
    if (initialChapterId && orderedChapters.some((c) => c.id === initialChapterId)) {
      return initialChapterId;
    }
    return orderedChapters[0]?.id ?? null;
  });
  const [chapterCache, setChapterCache] = useState<Record<string, JambNovelChapter>>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [tocOpenMobile, setTocOpenMobile] = useState(false);
  const [fontScale, setFontScale] = useState<'sm' | 'base' | 'lg'>('base');
  const [readIds, setReadIds] = useState<string[]>(() => loadReadChapterIds(novel.id));
  const [speaking, setSpeaking] = useState(false);
  const [playAllMode, setPlayAllMode] = useState(Boolean(autoPlayFromStart));

  const playSessionRef = useRef(0);
  const playAllModeRef = useRef(Boolean(autoPlayFromStart));
  const autoStartTriggeredRef = useRef(false);
  const orderedChaptersRef = useRef(orderedChapters);
  orderedChaptersRef.current = orderedChapters;

  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    playAllModeRef.current = playAllMode;
  }, [playAllMode]);

  const stopSpeech = useCallback((exitPlayAll = true) => {
    playSessionRef.current += 1;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    setSpeaking(false);
    if (exitPlayAll) {
      playAllModeRef.current = false;
      setPlayAllMode(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      stopSpeech(true);
    };
  }, [stopSpeech]);

  useEffect(() => {
    if (!activeChapterId && orderedChapters[0]) {
      setActiveChapterId(orderedChapters[0].id);
    }
  }, [activeChapterId, orderedChapters]);

  useEffect(() => {
    if (!activeChapterId || chapterCache[activeChapterId]) return;
    let cancelled = false;
    setLoading(true);
    setErrorMsg('');
    loadNovelChapterContent(novel.id, activeChapterId)
      .then((chapter) => {
        if (cancelled) return;
        if (!chapter) {
          setErrorMsg('Could not load this chapter right now. Please try again.');
          return;
        }
        setChapterCache((prev) => ({
          ...prev,
          [activeChapterId]: chapter,
        }));
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Network issue while loading this chapter.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [novel.id, activeChapterId, chapterCache]);

  const markReadId = useCallback(
    (chapterId: string) => {
      setReadIds((prev) => {
        if (prev.includes(chapterId)) return prev;
        const next = [...prev, chapterId];
        try {
          window.localStorage.setItem(`${READ_STORAGE_PREFIX}${novel.id}`, JSON.stringify(next));
        } catch {
          // ignore quota errors
        }
        return next;
      });
    },
    [novel.id]
  );

  const toggleMarkRead = (chapterId: string) => {
    setReadIds((prev) => {
      const next = prev.includes(chapterId)
        ? prev.filter((id) => id !== chapterId)
        : [...prev, chapterId];
      try {
        window.localStorage.setItem(`${READ_STORAGE_PREFIX}${novel.id}`, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };

  const speakChapter = useCallback(
    (chapter: JambNovelChapter, continueToNext: boolean) => {
      if (!speechSupported) return;
      const mySession = playSessionRef.current + 1;
      playSessionRef.current = mySession;
      playAllModeRef.current = continueToNext;
      setPlayAllMode(continueToNext);

      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }

      const fullScript = `Chapter ${chapter.chapterNumber}. ${chapter.title}. ${chapter.content}`;
      const chunks = splitIntoSpeechChunks(fullScript);
      if (chunks.length === 0) {
        setSpeaking(false);
        return;
      }

      setSpeaking(true);
      let idx = 0;

      const speakNextChunk = () => {
        if (playSessionRef.current !== mySession) return;
        if (idx >= chunks.length) {
          markReadId(chapter.id);
          if (playAllModeRef.current) {
            const list = orderedChaptersRef.current;
            const currentPos = list.findIndex((c) => c.id === chapter.id);
            if (currentPos >= 0 && currentPos + 1 < list.length) {
              const nextCh = list[currentPos + 1];
              setActiveChapterId(nextCh.id);
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
          }
          playAllModeRef.current = false;
          setPlayAllMode(false);
          setSpeaking(false);
          return;
        }
        const utt = new SpeechSynthesisUtterance(chunks[idx]);
        idx += 1;
        utt.rate = 0.98;
        utt.onend = () => {
          if (playSessionRef.current !== mySession) return;
          speakNextChunk();
        };
        utt.onerror = () => {
          if (playSessionRef.current !== mySession) return;
          // Continue gracefully on rare transient utterance errors
          if (idx < chunks.length) speakNextChunk();
          else {
            playAllModeRef.current = false;
            setPlayAllMode(false);
            setSpeaking(false);
          }
        };
        window.speechSynthesis.speak(utt);
      };

      speakNextChunk();
    },
    [speechSupported, markReadId]
  );

  const activeIdx = orderedChapters.findIndex((c) => c.id === activeChapterId);
  const activeMeta = activeIdx >= 0 ? orderedChapters[activeIdx] : null;
  const activeChapter = activeChapterId ? chapterCache[activeChapterId] : null;
  const readSet = useMemo(() => new Set(readIds), [readIds]);

  // Automatically start continuous playback when chapter finishes loading in Play All mode
  useEffect(() => {
    if (!speechSupported || !activeChapter) return;
    if (playAllModeRef.current && !speaking) {
      speakChapter(activeChapter, true);
    } else if (autoPlayFromStart && !autoStartTriggeredRef.current) {
      autoStartTriggeredRef.current = true;
      speakChapter(activeChapter, true);
    }
  }, [activeChapter, speechSupported, speaking, autoPlayFromStart, speakChapter]);

  const toggleReadAloud = () => {
    if (!speechSupported || !activeChapter) return;
    if (speaking && !playAllMode) {
      stopSpeech(true);
      return;
    }
    speakChapter(activeChapter, false);
  };

  const togglePlayAll = () => {
    if (!speechSupported || orderedChapters.length === 0) return;
    if (playAllMode && speaking) {
      stopSpeech(true);
      return;
    }
    playAllModeRef.current = true;
    setPlayAllMode(true);
    if (activeChapter) {
      speakChapter(activeChapter, true);
    } else if (orderedChapters[0]) {
      setActiveChapterId(orderedChapters[0].id);
    }
  };

  const selectChapter = (id: string) => {
    stopSpeech(true);
    setActiveChapterId(id);
    setTocOpenMobile(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const fontClass =
    fontScale === 'sm'
      ? 'text-[14.5px] leading-relaxed'
      : fontScale === 'lg'
      ? 'text-[18.5px] leading-loose'
      : 'text-[16px] leading-[1.85]';

  const paragraphs = useMemo(() => {
    if (!activeChapter?.content) return [];
    return activeChapter.content
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [activeChapter]);

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#071529] text-[#F8FAFC]">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E3A5F] pb-4">
          <div className="flex items-center gap-3 text-sm min-w-0">
            <button
              type="button"
              onClick={() => {
                stopSpeech(true);
                onBack();
              }}
              className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-[#CBD5E1] transition hover:text-[#FDE047] whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              All Books &amp; Novels
            </button>
            <span className="text-[#1E3A5F]">/</span>
            <span className="truncate font-semibold text-white">{novel.title}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenCbtPractice && (
              <button
                type="button"
                onClick={() => {
                  stopSpeech(true);
                  onOpenCbtPractice();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#D4A017]/60 bg-[#132B4F] px-2.5 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#D4A017] hover:text-[#071529] whitespace-nowrap"
              >
                CBT Practice
              </button>
            )}
            {onOpenQAStudy && (
              <button
                type="button"
                onClick={() => {
                  stopSpeech(true);
                  onOpenQAStudy();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#0B1F3A] px-2.5 py-2 text-xs font-bold text-[#F8FAFC] hover:border-[#D4A017] whitespace-nowrap"
              >
                Q&amp;A Study
              </button>
            )}
            <button
              type="button"
              onClick={() => setTocOpenMobile((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#0B1F3A] px-3 py-2 text-xs font-semibold text-[#F8FAFC] whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#FDE047]" />
              {tocOpenMobile ? 'Hide Chapters' : 'Chapters'}
            </button>
            <div className="inline-flex items-center rounded-lg border border-[#1E3A5F] bg-[#0B1F3A] p-0.5 text-xs font-bold">
              {(['sm', 'base', 'lg'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontScale(sz)}
                  className={`rounded-md px-2 py-1 transition ${
                    fontScale === sz
                      ? 'bg-[#D4A017] text-[#071529]'
                      : 'text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {sz === 'sm' ? 'A-' : sz === 'base' ? 'A' : 'A+'}
                </button>
              ))}
            </div>
            {speechSupported && orderedChapters.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={togglePlayAll}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition whitespace-nowrap ${
                    playAllMode && speaking
                      ? 'bg-[#D4A017] text-[#071529]'
                      : 'bg-[#132B4F] border border-[#D4A017]/60 text-[#FDE047] hover:bg-[#D4A017] hover:text-[#071529]'
                  }`}
                >
                  {playAllMode && speaking ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <ListMusic className="h-3.5 w-3.5" />
                  )}
                  {playAllMode && speaking
                    ? `Stop All (Ch.${activeIdx + 1}/${orderedChapters.length})`
                    : 'Play All'}
                </button>
                {activeChapter && (
                  <button
                    type="button"
                    onClick={toggleReadAloud}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition whitespace-nowrap ${
                      speaking && !playAllMode
                        ? 'bg-[#D4A017] text-[#071529]'
                        : 'border border-[#1E3A5F] bg-[#0B1F3A] text-[#FDE047] hover:border-[#D4A017]'
                    }`}
                  >
                    {speaking && !playAllMode ? (
                      <Square className="h-3 w-3 fill-current" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                    {speaking && !playAllMode ? 'Stop' : 'Listen'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[290px_1fr]">
          {/* Sidebar: Cover + Chapter List */}
          <aside className={`${tocOpenMobile ? 'block' : 'hidden'} lg:block space-y-4`}>
            <div className="rounded-xl border border-[#1E3A5F] bg-[#0B1F3A] p-4 space-y-3">
              <div className="flex gap-3">
                <div className="h-24 w-[68px] shrink-0 overflow-hidden rounded-lg bg-[#071529] ring-1 ring-[#1E3A5F] flex items-center justify-center">
                  {novel.coverUrl ? (
                    <img
                      src={novel.coverUrl}
                      alt={`${novel.title} cover`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <BookOpen className="h-6 w-6 text-[#FDE047]" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-bold text-white leading-snug">
                    {novel.title}
                  </h2>
                  {novel.author && (
                    <p className="mt-0.5 text-xs text-[#CBD5E1]">{novel.author}</p>
                  )}
                  {novel.examYear && (
                    <p className="mt-1 text-[11px] font-semibold text-[#FDE047]">
                      {novel.examYear}
                    </p>
                  )}
                </div>
              </div>
              {novel.description && (
                <p className="text-xs leading-relaxed text-[#CBD5E1]">{novel.description}</p>
              )}
              <div className="border-t border-[#1E3A5F] pt-2.5 text-[11px] text-[#94A3B8]">
                {readIds.length} of {orderedChapters.length} chapters read
              </div>
            </div>

            <div className="rounded-xl border border-[#1E3A5F] bg-[#0B1F3A] p-2 space-y-1">
              {orderedChapters.length === 0 ? (
                <div className="p-3 text-xs text-[#94A3B8]">No chapters published yet.</div>
              ) : (
                orderedChapters.map((ch) => {
                  const active = ch.id === activeChapterId;
                  const done = readSet.has(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => selectChapter(ch.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-xs transition ${
                        active
                          ? 'bg-[#D4A017] font-bold text-[#071529]'
                          : 'text-[#E2E8F0] hover:bg-[#132B4F]'
                      }`}
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-mono mr-1.5">Ch.{ch.chapterNumber}</span>
                        {ch.title}
                      </span>
                      {done && (
                        <CheckCircle2
                          className={`h-3.5 w-3.5 shrink-0 ${
                            active ? 'text-[#071529]' : 'text-emerald-400'
                          }`}
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Main Chapter Reader */}
          <article className="rounded-2xl border border-[#1E3A5F] bg-[#0B1F3A] p-6 sm:p-10">
            {orderedChapters.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#CBD5E1]">
                Chapters for this novel are being uploaded soon. Check back shortly!
              </div>
            ) : loading ? (
              <div className="flex items-center justify-center gap-2 py-20 text-sm text-[#CBD5E1]">
                <Loader2 className="h-5 w-5 animate-spin text-[#FDE047]" />
                Opening chapter…
              </div>
            ) : errorMsg ? (
              <div className="py-12 text-center text-sm text-red-300">{errorMsg}</div>
            ) : activeChapter && activeMeta ? (
              <div className="mx-auto max-w-[68ch] space-y-6">
                <header className="border-b border-[#1E3A5F] pb-5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#FDE047]">
                    Chapter {activeChapter.chapterNumber} · ~
                    {Math.max(1, Math.round(activeChapter.wordCount / 220))} min read
                  </div>
                  <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-white">
                    {activeChapter.title}
                  </h1>
                  {activeChapter.summary && (
                    <p className="mt-3 rounded-xl border border-[#1E3A5F] bg-[#071529] p-4 text-sm leading-relaxed text-[#CBD5E1]">
                      <strong className="text-[#FDE047]">Summary: </strong>
                      {activeChapter.summary}
                    </p>
                  )}
                </header>

                <div className={`space-y-5 text-[#E2E8F0] ${fontClass}`}>
                  {paragraphs.map((para, idx) => (
                    <p key={idx} className="whitespace-pre-line">
                      {para}
                    </p>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E3A5F] pt-6">
                  <button
                    type="button"
                    disabled={activeIdx <= 0}
                    onClick={() => activeIdx > 0 && selectChapter(orderedChapters[activeIdx - 1].id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#071529] px-4 py-2 text-xs font-bold text-[#F8FAFC] hover:border-[#D4A017] disabled:opacity-40"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Previous Chapter
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleMarkRead(activeMeta.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition ${
                      readSet.has(activeMeta.id)
                        ? 'bg-emerald-600 text-white'
                        : 'border border-[#D4A017] text-[#FDE047] hover:bg-[#D4A017] hover:text-[#071529]'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {readSet.has(activeMeta.id) ? 'Chapter Read' : 'Mark as Read'}
                  </button>

                  <button
                    type="button"
                    disabled={activeIdx >= orderedChapters.length - 1}
                    onClick={() =>
                      activeIdx < orderedChapters.length - 1 &&
                      selectChapter(orderedChapters[activeIdx + 1].id)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A017] px-4 py-2 text-xs font-bold text-[#071529] hover:bg-[#EAB308] disabled:opacity-40"
                  >
                    Next Chapter
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
          </article>
        </div>
      </div>
    </div>
  );
}
