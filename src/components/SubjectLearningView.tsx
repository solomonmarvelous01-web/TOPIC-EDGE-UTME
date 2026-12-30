import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Headphones,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Square,
  Volume2,
} from 'lucide-react';
import bookBiology from '../assets/images/book_biology_1797858160878.jpg';
import bookChemistry from '../assets/images/book_chemistry_1797858161210.jpg';
import bookPhysics from '../assets/images/book_physics_1797858161776.jpg';
import bookEnglish from '../assets/images/book_english_1797858160831.jpg';
import bookMathematics from '../assets/images/book_mathematics_1797858162026.jpg';
import {
  Entitlement,
  JambNovel,
  Question,
  StudyLesson,
  SubjectId,
  SubjectMeta,
  Topic,
} from '../types';
import { BUILTIN_LESSONS_MAP } from '../data/textbookLessons';
import { formatNaira, isEntitlementActive } from '../utils/topicEdgeLogic';
import { downloadStudyLessonPdf } from '../utils/pdfQuestionTools';
import { buildChapterSegments, SpeechSegment } from '../utils/speechText';
import { getAuthIdToken } from '../lib/firebase';
import { loadMergedNovels } from '../lib/novelsStore';
import { supabaseSubscribeJambNovels } from '../lib/supabase';
import { useOnlineStatus } from '../hooks/usePWA';
import { Logo } from './Logo';
import { MathText } from './MathText';
import { JambNovelReader } from './JambNovelReader';
import { AdminNovelsManager } from './AdminNovelsManager';

const BOOK_COVERS: Record<SubjectId, string> = {
  biology: bookBiology,
  chemistry: bookChemistry,
  physics: bookPhysics,
  english: bookEnglish,
  mathematics: bookMathematics,
};

const READ_PROGRESS_KEY = 'topicedge_read_chapters_v1';
const SPEED_OPTIONS = [0.85, 1, 1.25, 1.5] as const;

function loadReadChapters(): string[] {
  try {
    const raw = localStorage.getItem(READ_PROGRESS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

interface SubjectLearningViewProps {
  subjects: SubjectMeta[];
  topics: Topic[];
  entitlements: Entitlement[];
  questions?: Question[];
  onBulkImportQuestions?: (list: Question[]) => void;
  isAdmin: boolean;
  initialSubjectId?: SubjectId | null;
  onUnlockSubject: (subjectId: SubjectId) => void;
  onOpenPracticeForTopic: (subjectId: SubjectId, topicId: string) => void;
  onOpenQAForTopic?: (subjectId: SubjectId, topicId?: string | null) => void;
  onOpenCbtHub: (subjectId?: SubjectId) => void;
}

export function SubjectLearningView({
  subjects,
  topics,
  entitlements,
  questions = [],
  onBulkImportQuestions,
  isAdmin,
  initialSubjectId = null,
  onUnlockSubject,
  onOpenPracticeForTopic,
  onOpenQAForTopic,
  onOpenCbtHub,
}: SubjectLearningViewProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId | null>(initialSubjectId);
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [serverCachedIds, setServerCachedIds] = useState<Set<string>>(new Set());
  // Pre-seed immediately with all 70 written textbook chapters so reading opens with zero wait.
  const [lessonsByTopic, setLessonsByTopic] = useState<Record<string, StudyLesson>>(() => ({
    ...BUILTIN_LESSONS_MAP,
  }));
  const [loadingLesson, setLoadingLesson] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [lessonError, setLessonError] = useState('');
  const [readIds, setReadIds] = useState<string[]>(() => loadReadChapters());
  const isOnline = useOnlineStatus();
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [tocOpenMobile, setTocOpenMobile] = useState(false);

  // Voice Learning (Web Speech API) state
  const [speechSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window
  );
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const [speechRate, setSpeechRate] = useState<number>(1);
  const [speechStatus, setSpeechStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);
  const [activeSegmentLabel, setActiveSegmentLabel] = useState<string>('');

  const playbackTokenRef = useRef<number>(0);
  const segmentsRef = useRef<SpeechSegment[]>([]);
  const currentSegIdxRef = useRef<number>(0);
  const speechRateRef = useRef<number>(1);
  const selectedVoiceURIRef = useRef<string>('');
  const availableVoicesRef = useRef<SpeechSynthesisVoice[]>([]);

  speechRateRef.current = speechRate;
  selectedVoiceURIRef.current = selectedVoiceURI;
  availableVoicesRef.current = availableVoices;

  const now = Date.now();

  useEffect(() => {
    if (initialSubjectId) {
      setSelectedSubjectId(initialSubjectId);
    }
  }, [initialSubjectId]);

  const [jambNovels, setJambNovels] = useState<JambNovel[]>([]);
  const [selectedNovel, setSelectedNovel] = useState<JambNovel | null>(null);
  const [selectedNovelChapterId, setSelectedNovelChapterId] = useState<string | null>(null);
  const [autoPlayNovel, setAutoPlayNovel] = useState(false);
  const [novelManagerOpen, setNovelManagerOpen] = useState(false);

  const loadJambNovels = useCallback(() => {
    void loadMergedNovels({ includeDrafts: isAdmin })
      .then(({ novels }) => {
        setJambNovels(novels);
      })
      .catch(() => {});
  }, [isAdmin]);

  // Discover any admin-regenerated chapters cached on the server + JAMB Novels shelf
  useEffect(() => {
    fetch('/api/learning/lessons')
      .then((res) => (res.ok ? res.json() : { availableTopicIds: [] }))
      .then((data) => {
        if (Array.isArray(data.availableTopicIds)) {
          setServerCachedIds(new Set(data.availableTopicIds));
        }
      })
      .catch(() => {});
    loadJambNovels();
    const unsubNovels = supabaseSubscribeJambNovels(() => {
      loadJambNovels();
    });
    const onFocus = () => loadJambNovels();
    window.addEventListener('focus', onFocus);
    return () => {
      unsubNovels();
      window.removeEventListener('focus', onFocus);
    };
  }, [loadJambNovels]);

  // Load available browser English voices (prioritising on-device voices so Voice Mode works offline!)
  useEffect(() => {
    if (!speechSupported) return;
    const loadVoices = () => {
      const all = window.speechSynthesis.getVoices();
      const english = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
      const pool = english.length > 0 ? english : all;
      // Sort on-device local voices first so they work reliably even with mobile data OFF
      const sorted = [...pool].sort((a, b) => Number(b.localService) - Number(a.localService));
      setAvailableVoices(sorted);
      setSelectedVoiceURI((prev) => {
        if (prev && sorted.some((v) => v.voiceURI === prev)) return prev;
        const localEnglish = sorted.filter((v) => v.localService);
        const target = localEnglish.length > 0 ? localEnglish : sorted;
        const preferred =
          target.find((v) => /en-ng|en-gb/i.test(v.lang)) ||
          target.find((v) => /en-us/i.test(v.lang)) ||
          target[0];
        return preferred ? preferred.voiceURI : '';
      });
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, [speechSupported]);

  const stopSpeech = useCallback(() => {
    playbackTokenRef.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel errors
      }
    }
    setSpeechStatus('idle');
    setActiveSegmentId(null);
    setActiveSegmentLabel('');
  }, []);

  // Cancel any active reading on unmount
  useEffect(() => {
    return () => {
      playbackTokenRef.current += 1;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  const readSet = useMemo(() => new Set(readIds), [readIds]);

  const toggleChapterRead = (topicId: string) => {
    setReadIds((prev) => {
      const next = prev.includes(topicId)
        ? prev.filter((id) => id !== topicId)
        : [...prev, topicId];
      try {
        localStorage.setItem(READ_PROGRESS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) || null,
    [subjects, selectedSubjectId]
  );

  const subjectTopics = useMemo(
    () =>
      selectedSubjectId
        ? topics
            .filter((t) => t.subjectId === selectedSubjectId)
            .sort((a, b) => a.order - b.order)
        : [],
    [topics, selectedSubjectId]
  );

  useEffect(() => {
    if (!selectedSubjectId) {
      setActiveTopicId(null);
      stopSpeech();
      return;
    }
    const stillValid = subjectTopics.some((t) => t.id === activeTopicId);
    if (!stillValid && subjectTopics.length > 0) {
      setActiveTopicId(subjectTopics[0].id);
    }
  }, [selectedSubjectId, subjectTopics, activeTopicId, stopSpeech]);

  const activeTopic = useMemo(
    () => subjectTopics.find((t) => t.id === activeTopicId) || null,
    [subjectTopics, activeTopicId]
  );

  const activeIndex = activeTopic
    ? subjectTopics.findIndex((t) => t.id === activeTopic.id)
    : -1;

  const isSubjectUnlocked = useMemo(() => {
    if (!selectedSubjectId) return false;
    if (isAdmin) return true;
    return entitlements.some(
      (e) => e.subjectId === selectedSubjectId && isEntitlementActive(e, now)
    );
  }, [selectedSubjectId, isAdmin, entitlements, now]);

  const isTopicAccessible = Boolean(activeTopic && (isSubjectUnlocked || activeTopic.isFree));

  // Stop speech whenever switching to a different chapter
  useEffect(() => {
    stopSpeech();
  }, [activeTopicId, stopSpeech]);

  // Overlay server-cached chapter if admin regenerated one for this topic
  const fetchedServerIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!activeTopic || !isTopicAccessible) {
      setLessonError('');
      setLoadingLesson(false);
      return;
    }
    const hasLocalLesson = Boolean(lessonsByTopic[activeTopic.id]);
    const shouldCheckServer =
      serverCachedIds.has(activeTopic.id) && !fetchedServerIdsRef.current.has(activeTopic.id);

    if (!shouldCheckServer) {
      setLessonError('');
      return;
    }

    fetchedServerIdsRef.current.add(activeTopic.id);
    let cancelled = false;
    if (!hasLocalLesson) setLoadingLesson(true);
    setLessonError('');

    fetch(`/api/learning/lessons/${encodeURIComponent(activeTopic.id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.lesson) {
          setLessonsByTopic((prev) => ({ ...prev, [activeTopic.id]: data.lesson }));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingLesson(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTopic, isTopicAccessible, serverCachedIds, lessonsByTopic]);

  const currentLesson = activeTopic ? lessonsByTopic[activeTopic.id] || null : null;

  const chapterSegments = useMemo(
    () => (currentLesson ? buildChapterSegments(currentLesson) : []),
    [currentLesson]
  );

  useEffect(() => {
    segmentsRef.current = chapterSegments;
  }, [chapterSegments]);

  const speakFromIndex = useCallback(
    (startIndex: number, continueThroughChapter = true) => {
      if (!speechSupported) return;
      const list = segmentsRef.current;
      if (startIndex < 0 || startIndex >= list.length) {
        stopSpeech();
        return;
      }

      playbackTokenRef.current += 1;
      const token = playbackTokenRef.current;

      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }

      const playSegment = (idx: number) => {
        if (playbackTokenRef.current !== token) return;
        const seg = segmentsRef.current[idx];
        if (!seg) {
          setSpeechStatus('idle');
          setActiveSegmentId(null);
          setActiveSegmentLabel('');
          return;
        }

        currentSegIdxRef.current = idx;
        setActiveSegmentId(seg.id);
        setActiveSegmentLabel(seg.label);
        setSpeechStatus('playing');

        const playAttempt = (useFallbackLocal: boolean) => {
          const utterance = new SpeechSynthesisUtterance(seg.text);
          utterance.rate = speechRateRef.current;
          utterance.pitch = 1;

          const voices = availableVoicesRef.current;
          const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
          let chosenVoice: SpeechSynthesisVoice | undefined;
          if (useFallbackLocal || offlineNow) {
            const selected = voices.find((v) => v.voiceURI === selectedVoiceURIRef.current);
            chosenVoice =
              selected && selected.localService && !useFallbackLocal
                ? selected
                : voices.find((v) => v.localService && v.lang.toLowerCase().startsWith('en')) ||
                  voices.find((v) => v.localService);
          } else {
            chosenVoice = voices.find((v) => v.voiceURI === selectedVoiceURIRef.current);
          }
          if (chosenVoice) {
            utterance.voice = chosenVoice;
          }

          utterance.onend = () => {
            if (playbackTokenRef.current !== token) return;
            if (continueThroughChapter && idx + 1 < segmentsRef.current.length) {
              playSegment(idx + 1);
            } else {
              setSpeechStatus('idle');
              setActiveSegmentId(null);
              setActiveSegmentLabel('');
            }
          };

          utterance.onerror = () => {
            if (playbackTokenRef.current !== token) return;
            if (!useFallbackLocal) {
              // Retry seamlessly with the device's built-in offline voice
              playAttempt(true);
              return;
            }
            setSpeechStatus('idle');
            setActiveSegmentId(null);
            setActiveSegmentLabel('');
          };

          window.speechSynthesis.speak(utterance);
        };

        playAttempt(false);
      };

      // Slight tick helps Safari/Chrome cleanly start after cancel()
      window.setTimeout(() => {
        if (playbackTokenRef.current === token) {
          playSegment(startIndex);
        }
      }, 40);
    },
    [speechSupported, stopSpeech]
  );

  const handleTogglePlayPause = () => {
    if (!speechSupported || chapterSegments.length === 0) return;
    if (speechStatus === 'playing') {
      try {
        window.speechSynthesis.pause();
        setSpeechStatus('paused');
      } catch {
        stopSpeech();
      }
      return;
    }
    if (speechStatus === 'paused') {
      try {
        window.speechSynthesis.resume();
        setSpeechStatus('playing');
      } catch {
        speakFromIndex(currentSegIdxRef.current, true);
      }
      return;
    }
    speakFromIndex(0, true);
  };

  const handlePlaySection = (segmentId: string) => {
    const idx = chapterSegments.findIndex((s) => s.id === segmentId);
    if (idx === -1) return;
    if (speechStatus === 'playing' && activeSegmentId === segmentId) {
      stopSpeech();
      return;
    }
    speakFromIndex(idx, true);
  };

  const handleRateChange = (nextRate: number) => {
    setSpeechRate(nextRate);
    speechRateRef.current = nextRate;
    if (speechStatus === 'playing') {
      speakFromIndex(currentSegIdxRef.current, true);
    }
  };

  const handleVoiceChange = (voiceURI: string) => {
    setSelectedVoiceURI(voiceURI);
    selectedVoiceURIRef.current = voiceURI;
    if (speechStatus === 'playing') {
      speakFromIndex(currentSegIdxRef.current, true);
    }
  };

  const handleGenerateLesson = async (topic: Topic, regenerate = false) => {
    stopSpeech();
    setGenerating(true);
    setLessonError('');
    try {
      const token = regenerate ? await getAuthIdToken() : null;
      const res = await fetch('/api/learning/generate-lesson', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          topicId: topic.id,
          subjectId: topic.subjectId,
          topicName: topic.name,
          subtopics: topic.subtopics,
          regenerate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.lesson) {
        setLessonError(
          data.error || 'Could not regenerate this study chapter right now. Please try again.'
        );
        return;
      }
      setLessonsByTopic((prev) => ({ ...prev, [topic.id]: data.lesson }));
      setServerCachedIds((prev) => {
        const next = new Set(prev);
        next.add(topic.id);
        return next;
      });
    } catch {
      setLessonError('Network issue while preparing this chapter. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const renderBookCover = (subj: SubjectMeta, className = '') => {
    if (imgErrors[subj.id]) {
      return (
        <div
          className={`flex flex-col items-center justify-center bg-[#0B1F3A] text-center p-4 ${className}`}
        >
          <BookOpen className="h-8 w-8 text-[#FDE047]" />
          <span className="mt-2 font-display text-sm font-bold text-white">{subj.name}</span>
        </div>
      );
    }
    return (
      <img
        src={BOOK_COVERS[subj.id]}
        alt={`${subj.name} learning textbook cover`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgErrors((prev) => ({ ...prev, [subj.id]: true }))}
        className={`object-cover ${className}`}
      />
    );
  };

  const SectionListenButton = ({ segmentId, title }: { segmentId: string; title: string }) => {
    if (!speechSupported) return null;
    const isPlayingThis = speechStatus === 'playing' && activeSegmentId === segmentId;
    return (
      <button
        type="button"
        onClick={() => handlePlaySection(segmentId)}
        aria-label={isPlayingThis ? `Stop reading ${title}` : `Listen to ${title}`}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
          isPlayingThis
            ? 'bg-[#D4A017] text-[#071529]'
            : 'border border-[#1E3A5F] bg-[#132B4F] text-[#FDE047] hover:border-[#D4A017]'
        }`}
      >
        {isPlayingThis ? <Square className="h-3 w-3 fill-current" /> : <Volume2 className="h-3.5 w-3.5" />}
        {isPlayingThis ? 'Stop' : 'Listen'}
      </button>
    );
  };

  if (selectedNovel) {
    return (
      <JambNovelReader
        novel={selectedNovel}
        initialChapterId={selectedNovelChapterId}
        autoPlayFromStart={autoPlayNovel}
        onOpenCbtPractice={() => {
          setSelectedNovel(null);
          setSelectedNovelChapterId(null);
          setAutoPlayNovel(false);
          onOpenPracticeForTopic('english', 'eng-novel');
        }}
        onOpenQAStudy={
          onOpenQAForTopic
            ? () => {
                setSelectedNovel(null);
                setSelectedNovelChapterId(null);
                setAutoPlayNovel(false);
                onOpenQAForTopic('english', 'eng-novel');
              }
            : undefined
        }
        onBack={() => {
          setSelectedNovel(null);
          setSelectedNovelChapterId(null);
          setAutoPlayNovel(false);
        }}
      />
    );
  }

  // ===========================================================================
  // LIBRARY VIEW — TopicEdge Dark Navy & Gold Subject Textbooks + JAMB Novels
  // ===========================================================================
  if (!selectedSubject) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#071529] text-[#F8FAFC]">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[#1E3A5F] pb-8">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-3">
                <Logo light compact />
                <span className="text-xs font-semibold tracking-wide text-[#FDE047]">
                  Subject Learning Textbooks
                </span>
              </div>
              <h1 className="mt-4 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
                Read or Listen to Every Subject Topic
              </h1>
              <p className="mt-3 text-[15px] leading-relaxed text-[#CBD5E1]">
                Short, clear textbook chapters covering every essential rule, definition, and
                formula across all 5 subjects — with built-in voice reading so you can learn
                hands-free anytime.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenCbtHub()}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-[#1E3A5F] bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-[#F8FAFC] transition hover:border-[#D4A017] hover:text-[#FDE047] whitespace-nowrap"
            >
              Go to CBT &amp; Practice
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {subjects.map((subj) => {
              const list = topics.filter((t) => t.subjectId === subj.id);
              const freeCount = list.filter((t) => t.isFree).length;
              const readCount = list.filter((t) => readSet.has(t.id)).length;
              const readyCount = list.filter((t) => Boolean(lessonsByTopic[t.id])).length;
              const pct = list.length > 0 ? Math.round((readCount / list.length) * 100) : 0;

              return (
                <div
                  key={subj.id}
                  onClick={() => setSelectedSubjectId(subj.id)}
                  className="group flex flex-col cursor-pointer rounded-xl border border-[#1E3A5F] bg-[#0B1F3A] p-4 transition hover:border-[#D4A017]"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-[#071529] ring-1 ring-[#1E3A5F]">
                    {renderBookCover(
                      subj,
                      'h-full w-full transition-transform duration-300 group-hover:scale-[1.03]'
                    )}
                  </div>

                  <div className="mt-4 flex flex-1 flex-col">
                    <div className="text-xs text-[#FDE047]/90 tabular-nums">
                      {readyCount} of {list.length} chapters ready
                      <span aria-hidden="true"> · </span>
                      {freeCount} free
                      <span aria-hidden="true"> · </span>
                      Voice audio
                    </div>
                    <h2 className="mt-1.5 font-display text-xl font-bold text-white">
                      {subj.name}
                    </h2>
                    <p className="mt-1 flex-1 text-sm leading-relaxed text-[#CBD5E1]">
                      {subj.description}
                    </p>

                    <div className="mt-4 pt-3 border-t border-[#1E3A5F]">
                      <div className="flex items-center justify-between text-xs text-[#94A3B8] tabular-nums">
                        <span>Reading progress</span>
                        <span className="text-[#E2E8F0]">
                          {readCount} of {list.length} read
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#132B4F]">
                        <div
                          className="h-full rounded-full bg-[#D4A017] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSubjectId(subj.id);
                      }}
                      className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4A017] px-4 py-2.5 text-sm font-bold text-[#071529] transition hover:bg-[#EAB308] whitespace-nowrap"
                    >
                      <BookOpen className="h-4 w-4" />
                      Open Book
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* JAMB Recommended Novels & Story Books Shelf */}
          <section className="mt-14 border-t border-[#1E3A5F] pt-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <div className="text-xs font-semibold tracking-wide text-[#FDE047]">
                  JAMB Recommended Literature &amp; Story Books
                </div>
                <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  Read Released JAMB Novels Chapter by Chapter
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#CBD5E1]">
                  Open any officially recommended JAMB novel to read comfortably chapter by chapter, adjust text size, or listen hands-free.
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setNovelManagerOpen((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#D4A017] px-4 py-2.5 text-sm font-bold text-[#071529] transition hover:bg-[#EAB308] whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  {novelManagerOpen ? 'Close Novel Manager' : 'Add / Manage Novels'}
                </button>
              )}
            </div>

            {isAdmin && novelManagerOpen && (
              <div className="mt-6 rounded-2xl bg-[#F8FAFC] p-4 sm:p-6 text-[#0F172A]">
                <AdminNovelsManager
                  questions={questions}
                  onBulkImportQuestions={onBulkImportQuestions}
                  onNovelsChanged={loadJambNovels}
                  onOpenNovel={(novel, autoPlay) => {
                    setSelectedNovelChapterId(null);
                    setAutoPlayNovel(Boolean(autoPlay));
                    setSelectedNovel(novel);
                    setNovelManagerOpen(false);
                  }}
                  onClose={() => {
                    setNovelManagerOpen(false);
                    loadJambNovels();
                  }}
                />
              </div>
            )}

            {jambNovels.length === 0 ? (
              <div className="mt-8 rounded-2xl border border-dashed border-[#1E3A5F] bg-[#0B1F3A]/60 p-8 text-center">
                <BookOpen className="mx-auto h-9 w-9 text-[#FDE047]" />
                <h3 className="mt-3 font-display text-base font-bold text-white">
                  JAMB Novels Shelf Ready
                </h3>
                <p className="mt-1 text-sm text-[#CBD5E1]">
                  {isAdmin
                    ? 'Click "Add / Manage Novels" above to upload the front cover photo and chapters of any released JAMB novel.'
                    : 'Recommended JAMB novels and chapters will appear here as soon as they are uploaded.'}
                </p>
                <button
                  type="button"
                  onClick={() => loadJambNovels()}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#132B4F] px-3.5 py-2 text-xs font-bold text-[#FDE047] transition hover:border-[#D4A017]"
                >
                  Refresh Novels
                </button>
              </div>
            ) : (
              <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
                {jambNovels.map((novel) => (
                  <div
                    key={novel.id}
                    onClick={() => setSelectedNovel(novel)}
                    className="group flex flex-col cursor-pointer rounded-xl border border-[#1E3A5F] bg-[#0B1F3A] p-4 transition hover:border-[#D4A017]"
                  >
                    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-[#071529] ring-1 ring-[#1E3A5F] flex flex-col items-center justify-center text-center">
                      {novel.coverUrl ? (
                        <img
                          src={novel.coverUrl}
                          alt={`${novel.title} front cover`}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="p-6">
                          <BookOpen className="mx-auto h-10 w-10 text-[#FDE047]" />
                          <div className="mt-3 font-display text-lg font-bold text-white">
                            {novel.title}
                          </div>
                          {novel.author && (
                            <div className="mt-1 text-xs text-[#CBD5E1]">{novel.author}</div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-1 flex-col">
                      <div className="text-xs text-[#FDE047]/90 tabular-nums">
                        {novel.chapters.length} chapter{novel.chapters.length === 1 ? '' : 's'}
                        {novel.examYear ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            {novel.examYear}
                          </>
                        ) : null}
                        <span aria-hidden="true"> · </span>
                        Voice audio
                      </div>
                      <h3 className="mt-1.5 font-display text-xl font-bold text-white">
                        {novel.title}
                      </h3>
                      {novel.author && (
                        <p className="text-xs font-semibold text-[#FDE047]/80">by {novel.author}</p>
                      )}
                      {novel.description && (
                        <p className="mt-1.5 flex-1 text-sm leading-relaxed text-[#CBD5E1] line-clamp-3">
                          {novel.description}
                        </p>
                      )}

                      <div className="mt-4 space-y-2">
                        {novel.chapters.length > 0 && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-lg border border-[#1E3A5F] bg-[#071529]/80 p-2.5 space-y-1.5"
                          >
                            <div className="text-[11px] font-bold text-[#FDE047]">
                              Chapters ({novel.chapters.length}) — tap to open:
                            </div>
                            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                              {[...novel.chapters]
                                .sort((a, b) => a.chapterNumber - b.chapterNumber)
                                .map((ch) => (
                                  <button
                                    key={ch.id}
                                    type="button"
                                    title={ch.title}
                                    onClick={() => {
                                      setSelectedNovelChapterId(ch.id);
                                      setAutoPlayNovel(false);
                                      setSelectedNovel(novel);
                                    }}
                                    className="rounded border border-[#1E3A5F] bg-[#132B4F] px-2 py-1 text-[11px] font-bold text-[#F8FAFC] transition hover:border-[#D4A017] hover:text-[#FDE047] tabular-nums"
                                  >
                                    Ch. {ch.chapterNumber}
                                  </button>
                                ))}
                            </div>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedNovelChapterId(null);
                            setAutoPlayNovel(false);
                            setSelectedNovel(novel);
                          }}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4A017] px-4 py-2.5 text-sm font-bold text-[#071529] transition hover:bg-[#EAB308] whitespace-nowrap"
                        >
                          <BookOpen className="h-4 w-4" />
                          Read Novel
                        </button>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenPracticeForTopic('english', 'eng-novel');
                            }}
                            className="inline-flex items-center justify-center rounded-lg border border-[#1E3A5F] bg-[#132B4F] px-2.5 py-2 text-xs font-bold text-[#FDE047] transition hover:border-[#D4A017] whitespace-nowrap"
                          >
                            CBT Practice
                          </button>
                          {onOpenQAForTopic && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenQAForTopic('english', 'eng-novel');
                              }}
                              className="inline-flex items-center justify-center rounded-lg border border-[#1E3A5F] bg-[#071529] px-2.5 py-2 text-xs font-bold text-[#F8FAFC] transition hover:border-[#D4A017] whitespace-nowrap"
                            >
                              Q&amp;A Study
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // BOOK READER VIEW — Dark Navy Table of Contents + Audio-Enabled Textbook
  // ===========================================================================
  const readInSubject = subjectTopics.filter((t) => readSet.has(t.id)).length;
  const subjectProgressPct =
    subjectTopics.length > 0 ? Math.round((readInSubject / subjectTopics.length) * 100) : 0;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#071529] text-[#F8FAFC]">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E3A5F] pb-4">
          <div className="flex items-center gap-3 text-sm">
            <button
              type="button"
              onClick={() => {
                stopSpeech();
                setSelectedSubjectId(null);
              }}
              className="inline-flex items-center gap-1.5 font-semibold text-[#CBD5E1] transition hover:text-[#FDE047] whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              All Books
            </button>
            <span className="text-[#1E3A5F]">/</span>
            <span className="font-semibold text-white">{selectedSubject.name}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTocOpenMobile((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#0B1F3A] px-3 py-2 text-xs font-semibold text-[#F8FAFC] whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#FDE047]" />
              {tocOpenMobile ? 'Hide Contents' : 'Table of Contents'}
            </button>
            {onOpenQAForTopic && (
              <button
                type="button"
                onClick={() => {
                  stopSpeech();
                  onOpenQAForTopic(selectedSubject.id, activeTopic?.id ?? null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A017]/60 bg-[#132E54] px-3 py-2 text-xs font-bold text-[#FDE047] transition hover:bg-[#1B3C6D] whitespace-nowrap"
              >
                Study Q&amp;A
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopSpeech();
                onOpenCbtHub(selectedSubject.id);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] transition hover:border-[#D4A017] hover:text-[#FDE047] whitespace-nowrap"
            >
              Practise {selectedSubject.shortName} CBT
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-8 lg:grid-cols-12 items-start">
          {/* LEFT SIDEBAR: Table of Contents */}
          <aside
            className={`${tocOpenMobile ? 'block' : 'hidden'} lg:block lg:col-span-4 xl:col-span-3`}
          >
            <div className="lg:sticky lg:top-20 rounded-xl border border-[#1E3A5F] bg-[#0B1F3A] overflow-hidden">
              <div className="flex items-center gap-3.5 p-4 border-b border-[#1E3A5F]">
                <div className="h-20 w-14 shrink-0 overflow-hidden rounded bg-[#071529] ring-1 ring-[#1E3A5F]">
                  {renderBookCover(selectedSubject, 'h-full w-full')}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#FDE047]">Table of Contents</div>
                  <h2 className="font-display text-lg font-bold text-white leading-tight">
                    {selectedSubject.name}
                  </h2>
                  <div className="mt-1 text-xs text-[#94A3B8] tabular-nums">
                    {readInSubject} of {subjectTopics.length} read
                  </div>
                </div>
              </div>

              <div className="px-4 py-2.5 border-b border-[#1E3A5F]">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#132B4F]">
                  <div
                    className="h-full rounded-full bg-[#D4A017] transition-all duration-300"
                    style={{ width: `${subjectProgressPct}%` }}
                  />
                </div>
              </div>

              <nav
                aria-label={`${selectedSubject.name} chapters`}
                className="max-h-[62vh] overflow-y-auto divide-y divide-[#1E3A5F]/60"
              >
                {subjectTopics.map((topic, idx) => {
                  const isActive = topic.id === activeTopic?.id;
                  const isRead = readSet.has(topic.id);
                  const accessible = isSubjectUnlocked || topic.isFree;
                  const hasLesson = Boolean(lessonsByTopic[topic.id]);
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => {
                        setActiveTopicId(topic.id);
                        setTocOpenMobile(false);
                      }}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition ${
                        isActive
                          ? 'bg-[#132B4F] text-white'
                          : 'bg-[#0B1F3A] text-[#CBD5E1] hover:bg-[#132B4F]/60 hover:text-white'
                      }`}
                    >
                      <span
                        className={`mt-0.5 font-mono text-xs tabular-nums shrink-0 ${
                          isActive ? 'text-[#FDE047] font-bold' : 'text-[#94A3B8]'
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold leading-snug">{topic.name}</div>
                        <div className="mt-0.5 text-[11px] text-[#94A3B8]">
                          {accessible ? (hasLesson ? 'Ready to read' : 'Open to learn') : 'Locked'}
                          {topic.isFree && ' · Free'}
                        </div>
                      </div>
                      {isRead ? (
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                          aria-label="Chapter read"
                        />
                      ) : !accessible ? (
                        <Lock
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]"
                          aria-label="Locked"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            </div>
          </aside>

          {/* RIGHT CANVAS: Dark Navy Textbook Reading Area */}
          <article className="lg:col-span-8 xl:col-span-9">
            {!activeTopic ? (
              <div className="rounded-xl border border-[#1E3A5F] bg-[#0B1F3A] p-10 text-center text-sm text-[#CBD5E1]">
                Select a chapter from the Table of Contents to start reading.
              </div>
            ) : (
              <div className="rounded-xl border border-[#1E3A5F] bg-[#0B1F3A] p-6 sm:p-10">
                {/* Chapter Header */}
                <div className="border-b border-[#1E3A5F] pb-6">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8] tabular-nums">
                    <span className="text-[#FDE047] font-semibold">
                      Chapter {String(activeIndex + 1).padStart(2, '0')} of {subjectTopics.length}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedSubject.name}</span>
                    {activeTopic.isFree && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-emerald-400">Free preview</span>
                      </>
                    )}
                    {currentLesson && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{currentLesson.estimatedReadMinutes} min read</span>
                      </>
                    )}
                  </div>

                  <h1 className="mt-2.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                    {currentLesson?.chapterTitle || activeTopic.name}
                  </h1>
                  <p className="mt-2 max-w-[68ch] text-[15px] leading-relaxed text-[#CBD5E1]">
                    {currentLesson?.subtitle || activeTopic.description}
                  </p>

                  {isTopicAccessible && currentLesson && (
                    <div className="mt-5 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleChapterRead(activeTopic.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition whitespace-nowrap ${
                          readSet.has(activeTopic.id)
                            ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                            : 'border border-[#1E3A5F] bg-[#132B4F] text-[#F8FAFC] hover:border-[#D4A017]'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {readSet.has(activeTopic.id) ? 'Marked as Read' : 'Mark Chapter Read'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadStudyLessonPdf({
                            lesson: currentLesson,
                            subjectName: selectedSubject.name,
                            chapterNumber: activeIndex + 1,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#132B4F] px-4 py-2 text-xs font-semibold text-[#F8FAFC] transition hover:border-[#D4A017] whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5 text-[#FDE047]" />
                        Download Chapter PDF
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={generating}
                          onClick={() => handleGenerateLesson(activeTopic, true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] px-3 py-2 text-xs font-semibold text-[#CBD5E1] transition hover:border-[#D4A017] hover:text-white disabled:opacity-50 whitespace-nowrap"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
                          Regenerate with AI
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* VOICE LEARNING AUDIO PLAYER */}
                {isTopicAccessible && !loadingLesson && !generating && currentLesson && (
                  <div className="mt-6 rounded-xl border border-[#D4A017]/35 bg-[#132B4F] p-4 sm:p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#D4A017]/20 text-[#FDE047]">
                          <Headphones className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white">Voice Learning Mode</div>
                          <p className="mt-0.5 text-xs text-[#CBD5E1]">
                            {!speechSupported
                              ? 'Voice reading is not available in this browser.'
                              : speechStatus === 'playing'
                                ? `Reading aloud: ${activeSegmentLabel}`
                                : speechStatus === 'paused'
                                  ? `Paused on: ${activeSegmentLabel}`
                                  : isOnline
                                    ? 'Listen to this full chapter hands-free — works offline too using your device voice.'
                                    : 'Offline voice ready — reading with your device’s built-in voice (no data needed).'}
                          </p>
                        </div>
                      </div>

                      {speechSupported && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleTogglePlayPause}
                            className="inline-flex items-center gap-2 rounded-lg bg-[#D4A017] px-4 py-2 text-xs font-bold text-[#071529] transition hover:bg-[#EAB308] whitespace-nowrap"
                          >
                            {speechStatus === 'playing' ? (
                              <>
                                <Pause className="h-3.5 w-3.5 fill-current" />
                                Pause
                              </>
                            ) : speechStatus === 'paused' ? (
                              <>
                                <Play className="h-3.5 w-3.5 fill-current" />
                                Resume
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5 fill-current" />
                                Listen to Chapter
                              </>
                            )}
                          </button>

                          {speechStatus !== 'idle' && (
                            <button
                              type="button"
                              onClick={stopSpeech}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#0B1F3A] px-3 py-2 text-xs font-semibold text-[#F8FAFC] transition hover:border-red-400 hover:text-red-300 whitespace-nowrap"
                            >
                              <Square className="h-3 w-3 fill-current" />
                              Stop
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {speechSupported && (
                      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-[#1E3A5F] pt-3.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-medium text-[#94A3B8] mr-1">Speed</span>
                          {SPEED_OPTIONS.map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => handleRateChange(rate)}
                              className={`rounded px-2 py-1 text-[11px] font-semibold tabular-nums transition ${
                                speechRate === rate
                                  ? 'bg-[#D4A017] text-[#071529]'
                                  : 'bg-[#0B1F3A] text-[#CBD5E1] hover:text-white'
                              }`}
                            >
                              {rate}×
                            </button>
                          ))}
                        </div>

                        {availableVoices.length > 1 && (
                          <div className="flex items-center gap-2 min-w-0">
                            <label
                              htmlFor="voice-select"
                              className="text-[11px] font-medium text-[#94A3B8] shrink-0"
                            >
                              Voice
                            </label>
                            <select
                              id="voice-select"
                              value={selectedVoiceURI}
                              onChange={(e) => handleVoiceChange(e.target.value)}
                              className="max-w-[210px] truncate rounded-lg border border-[#1E3A5F] bg-[#0B1F3A] px-2.5 py-1 text-[11px] font-medium text-[#F8FAFC] focus:border-[#D4A017] focus:outline-none"
                            >
                              {availableVoices.map((v) => (
                                <option key={v.voiceURI} value={v.voiceURI}>
                                  {v.name} ({v.lang})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* LOCKED CHAPTER */}
                {!isTopicAccessible && (
                  <div className="py-8 max-w-[65ch]">
                    <h2 className="font-display text-xl font-bold text-white">
                      What this chapter covers
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                      {activeTopic.description}
                    </p>
                    {activeTopic.subtopics.length > 0 && (
                      <ul className="mt-4 space-y-2 border-t border-[#1E3A5F] pt-4">
                        {activeTopic.subtopics.map((sub, i) => (
                          <li key={sub} className="flex items-start gap-2.5 text-sm text-[#E2E8F0]">
                            <span className="font-mono text-xs text-[#FDE047] tabular-nums mt-0.5">
                              {activeIndex + 1}.{i + 1}
                            </span>
                            <span>{sub}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-8 rounded-xl border border-[#D4A017]/30 bg-[#132B4F] p-6">
                      <div className="text-sm font-bold text-white">
                        Unlock the full {selectedSubject.name} textbook
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#CBD5E1]">
                        A single {formatNaira(2000)} 4-subject JAMB pack unlocks
                        all textbook chapters with voice reading plus Study Q&amp;A and CBT
                        questions across your 4 chosen subjects.
                      </p>
                      <button
                        type="button"
                        onClick={() => onUnlockSubject(selectedSubject.id)}
                        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#D4A017] px-5 py-2.5 text-sm font-bold text-[#071529] transition hover:bg-[#EAB308]"
                      >
                        <Lock className="h-4 w-4" />
                        Pick 4 Subjects ({formatNaira(2000)})
                      </button>
                    </div>
                  </div>
                )}

                {/* LOADING / REGENERATING */}
                {isTopicAccessible && (loadingLesson || generating) && (
                  <div className="py-10 space-y-4 max-w-[65ch]">
                    <div className="text-sm font-semibold text-[#FDE047]">
                      {generating
                        ? 'Rewriting this chapter with AI… this takes about 10–15 seconds.'
                        : 'Opening chapter…'}
                    </div>
                    <div className="h-3.5 w-3/4 rounded bg-[#132B4F] animate-pulse" />
                    <div className="h-3.5 w-full rounded bg-[#132B4F] animate-pulse" />
                    <div className="h-3.5 w-5/6 rounded bg-[#132B4F] animate-pulse" />
                    <div className="h-3.5 w-2/3 rounded bg-[#132B4F] animate-pulse" />
                  </div>
                )}

                {/* ERROR STATE */}
                {isTopicAccessible && !loadingLesson && !generating && lessonError && (
                  <div className="mt-6 rounded-xl border border-red-400/40 bg-red-950/50 p-5 max-w-[65ch]">
                    <div className="text-sm font-bold text-red-200">Could not update chapter</div>
                    <p className="mt-1 text-xs leading-relaxed text-red-100/90">{lessonError}</p>
                    <button
                      type="button"
                      onClick={() => setLessonError('')}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {/* FULL TEXTBOOK CHAPTER CONTENT */}
                {isTopicAccessible && !loadingLesson && !generating && currentLesson && (
                  <div className="mt-8 space-y-9 max-w-[70ch]">
                    {/* Introduction */}
                    <section
                      className={`rounded-xl transition ${
                        activeSegmentId === 'intro'
                          ? 'bg-[#132B4F]/60 ring-1 ring-[#D4A017]/60 p-5 -mx-5'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="font-display text-xl font-bold text-white">Introduction</h2>
                        <SectionListenButton segmentId="intro" title="Introduction" />
                      </div>
                      <div className="mt-3 space-y-4 text-[15.5px] leading-[1.82] text-[#E2E8F0]">
                        {currentLesson.introduction
                          .split(/\n+/)
                          .filter(Boolean)
                          .map((para, i) => (
                            <p key={i}>
                              <MathText text={para} />
                            </p>
                          ))}
                      </div>
                    </section>

                    {/* Teaching Sections */}
                    {currentLesson.sections.map((sec, sIdx) => {
                      const segId = `section-${sIdx}`;
                      return (
                        <section
                          key={sIdx}
                          className={`pt-8 border-t border-[#1E3A5F] rounded-xl transition ${
                            activeSegmentId === segId
                              ? 'bg-[#132B4F]/60 ring-1 ring-[#D4A017]/60 p-5 -mx-5 border-t-transparent'
                              : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-xs font-mono text-[#FDE047] tabular-nums">
                                Section {activeIndex + 1}.{sIdx + 1}
                              </div>
                              <h2 className="mt-1 font-display text-xl font-bold text-white">
                                {sec.heading}
                              </h2>
                            </div>
                            <SectionListenButton segmentId={segId} title={sec.heading} />
                          </div>

                          <div className="mt-3 space-y-4 text-[15.5px] leading-[1.82] text-[#E2E8F0]">
                            {sec.content
                              .split(/\n+/)
                              .filter(Boolean)
                              .map((para, pIdx) => (
                                <p key={pIdx}>
                                  <MathText text={para} />
                                </p>
                              ))}
                          </div>

                          {sec.keyPoints.length > 0 && (
                            <ul className="mt-4 space-y-2.5 rounded-lg border border-[#1E3A5F] bg-[#132B4F] px-5 py-4">
                              {sec.keyPoints.map((pt, ptIdx) => (
                                <li
                                  key={ptIdx}
                                  className="flex items-start gap-2.5 text-sm leading-relaxed text-[#F1F5F9]"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FDE047]"
                                  />
                                  <span>
                                    <MathText text={pt} />
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </section>
                      );
                    })}

                    {/* Key Terms & Definitions */}
                    {currentLesson.keyDefinitions.length > 0 && (
                      <section
                        className={`pt-8 border-t border-[#1E3A5F] rounded-xl transition ${
                          activeSegmentId === 'definitions'
                            ? 'bg-[#132B4F]/60 ring-1 ring-[#D4A017]/60 p-5 -mx-5 border-t-transparent'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <h2 className="font-display text-xl font-bold text-white">
                            Key Terms &amp; Definitions
                          </h2>
                          <SectionListenButton
                            segmentId="definitions"
                            title="Key Terms and Definitions"
                          />
                        </div>
                        <dl className="mt-4 divide-y divide-[#1E3A5F]">
                          {currentLesson.keyDefinitions.map((def, dIdx) => (
                            <div
                              key={dIdx}
                              className="py-3 grid gap-1 sm:grid-cols-3 sm:gap-4 text-sm"
                            >
                              <dt className="font-bold text-[#FDE047]">{def.term}</dt>
                              <dd className="sm:col-span-2 leading-relaxed text-[#E2E8F0]">
                                <MathText text={def.meaning} />
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    )}

                    {/* Everyday Examples */}
                    {currentLesson.realWorldExamples.length > 0 && (
                      <section
                        className={`pt-8 border-t border-[#1E3A5F] rounded-xl transition ${
                          activeSegmentId === 'examples'
                            ? 'bg-[#132B4F]/60 ring-1 ring-[#D4A017]/60 p-5 -mx-5 border-t-transparent'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <h2 className="font-display text-xl font-bold text-white">
                            Everyday Examples
                          </h2>
                          <SectionListenButton segmentId="examples" title="Everyday Examples" />
                        </div>
                        <ul className="mt-3 space-y-3 text-[15px] leading-relaxed text-[#E2E8F0]">
                          {currentLesson.realWorldExamples.map((ex, eIdx) => (
                            <li key={eIdx} className="flex items-start gap-3">
                              <span className="font-mono text-xs text-[#FDE047] tabular-nums mt-1">
                                {String(eIdx + 1).padStart(2, '0')}
                              </span>
                              <span>
                                <MathText text={ex} />
                              </span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}

                    {/* Study & Memory Tips */}
                    {currentLesson.memoryTips.length > 0 && (
                      <section
                        className={`pt-8 border-t border-[#1E3A5F] rounded-xl transition ${
                          activeSegmentId === 'tips'
                            ? 'bg-[#132B4F]/60 ring-1 ring-[#D4A017]/60 p-5 -mx-5 border-t-transparent'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <h2 className="font-display text-xl font-bold text-white">
                            Study &amp; Memory Tips
                          </h2>
                          <SectionListenButton segmentId="tips" title="Study and Memory Tips" />
                        </div>
                        <ul className="mt-3 space-y-2.5 rounded-lg border border-[#D4A017]/35 bg-[#D4A017]/10 px-5 py-4 text-sm leading-relaxed text-[#FEF3C7]">
                          {currentLesson.memoryTips.map((tip, tIdx) => (
                            <li key={tIdx} className="flex items-start gap-2.5">
                              <span className="font-mono text-xs font-bold text-[#FDE047] mt-0.5">
                                {tIdx + 1}.
                              </span>
                              <span>
                                <MathText text={tip} />
                              </span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}

                    {/* Summary */}
                    {currentLesson.chapterSummary && (
                      <section
                        className={`pt-8 border-t border-[#1E3A5F] rounded-xl transition ${
                          activeSegmentId === 'summary'
                            ? 'bg-[#132B4F]/60 ring-1 ring-[#D4A017]/60 p-5 -mx-5 border-t-transparent'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <h2 className="font-display text-xl font-bold text-white">
                            Chapter Summary
                          </h2>
                          <SectionListenButton segmentId="summary" title="Chapter Summary" />
                        </div>
                        <p className="mt-3 text-[15.5px] leading-[1.82] text-[#E2E8F0]">
                          <MathText text={currentLesson.chapterSummary} />
                        </p>
                      </section>
                    )}
                  </div>
                )}

                {/* Bottom Chapter Pagination + Optional Jump to Practice */}
                <div className="mt-10 pt-6 border-t border-[#1E3A5F] space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={activeIndex <= 0}
                      onClick={() => {
                        stopSpeech();
                        if (activeIndex > 0) setActiveTopicId(subjectTopics[activeIndex - 1].id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#132B4F] px-4 py-2 text-sm font-semibold text-[#F8FAFC] transition hover:border-[#D4A017] disabled:opacity-40 whitespace-nowrap"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous Chapter
                    </button>

                    <button
                      type="button"
                      disabled={activeIndex < 0 || activeIndex >= subjectTopics.length - 1}
                      onClick={() => {
                        stopSpeech();
                        if (activeIndex >= 0 && activeIndex < subjectTopics.length - 1) {
                          setActiveTopicId(subjectTopics[activeIndex + 1].id);
                        }
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A017] px-4 py-2 text-sm font-bold text-[#071529] transition hover:bg-[#EAB308] disabled:opacity-40 whitespace-nowrap"
                    >
                      Next Chapter
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1E3A5F] bg-[#132B4F] px-4 py-3 text-xs text-[#CBD5E1]">
                    <span>Done reading {activeTopic.name}?</span>
                    <div className="flex flex-wrap items-center gap-4">
                      {onOpenQAForTopic && (
                        <button
                          type="button"
                          onClick={() => {
                            stopSpeech();
                            onOpenQAForTopic(selectedSubject.id, activeTopic.id);
                          }}
                          className="inline-flex items-center gap-1 font-bold text-white hover:text-[#FDE047] hover:underline whitespace-nowrap"
                        >
                          Read Q&amp;A (No Timer)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          stopSpeech();
                          onOpenPracticeForTopic(selectedSubject.id, activeTopic.id);
                        }}
                        className="inline-flex items-center gap-1 font-bold text-[#FDE047] hover:underline whitespace-nowrap"
                      >
                        Practise questions on this topic
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}
