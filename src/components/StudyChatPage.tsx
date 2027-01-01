import { type MouseEvent as ReactMouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  Eye,
  FileText,
  Headphones,
  Image as ImageIcon,
  LogOut,
  Megaphone,
  MessageCircle,
  Mic,
  MicOff,
  Paperclip,
  PhoneOff,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SmilePlus,
  Sparkles,
  Square,
  Star,
  Trash2,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CompetitionRound,
  GroupMember,
  GroupMessage,
  GroupReadState,
  Question,
  StudyGroup,
  StudyGroupSubject,
  SubjectId,
  UserProfile,
  VoiceParticipant,
} from '../types';
import {
  OFFICIAL_COMPETITION_GROUP_ID,
  OFFICIAL_GROUP_ID,
  OFFICIAL_INTERACTION_GROUP_ID,
  createOfficialCompetitionGroup,
  createOfficialInteractionGroup,
  createOfficialStudyGroup,
  createStudyGroupRequest,
  deleteGroupMessage,
  fetchApprovedMemberCount,
  getAuthIdToken,
  joinStudyGroup,
  joinVoiceParticipant,
  leaveStudyGroup,
  leaveVoiceParticipant,
  markGroupMessagesSeen,
  sendGroupMessage,
  setStudyGroupLiveState,
  setStudyGroupPostMode,
  subscribeCompetitionRounds,
  subscribeGroupMembers,
  subscribeGroupMessages,
  subscribeGroupReadStates,
  subscribeStudyGroups,
  subscribeVoiceParticipants,
  updateGroupMemberStatus,
} from '../lib/firebase';
import {
  type SupabaseDirectoryUser,
  type SupabaseLiveSession,
  isSupabaseConfigured,
  subscribeSupabaseGroupMembers,
  subscribeSupabaseGroupMessages,
  subscribeSupabaseLiveSessions,
  subscribeSupabaseStudyGroups,
  supabaseAddGroupMember,
  supabaseCreateStudyGroupRequest,
  supabaseDeleteGroupMessage,
  supabaseEndLiveSession,
  supabaseFetchUsersDirectory,
  supabaseSendGroupMessage,
  supabaseStartLiveSession,
  supabaseToggleGroupMessageReaction,
  supabaseUpdateGroupMemberStatus,
  supabaseUpdateLiveListeners,
  supabaseUploadGroupMedia,
  toggleReactionMap,
} from '../lib/supabase';
import { useOnlineStatus } from '../hooks/usePWA';
import { getInitials } from '../utils/profileImage';
import { optimizeImageForUpload } from '../utils/imageOptimize';
import { checkPureEnglishText } from '../utils/englishModeration';
import {
  GroupStarTier,
  OFFICIAL_BRAND_NAME,
  OFFICIAL_COMPETITION_GROUP_NAME,
  OFFICIAL_INTERACTION_GROUP_NAME,
  getGroupStarTier,
  getPublicDisplayName,
  isOfficialStudyGroup,
} from '../utils/groupBadges';
import { CompetitionPanel } from './CompetitionPanel';

interface StudyChatPageProps {
  user: UserProfile | null;
  isAdmin: boolean;
  isCloudSignedIn: boolean;
  initialGroupId?: string | null;
  allQuestions?: Question[];
  cloudUsers?: UserProfile[];
  unlockedSubjectIds?: Set<SubjectId>;
  onRequireLogin: () => void;
  onGoPractice: () => void;
  onGoPricing?: () => void;
  onGoAdmin?: () => void;
}

const SUBJECT_LABELS: Record<StudyGroupSubject, string> = {
  all: 'All Science Subjects',
  biology: 'Biology',
  chemistry: 'Chemistry',
  physics: 'Physics',
  english: 'English Language',
  mathematics: 'Mathematics',
};

const MAX_VOICE_NOTE_SECONDS = 20 * 60; // 20 minutes maximum per voice note
const MAX_LISTENERS = 200;
const OWNER_ADMIN_EMAIL = 'solomonmarvelous01@gmail.com';
const VOICE_REACTION_OPTIONS: Array<{ emoji: string; label: string }> = [
  { emoji: '❤️', label: 'Love' },
  { emoji: '🔥', label: 'Fire · Getting hot' },
  { emoji: '😡', label: 'Angry' },
  { emoji: '👍', label: 'Like' },
  { emoji: '👏', label: 'Clap' },
  { emoji: '😂', label: 'Laugh' },
];
const REACTION_LABEL_BY_EMOJI: Record<string, string> = Object.fromEntries(
  VOICE_REACTION_OPTIONS.map((opt) => [opt.emoji, opt.label])
);

function formatBytesShort(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function downloadMediaFile(url: string, filename: string): Promise<void> {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename || 'topicedge-file';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
  } catch {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'topicedge-file';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

function StarIcons({ count, className = 'h-2.5 w-2.5' }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${count} stars`}>
      {Array.from({ length: count }).map((_, i) => (
        <Star key={i} className={`${className} fill-current`} />
      ))}
    </span>
  );
}

function StarBadge({ tier }: { tier: GroupStarTier }) {
  if (tier.badgeTone === 'official') {
    return (
      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#0B1F3A] border border-[#D4A017] px-2.5 py-0.5 text-[10px] font-bold text-[#FDE047]">
        <StarIcons count={3} />
        Official Verified
      </span>
    );
  }
  if (tier.badgeTone === 'verified3') {
    return (
      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-400 px-2.5 py-0.5 text-[10px] font-bold text-amber-950">
        <StarIcons count={3} />
        Verified (2k+)
      </span>
    );
  }
  if (tier.badgeTone === 'verified2') {
    return (
      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-400 px-2.5 py-0.5 text-[10px] font-bold text-emerald-950">
        <StarIcons count={2} />
        Verified (500+)
      </span>
    );
  }
  if (tier.badgeTone === 'verified1') {
    return (
      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-300 px-2.5 py-0.5 text-[10px] font-bold text-emerald-900">
        <StarIcons count={1} />
        Verified (200+)
      </span>
    );
  }
  return (
    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-[10px] font-bold text-sky-800">
      <CheckCircle2 className="h-3 w-3" /> Accepted
    </span>
  );
}

function Avatar({
  name,
  photoUrl,
  size = 'sm',
  ringClass = '',
}: {
  name: string;
  photoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  ringClass?: string;
}) {
  const dim =
    size === 'lg'
      ? 'h-28 w-28 sm:h-32 sm:w-32 text-3xl'
      : size === 'md'
      ? 'h-12 w-12 text-base'
      : size === 'xs'
      ? 'h-7 w-7 text-[10px]'
      : 'h-9 w-9 text-xs';
  return (
    <div
      className={`${dim} ${ringClass} shrink-0 overflow-hidden rounded-full bg-[#0B1F3A] flex items-center justify-center font-display font-bold text-[#FDE047] border border-white shadow-sm`}
    >
      {photoUrl ? (
        <img src={photoUrl} alt={name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        getInitials(name)
      )}
    </div>
  );
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function createSafeMediaRecorder(stream: MediaStream, bitsPerSecond = 24000): MediaRecorder {
  const mime = pickSupportedAudioMime();
  if (mime) {
    try {
      return new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: bitsPerSecond });
    } catch {
      try {
        return new MediaRecorder(stream, { mimeType: mime });
      } catch {
        // fall through to default
      }
    }
  }
  return new MediaRecorder(stream);
}

async function requestMicStreamWithTimeout(timeoutMs = 7000): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('MIC_UNSUPPORTED');
  }
  let timedOut = false;
  let timerId = 0;
  const micPromise = navigator.mediaDevices.getUserMedia({ audio: true });
  const timeoutPromise = new Promise<MediaStream>((_, reject) => {
    timerId = window.setTimeout(() => {
      timedOut = true;
      reject(new Error('MIC_TIMEOUT'));
    }, timeoutMs);
  });
  try {
    const stream = await Promise.race([micPromise, timeoutPromise]);
    window.clearTimeout(timerId);
    return stream;
  } catch (err) {
    window.clearTimeout(timerId);
    if (timedOut) {
      // Stop any late-resolving stream so the mic indicator doesn't leak
      void micPromise.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
    }
    throw err;
  }
}

function formatMicErrorMessage(err: unknown): string {
  const code = err instanceof Error ? err.message : '';
  const name = err instanceof Error ? err.name : '';
  if (code === 'MIC_UNSUPPORTED') {
    return 'Microphone access is not available in this view. Tap "Pick Audio" to send a voice clip, or open the app in Chrome / Safari.';
  }
  if (code === 'MIC_TIMEOUT') {
    return 'Your browser took too long to open the microphone. Refresh the page, allow mic access in your address bar, or tap "Pick Audio" below.';
  }
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone permission is blocked by this window/browser. Allow Microphone for this site (lock icon in the address bar) and refresh, or tap "Pick Audio" below.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found on this device. You can still tap "Pick Audio" to send a voice note.';
  }
  return 'Could not open the microphone right now. Tap "Try Again" or use "Pick Audio" below.';
}

function buildVoiceWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/voice-ws`;
}

export function StudyChatPage({
  user,
  isAdmin,
  isCloudSignedIn,
  initialGroupId = null,
  allQuestions = [],
  cloudUsers = [],
  unlockedSubjectIds,
  onRequireLogin,
  onGoPractice,
  onGoPricing,
  onGoAdmin,
}: StudyChatPageProps) {
  const isOnline = useOnlineStatus();
  const [rawGroups, setRawGroups] = useState<StudyGroup[]>([]);
  const [sbGroups, setSbGroups] = useState<StudyGroup[]>([]);
  const [supabaseLiveSessions, setSupabaseLiveSessions] = useState<SupabaseLiveSession[]>([]);
  const [endedLiveIds, setEndedLiveIds] = useState<string[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(initialGroupId);
  const [subjectFilter, setSubjectFilter] = useState<'all' | StudyGroupSubject>('all');
  const [officialBusy, setOfficialBusy] = useState(false);
  const [competitionBusy, setCompetitionBusy] = useState(false);
  const [interactionBusy, setInteractionBusy] = useState(false);
  const [competitionRounds, setCompetitionRounds] = useState<CompetitionRound[]>([]);
  const [competitionTab, setCompetitionTab] = useState<'competition' | 'chat'>('competition');

  const isOwnerAdmin = Boolean(
    isAdmin || user?.email?.toLowerCase() === OWNER_ADMIN_EMAIL
  );
  const [fbMembers, setFbMembers] = useState<GroupMember[]>([]);
  const [sbMembers, setSbMembers] = useState<GroupMember[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<SupabaseDirectoryUser[]>([]);
  const [channelSearch, setChannelSearch] = useState('');
  const [addMemberName, setAddMemberName] = useState('');
  const [addMemberEmail, setAddMemberEmail] = useState('');
  const [addMemberBusy, setAddMemberBusy] = useState(false);
  const [fbMessages, setFbMessages] = useState<GroupMessage[]>([]);
  const [sbMessages, setSbMessages] = useState<GroupMessage[]>([]);
  const [readStates, setReadStates] = useState<GroupReadState[]>([]);
  const [voiceParticipants, setVoiceParticipants] = useState<VoiceParticipant[]>([]);

  const members = useMemo<GroupMember[]>(() => {
    const byUid = new Map<string, GroupMember>();
    for (const m of fbMembers) byUid.set(m.uid, m);
    for (const m of sbMembers) byUid.set(m.uid, m);
    return Array.from(byUid.values());
  }, [fbMembers, sbMembers]);

  const messages = useMemo<GroupMessage[]>(() => {
    const byId = new Map<string, GroupMessage>();
    for (const m of fbMessages) byId.set(m.id, m);
    for (const m of sbMessages) byId.set(m.id, m);
    return Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt);
  }, [fbMessages, sbMessages]);

  // Subscribe to active Supabase live_sessions so every student device/browser sees live status immediately
  useEffect(() => {
    if (!isSupabaseConfigured || !isOnline) return;
    return subscribeSupabaseLiveSessions((liveRows) => {
      setSupabaseLiveSessions(liveRows);
      const liveSet = new Set(liveRows.map((s) => s.groupId));
      setEndedLiveIds((prev) => prev.filter((id) => !liveSet.has(id)));
    });
  }, [isOnline]);

  // Merge Firestore groups with Supabase live_sessions so Firestore snapshots never overwrite LIVE status
  // and live sessions still show up even for Supabase-only sessions without Firestore group docs
  const groups = useMemo<StudyGroup[]>(() => {
    const liveByGroup = new Map(supabaseLiveSessions.map((s) => [s.groupId, s]));
    const endedSet = new Set(endedLiveIds);
    const existingIds = new Set<string>();
    const combinedMap = new Map<string, StudyGroup>();
    for (const g of rawGroups) combinedMap.set(g.id, g);
    for (const g of sbGroups) {
      const prev = combinedMap.get(g.id);
      if (!prev || (g.updatedAt || 0) >= (prev.updatedAt || 0)) {
        combinedMap.set(g.id, g);
      }
    }
    const merged = Array.from(combinedMap.values()).map((g) => {
      existingIds.add(g.id);
      const live = liveByGroup.get(g.id);
      if (live) {
        return {
          ...g,
          isLive: true,
          liveTitle: live.title || g.liveTitle || 'Live Voice Lesson',
          liveHostUid: live.hostUid || g.liveHostUid,
          liveHostName: live.hostName || g.liveHostName,
          liveHostPhotoUrl: live.hostPhotoUrl || g.liveHostPhotoUrl,
          liveStartedAt: live.startedAt || g.liveStartedAt,
        };
      }
      if (endedSet.has(g.id)) {
        return { ...g, isLive: false };
      }
      return g;
    });
    for (const live of supabaseLiveSessions) {
      if (existingIds.has(live.groupId)) continue;
      merged.unshift({
        id: live.groupId,
        name: live.groupName || 'TopicEdge Live Session',
        subject: 'all',
        description: live.title || 'Live JAMB Voice Lesson in progress now.',
        reason: 'Live study session broadcast',
        plannedMembers: live.maxListeners || 200,
        creatorUid: live.hostUid,
        creatorName: live.hostName || OFFICIAL_BRAND_NAME,
        creatorPhotoUrl: live.hostPhotoUrl,
        status: 'approved',
        isOfficial: live.hostName === OFFICIAL_BRAND_NAME || live.groupId.startsWith('official-'),
        isLive: true,
        liveTitle: live.title || 'Live Voice Lesson',
        liveHostUid: live.hostUid,
        liveHostName: live.hostName || OFFICIAL_BRAND_NAME,
        liveHostPhotoUrl: live.hostPhotoUrl,
        maxListeners: live.maxListeners || 200,
        liveStartedAt: live.startedAt,
        createdAt: live.startedAt,
        updatedAt: live.updatedAt,
      });
    }
    // Keep the 3 official platforms strictly separate on Vercel/Supabase:
    // 1) TopicEdge UTME (Announcements Only)
    // 2) TopicEdge Competition (Weekly Saturday Contest)
    // 3) TopicEdge Interaction (Open Talk for Everyone from Different Schools)
    if (isSupabaseConfigured && !merged.some((g) => g.id === OFFICIAL_INTERACTION_GROUP_ID)) {
      merged.unshift({
        id: OFFICIAL_INTERACTION_GROUP_ID,
        name: OFFICIAL_INTERACTION_GROUP_NAME,
        subject: 'all',
        description:
          'Open community lounge for EVERY TopicEdge student from different schools! Meet fellow candidates, talk together, ask questions, and share voice notes, photos, and PDF books.',
        reason: 'Official open interaction lounge for all registered students',
        plannedMembers: 5000,
        creatorUid: 'owner',
        creatorName: OFFICIAL_BRAND_NAME,
        status: 'approved',
        isOfficial: true,
        postMode: 'open',
        isLive: false,
        liveTitle: '',
        liveHostUid: '',
        liveHostName: OFFICIAL_BRAND_NAME,
        maxListeners: 200,
        createdAt: 3,
        updatedAt: Date.now(),
      });
    }
    if (isSupabaseConfigured && !merged.some((g) => g.id === OFFICIAL_COMPETITION_GROUP_ID)) {
      merged.unshift({
        id: OFFICIAL_COMPETITION_GROUP_ID,
        name: OFFICIAL_COMPETITION_GROUP_NAME,
        subject: 'all',
        description:
          'Weekly Saturday UTME Competition (12:00 AM – 11:59 PM WAT). Take the challenge and discuss the winner in chat!',
        reason: 'Official weekly competition channel',
        plannedMembers: 5000,
        creatorUid: 'owner',
        creatorName: OFFICIAL_BRAND_NAME,
        status: 'approved',
        isOfficial: true,
        postMode: 'open',
        isLive: false,
        liveTitle: '',
        liveHostUid: '',
        liveHostName: OFFICIAL_BRAND_NAME,
        maxListeners: 200,
        createdAt: 2,
        updatedAt: Date.now(),
      });
    }
    if (isSupabaseConfigured && !merged.some((g) => g.id === OFFICIAL_GROUP_ID)) {
      merged.unshift({
        id: OFFICIAL_GROUP_ID,
        name: OFFICIAL_BRAND_NAME,
        subject: 'all',
        description:
          'Official TopicEdge UTME announcements, past question drops, mock schedules, and student notices.',
        reason: 'Official platform announcement hub',
        plannedMembers: 5000,
        creatorUid: 'owner',
        creatorName: OFFICIAL_BRAND_NAME,
        status: 'approved',
        isOfficial: true,
        postMode: 'announcements',
        isLive: false,
        liveTitle: '',
        liveHostUid: '',
        liveHostName: OFFICIAL_BRAND_NAME,
        maxListeners: 200,
        createdAt: 1,
        updatedAt: Date.now(),
      });
    }
    return merged.map((g) => ({ ...g, isLive: false }));
  }, [rawGroups, sbGroups, supabaseLiveSessions, endedLiveIds, user?.uid]);
  const [groupCounts, setGroupCounts] = useState<Record<string, number>>({});
  const [viewersModalMsg, setViewersModalMsg] = useState<GroupMessage | null>(null);
  const [reactionsModalMsgId, setReactionsModalMsgId] = useState<string | null>(null);
  const [reactionsModalTab, setReactionsModalTab] = useState<string>('all');
  const [openReactionMsgId, setOpenReactionMsgId] = useState<string | null>(null);
  const [reactingMsgId, setReactingMsgId] = useState<string | null>(null);
  const lastSeenWriteRef = useRef<number>(0);

  // Live subscription to weekly Saturday competition rounds (for winner banner + Competition tab)
  useEffect(() => {
    if (!isOnline || !isCloudSignedIn) return;
    const unsub = subscribeCompetitionRounds((list) => {
      setCompetitionRounds(list);
    });
    return () => unsub();
  }, [isOnline, isCloudSignedIn]);

  // Reset to Competition tab whenever opening the official Competition group
  useEffect(() => {
    if (activeGroupId === OFFICIAL_COMPETITION_GROUP_ID) {
      setCompetitionTab('competition');
    }
  }, [activeGroupId]);

  const latestWinnerRound = useMemo(
    () => competitionRounds.find((r) => r.winner && r.winner.uid) || null,
    [competitionRounds]
  );

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    subject: 'biology' as StudyGroupSubject,
    description: '',
    reason: '',
    plannedMembers: '50',
  });
  const [createBusy, setCreateBusy] = useState(false);

  // Composer state
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [startingRec, setStartingRec] = useState(false);
  const [micError, setMicError] = useState('');
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const recordedAudioBlobRef = useRef<Blob | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const micCancelledRef = useRef(false);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Camera / Gallery / File attachment & Zoom Lightbox state
  const [showMediaMenu, setShowMediaMenu] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<{
    kind: 'image' | 'file';
    file: File;
    previewUrl: string;
    caption: string;
  } | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<{ url: string; fileName: string } | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState(1);

  // Owner-only Nigerian Male AI Voice Studio state
  const [showAiVoicePanel, setShowAiVoicePanel] = useState(false);
  const [aiVoiceMode, setAiVoiceMode] = useState<'text' | 'audio'>('text');
  const [aiVoiceText, setAiVoiceText] = useState('');
  const [aiVoiceActor, setAiVoiceActor] = useState<'Charon' | 'Fenrir' | 'Puck'>('Charon');
  const [aiVoiceBusy, setAiVoiceBusy] = useState(false);
  const [aiVoiceError, setAiVoiceError] = useState('');
  const [aiVoicePreview, setAiVoicePreview] = useState<{
    audioUrl: string;
    transcript: string;
    durationSec: number;
  } | null>(null);

  // Live Voice Room state
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [showGoLiveTitleModal, setShowGoLiveTitleModal] = useState(false);
  const [goLiveTitle, setGoLiveTitle] = useState('');
  const [goLiveError, setGoLiveError] = useState('');
  const [startingLive, setStartingLive] = useState(false);
  const [liveElapsedSec, setLiveElapsedSec] = useState(0);
  const [inVoiceRole, setInVoiceRole] = useState<'host' | 'listener' | null>(null);
  const [hostMuted, setHostMuted] = useState(false);
  const [wsListenerCount, setWsListenerCount] = useState(0);
  const [wsHostOnline, setWsHostOnline] = useState(false);
  const [wsHostMuted, setWsHostMuted] = useState(false);
  const [audioStatusMsg, setAudioStatusMsg] = useState('');
  const voiceWsRef = useRef<WebSocket | null>(null);
  const hostMicStreamRef = useRef<MediaStream | null>(null);
  const hostMicRecRef = useRef<MediaRecorder | null>(null);
  const mseSourceRef = useRef<MediaSource | null>(null);
  const mseBufferRef = useRef<SourceBuffer | null>(null);
  const mseQueueRef = useRef<ArrayBuffer[]>([]);
  const listenerAudioRef = useRef<HTMLAudioElement | null>(null);
  const listenerMimeRef = useRef<string>('audio/webm;codecs=opus');

  // Moderation & Members Modal state
  const [showMembersModal, setShowMembersModal] = useState(false);
  const [membersTab, setMembersTab] = useState<'approved' | 'pending' | 'removed'>('approved');
  const [memberActionBusy, setMemberActionBusy] = useState<string | null>(null);
  const [moderationError, setModerationError] = useState<{ reason: string; suggestion?: string } | null>(null);
  const [checkingModeration, setCheckingModeration] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [urlInviteMeta, setUrlInviteMeta] = useState<{ groupId: string; uid: string; name: string } | null>(null);

  const showNotice = (type: 'ok' | 'err', msg: string) => {
    setNotice({ type, msg });
    window.setTimeout(() => setNotice(null), 5000);
  };

  useEffect(() => {
    if (!openReactionMsgId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenReactionMsgId(null);
    };
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-reaction-scope="true"]')) return;
      setOpenReactionMsgId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onDocClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onDocClick);
    };
  }, [openReactionMsgId]);

  const handleToggleMessageReaction = async (msg: GroupMessage, emoji: string) => {
    if (!activeGroup) return;
    if (!user?.uid) {
      showNotice('err', 'Please sign in to react to student voice notes and messages.');
      onRequireLogin();
      return;
    }
    if (!isSupabaseConfigured) {
      showNotice('err', 'Supabase Cloud is not configured, so reactions cannot be saved permanently.');
      return;
    }
    if (reactingMsgId === msg.id) return;

    const prevReactions = msg.reactions;
    const myDisplayName = (user.fullName || '').trim() || 'Student';
    const nextOptimistic = toggleReactionMap(prevReactions, emoji, {
      uid: user.uid,
      name: myDisplayName,
      photoUrl: user.photoUrl,
    });
    const cleanedOptimistic =
      Object.keys(nextOptimistic).length > 0 ? nextOptimistic : undefined;

    setOpenReactionMsgId(null);
    setReactingMsgId(msg.id);
    setSbMessages((prev) => {
      const exists = prev.some((x) => x.id === msg.id);
      if (exists) {
        return prev.map((x) => (x.id === msg.id ? { ...x, reactions: cleanedOptimistic } : x));
      }
      return [...prev, { ...msg, reactions: cleanedOptimistic }];
    });

    const res = await supabaseToggleGroupMessageReaction({
      groupId: activeGroup.id,
      messageId: msg.id,
      emoji,
      userId: user.uid,
      userName: myDisplayName,
      userPhotoUrl: user.photoUrl,
      currentReactions: prevReactions,
    });
    setReactingMsgId(null);

    if (!res.ok) {
      // Roll back optimistic reaction so UI always reflects true Supabase Cloud state
      setSbMessages((prev) =>
        prev.map((x) => (x.id === msg.id ? { ...x, reactions: prevReactions } : x))
      );
      showNotice('err', res.error || 'Could not save reaction to Supabase Cloud.');
      return;
    }

    const serverReactions =
      res.reactions && Object.keys(res.reactions).length > 0 ? res.reactions : undefined;
    setSbMessages((prev) =>
      prev.map((x) => (x.id === msg.id ? { ...x, reactions: serverReactions } : x))
    );
  };

  // Support group invite links (?group=<id>&invUid=<uid>&invName=<name>)
  useEffect(() => {
    if (initialGroupId) {
      setActiveGroupId(initialGroupId);
      return;
    }
    try {
      const params = new URLSearchParams(window.location.search);
      const gid = (params.get('group') || '').trim();
      const invUid = (params.get('invUid') || '').trim();
      const invName = (params.get('invName') || '').trim();
      if (gid && /^[a-zA-Z0-9_-]{3,128}$/.test(gid)) {
        setActiveGroupId(gid);
        if (invUid && invName) {
          setUrlInviteMeta({ groupId: gid, uid: invUid.slice(0, 128), name: invName.slice(0, 80) });
        }
      }
    } catch {
      // ignore URL parsing issues
    }
  }, [initialGroupId]);

  // Subscribe to approved groups + current user's own pending/rejected requests
  useEffect(() => {
    if (!isOnline) return;
    const unsubFb = subscribeStudyGroups({
      uid: user?.uid || null,
      isAdmin,
      onUpdate: setRawGroups,
    });
    const unsubSb = isSupabaseConfigured
      ? subscribeSupabaseStudyGroups({
          uid: user?.uid || undefined,
          isAdmin,
          onUpdate: setSbGroups,
        })
      : () => {};
    return () => {
      unsubFb();
      unsubSb();
    };
  }, [isOnline, user?.uid, isAdmin]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || null,
    [groups, activeGroupId]
  );

  // Subscribe to Firestore members/messages/read receipts when signed in via Firebase
  useEffect(() => {
    if (!activeGroup || activeGroup.status !== 'approved' || !isOnline || !isCloudSignedIn) {
      setFbMembers([]);
      setFbMessages([]);
      setReadStates([]);
      setVoiceParticipants([]);
      return;
    }
    const unsubMem = subscribeGroupMembers(activeGroup.id, setFbMembers);
    const unsubMsg = subscribeGroupMessages(activeGroup.id, setFbMessages);
    const unsubRead = subscribeGroupReadStates(activeGroup.id, setReadStates);
    const unsubVoice = subscribeVoiceParticipants(activeGroup.id, setVoiceParticipants);
    return () => {
      unsubMem();
      unsubMsg();
      unsubRead();
      unsubVoice();
    };
  }, [activeGroup?.id, activeGroup?.status, isOnline, isCloudSignedIn]);

  // Subscribe to Supabase group_messages (Broadcast + Realtime + 2s poll) & group_members for instant sync
  useEffect(() => {
    if (!activeGroup || !isOnline || !isSupabaseConfigured) {
      setSbMessages([]);
      setSbMembers([]);
      return;
    }
    const unsubMsgs = subscribeSupabaseGroupMessages(activeGroup.id, setSbMessages);
    const unsubMems = subscribeSupabaseGroupMembers(activeGroup.id, setSbMembers);
    return () => {
      unsubMsgs();
      unsubMems();
    };
  }, [activeGroup?.id, isOnline]);

  // Fetch exact approved member counts cheaply (getCountFromServer) for automatic 200/500/2000 star tiers
  useEffect(() => {
    if (!isOnline || !isCloudSignedIn) return;
    const approvedIds = groups.filter((g) => g.status === 'approved').map((g) => g.id);
    if (approvedIds.length === 0) return;
    let cancelled = false;
    void Promise.all(
      approvedIds.slice(0, 30).map(async (id) => ({
        id,
        count: await fetchApprovedMemberCount(id),
      }))
    ).then((rows) => {
      if (cancelled) return;
      setGroupCounts((prev) => {
        const next = { ...prev };
        for (const r of rows) next[r.id] = r.count;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [groups.length, isOnline, isCloudSignedIn]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Debounced WhatsApp-style seen receipt write when viewing messages inside an approved group
  useEffect(() => {
    if (!activeGroup || activeGroup.status !== 'approved' || !isOnline || !isCloudSignedIn || !user) {
      return;
    }
    if (messages.length === 0) return;
    const nowTs = Date.now();
    const waitMs = Math.max(0, 2500 - (nowTs - lastSeenWriteRef.current));
    const timer = window.setTimeout(() => {
      lastSeenWriteRef.current = Date.now();
      const isOff = Boolean(isAdmin && isOfficialStudyGroup(activeGroup));
      void markGroupMessagesSeen({
        groupId: activeGroup.id,
        user,
        isOfficial: isOff || isAdmin,
      });
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, [activeGroup?.id, activeGroup?.status, messages.length, isOnline, isCloudSignedIn, user?.uid, isAdmin]);

  // Live timer ticking while hosting a voice lesson (works even with 0 listeners joined!)
  useEffect(() => {
    if (inVoiceRole !== 'host') {
      setLiveElapsedSec(0);
      return;
    }
    const started = activeGroup?.liveStartedAt || Date.now();
    setLiveElapsedSec(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    const id = window.setInterval(() => {
      setLiveElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [inVoiceRole, activeGroup?.liveStartedAt]);

  const approvedGroups = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    return groups
      .filter((g) => g && g.status === 'approved')
      .filter((g) => subjectFilter === 'all' || g.subject === subjectFilter || g.subject === 'all')
      .filter(
        (g) =>
          !q ||
          String(g.name || '').toLowerCase().includes(q) ||
          String(g.description || '').toLowerCase().includes(q) ||
          String(g.reason || '').toLowerCase().includes(q)
      );
  }, [groups, subjectFilter, channelSearch]);

  const myPendingOrRejected = useMemo(
    () =>
      user ? groups.filter((g) => g && g.creatorUid === user.uid && g.status !== 'approved') : [],
    [groups, user]
  );

  const isOfficialGroup = Boolean(isOfficialStudyGroup(activeGroup));
  const ownerAdminUids = useMemo(() => {
    const ids = new Set<string>(['owner']);
    if (user?.uid && String(user.email || '').toLowerCase() === OWNER_ADMIN_EMAIL) {
      ids.add(user.uid);
    }
    for (const u of Array.isArray(cloudUsers) ? cloudUsers : []) {
      if (u?.uid && String(u.email || '').toLowerCase() === OWNER_ADMIN_EMAIL) {
        ids.add(u.uid);
      }
    }
    for (const d of Array.isArray(directoryUsers) ? directoryUsers : []) {
      if (d?.id && String(d.email || '').toLowerCase() === OWNER_ADMIN_EMAIL) {
        ids.add(d.id);
      }
    }
    return ids;
  }, [cloudUsers, directoryUsers, user]);
  const isHostOfActive = Boolean(
    activeGroup &&
      user &&
      (isOfficialGroup
        ? isOwnerAdmin
        : isOwnerAdmin ||
          (activeGroup.creatorUid !== 'owner' && activeGroup.creatorUid === user.uid) ||
          (activeGroup.liveHostUid && activeGroup.liveHostUid !== 'owner' && activeGroup.liveHostUid === user.uid))
  );
  const myMemberRecord = useMemo(
    () => (user ? members.find((m) => m.uid === user.uid) || null : null),
    [members, user]
  );
  const approvedMembers = useMemo(
    () => members.filter((m) => m.status === 'approved'),
    [members]
  );
  const pendingMembers = useMemo(
    () => members.filter((m) => m.status === 'pending'),
    [members]
  );
  const removedMembers = useMemo(
    () => members.filter((m) => m.status === 'removed'),
    [members]
  );
  const isApprovedMemberOfActive = Boolean(
    activeGroup && user && (isHostOfActive || myMemberRecord?.status === 'approved')
  );
  const isPendingMemberOfActive = Boolean(
    !isHostOfActive && myMemberRecord?.status === 'pending'
  );
  const isRemovedFromActive = Boolean(
    !isHostOfActive && myMemberRecord?.status === 'removed'
  );
  const isCompetitionGroup = Boolean(
    activeGroup && activeGroup.id === OFFICIAL_COMPETITION_GROUP_ID
  );
  const isInteractionGroup = Boolean(
    activeGroup && activeGroup.id === OFFICIAL_INTERACTION_GROUP_ID
  );
  const isAnnouncementsOnly = activeGroup?.postMode === 'announcements';
  const activeApprovedCount = activeGroup
    ? Math.max(groupCounts[activeGroup.id] || 0, approvedMembers.length)
    : 0;
  const activeStarTier = getGroupStarTier(activeApprovedCount, isOfficialGroup);
  const participantNameByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of Array.isArray(cloudUsers) ? cloudUsers : []) {
      const n = String(u?.fullName || '').trim();
      if (u?.uid && n) map.set(u.uid, n);
    }
    for (const d of Array.isArray(directoryUsers) ? directoryUsers : []) {
      const n = String(d?.fullName || '').trim();
      if (d?.id && n) map.set(d.id, n);
    }
    for (const m of Array.isArray(members) ? members : []) {
      const n = String(m?.name || '').trim();
      if (m?.uid && n) map.set(m.uid, n);
    }
    return map;
  }, [cloudUsers, directoryUsers, members]);

  const resolveParticipantName = (
    uid: string | undefined,
    rawName: string | undefined,
    isOfficialBroadcast = false
  ): string => {
    const lookup = uid ? participantNameByUid.get(uid) : undefined;
    const candidate = (lookup || rawName || '').trim();
    const isOtherUser = Boolean(uid && user?.uid && uid !== user.uid);
    // Never display the current viewer's name as another participant's name
    if (
      isOtherUser &&
      user?.fullName &&
      candidate.toLowerCase() === user.fullName.trim().toLowerCase()
    ) {
      return lookup && lookup.toLowerCase() !== user.fullName.trim().toLowerCase()
        ? lookup
        : 'Participant';
    }
    // Only label explicit official platform broadcasts without a human name
    if (isOfficialBroadcast && (!candidate || /^topicedge\s*utme$/i.test(candidate))) {
      return OFFICIAL_BRAND_NAME;
    }
    // Never display "UTME" alone or a blank label as a person's name
    if (!candidate || /^utme$/i.test(candidate)) {
      return lookup && !/^utme$/i.test(lookup) ? lookup : 'Participant';
    }
    return candidate;
  };

  const activeHostDisplayName = activeGroup
    ? resolveParticipantName(activeGroup.creatorUid, activeGroup.creatorName, isOfficialGroup)
    : '';
  const activeLiveHostDisplayName = activeGroup
    ? resolveParticipantName(
        activeGroup.liveHostUid || activeGroup.creatorUid,
        activeGroup.liveHostName || activeGroup.creatorName,
        isOfficialGroup
      )
    : '';

  // Cleanup microphone & voice socket on unmount
  const stopVoiceSession = async (groupId?: string, alsoEndLive = false) => {
    if (hostMicRecRef.current && hostMicRecRef.current.state !== 'inactive') {
      try {
        hostMicRecRef.current.stop();
      } catch {
        // ignore
      }
    }
    hostMicRecRef.current = null;
    if (hostMicStreamRef.current) {
      hostMicStreamRef.current.getTracks().forEach((t) => t.stop());
      hostMicStreamRef.current = null;
    }
    if (voiceWsRef.current) {
      try {
        if (alsoEndLive && voiceWsRef.current.readyState === WebSocket.OPEN) {
          voiceWsRef.current.send(JSON.stringify({ type: 'host-end' }));
        } else if (voiceWsRef.current.readyState === WebSocket.OPEN) {
          voiceWsRef.current.send(JSON.stringify({ type: 'leave' }));
        }
        voiceWsRef.current.close();
      } catch {
        // ignore
      }
      voiceWsRef.current = null;
    }
    mseQueueRef.current = [];
    mseBufferRef.current = null;
    mseSourceRef.current = null;
    if (listenerAudioRef.current) {
      listenerAudioRef.current.pause();
      listenerAudioRef.current.src = '';
    }
    const targetGroupId = groupId || activeGroup?.id;
    if (targetGroupId && user) {
      if (isCloudSignedIn) {
        await leaveVoiceParticipant(targetGroupId, user.uid);
      }
      if (alsoEndLive) {
        setEndedLiveIds((prev) => (prev.includes(targetGroupId) ? prev : [...prev, targetGroupId]));
        setSupabaseLiveSessions((prev) => prev.filter((s) => s.groupId !== targetGroupId));
        if (isSupabaseConfigured) {
          const sbEnd = await supabaseEndLiveSession(targetGroupId);
          if (!sbEnd.ok && sbEnd.error) {
            showNotice('err', `Could not end live session in cloud: ${sbEnd.error}`);
          }
        }
        if (isCloudSignedIn) {
          await setStudyGroupLiveState({
            groupId: targetGroupId,
            isLive: false,
            liveTitle: '',
            host: user,
          });
        }
      }
    }
    setInVoiceRole(null);
    setHostMuted(false);
    setWsHostOnline(false);
    setAudioStatusMsg('');
  };

  useEffect(() => {
    return () => {
      void stopVoiceSession();
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (recStreamRef.current) recStreamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Append incoming MSE audio buffers safely
  const flushMseQueue = () => {
    const sb = mseBufferRef.current;
    if (!sb || sb.updating || mseQueueRef.current.length === 0) return;
    const chunk = mseQueueRef.current.shift();
    if (!chunk) return;
    try {
      sb.appendBuffer(chunk);
    } catch {
      // Ignore transient buffer append errors on slow mobile connections
    }
  };

  const setupListenerMse = (mimeType: string) => {
    const audioEl = listenerAudioRef.current;
    if (!audioEl || typeof MediaSource === 'undefined') {
      setAudioStatusMsg('Connected to live room (browser audio playback limited here).');
      return;
    }
    const chosen = MediaSource.isTypeSupported(mimeType)
      ? mimeType
      : MediaSource.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaSource.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : '';
    if (!chosen) {
      setAudioStatusMsg('Connected to live room. Use Chrome/Edge/Android for live voice playback.');
      return;
    }
    try {
      const ms = new MediaSource();
      mseSourceRef.current = ms;
      mseQueueRef.current = [];
      audioEl.src = URL.createObjectURL(ms);
      ms.addEventListener('sourceopen', () => {
        try {
          const sb = ms.addSourceBuffer(chosen);
          sb.mode = 'sequence';
          sb.addEventListener('updateend', flushMseQueue);
          mseBufferRef.current = sb;
          flushMseQueue();
          audioEl.play().catch(() => {
            setAudioStatusMsg('Tap Unmute / Play below to hear the live lesson.');
          });
        } catch {
          setAudioStatusMsg('Live audio stream connected.');
        }
      });
    } catch {
      setAudioStatusMsg('Live audio stream connected.');
    }
  };

  const openVoiceSocket = async (roomId: string, role: 'host' | 'listener') => {
    const idToken = await getAuthIdToken();
    if (!idToken) {
      showNotice('err', 'Please sign in with your verified account to join live voice lessons.');
      return null;
    }
    const ws = new WebSocket(buildVoiceWsUrl());
    ws.binaryType = 'arraybuffer';
    voiceWsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join',
          roomId,
          role,
          idToken,
          userId: user?.uid || 'guest',
          name: isAdmin ? OFFICIAL_BRAND_NAME : user?.fullName || 'Student',
        })
      );
      if (role === 'listener') {
        setupListenerMse(listenerMimeRef.current);
      }
    };

    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        if (role === 'listener' && mseBufferRef.current) {
          mseQueueRef.current.push(ev.data);
          flushMseQueue();
        }
        return;
      }
      try {
        const msg = JSON.parse(String(ev.data)) as {
          type?: string;
          hostOnline?: boolean;
          hostMuted?: boolean;
          listenerCount?: number;
          mimeType?: string;
          message?: string;
        };
        if (msg.type === 'room-state') {
          const count = Number(msg.listenerCount || 0);
          setWsListenerCount(count);
          setWsHostOnline(Boolean(msg.hostOnline));
          setWsHostMuted(Boolean(msg.hostMuted));
          if (role === 'host' && isSupabaseConfigured) {
            void supabaseUpdateLiveListeners(roomId, count);
          }
        } else if (msg.type === 'host-mime' && role === 'listener' && msg.mimeType) {
          listenerMimeRef.current = msg.mimeType;
          if (!mseSourceRef.current) {
            setupListenerMse(msg.mimeType);
          }
        } else if (msg.type === 'room-full') {
          showNotice('err', msg.message || 'This live voice lesson is full (200 listeners).');
          void stopVoiceSession(roomId);
        } else if (msg.type === 'auth-error') {
          showNotice('err', msg.message || 'Not authorized for this live voice room.');
          void stopVoiceSession(roomId);
        } else if (msg.type === 'kicked') {
          showNotice('err', msg.message || 'You were removed from the live lesson by the group host.');
          setVoiceModalOpen(false);
          void stopVoiceSession(roomId);
        } else if (msg.type === 'lesson-ended') {
          showNotice('ok', 'The host has ended the live voice lesson.');
          void stopVoiceSession(roomId);
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = () => {
      setAudioStatusMsg('Connection interrupted. Check your mobile data and rejoin.');
    };
    return ws;
  };

  const handleStartLiveHost = async () => {
    if (!activeGroup || !user || !isHostOfActive) return;
    setGoLiveError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setGoLiveError(formatMicErrorMessage(new Error('MIC_UNSUPPORTED')));
      return;
    }
    setStartingLive(true);
    let stream: MediaStream | null = null;
    try {
      setAudioStatusMsg('Opening microphone...');
      stream = await requestMicStreamWithTimeout(7000);
      hostMicStreamRef.current = stream;

      const title = goLiveTitle.trim() || `${SUBJECT_LABELS[activeGroup.subject]} Live Lesson`;
      const hostDisplay = isAdmin || isOfficialGroup ? OFFICIAL_BRAND_NAME : user.fullName || 'Host';
      let sbOk = false;
      let sbError = '';
      if (isSupabaseConfigured) {
        const sbRes = await supabaseStartLiveSession({
          groupId: activeGroup.id,
          groupName: activeGroup.name,
          hostUid: user.uid,
          hostName: hostDisplay,
          hostPhotoUrl: user.photoUrl,
          title,
        });
        sbOk = sbRes.ok;
        sbError = sbRes.error || '';
        if (sbRes.ok) {
          const nowTs = Date.now();
          setEndedLiveIds((prev) => prev.filter((id) => id !== activeGroup.id));
          setSupabaseLiveSessions((prev) => {
            const next = prev.filter((s) => s.groupId !== activeGroup.id);
            next.unshift({
              id: `live-${activeGroup.id}`,
              groupId: activeGroup.id,
              groupName: activeGroup.name,
              hostUid: user.uid,
              hostName: hostDisplay,
              hostPhotoUrl: user.photoUrl,
              title,
              isLive: true,
              maxListeners: 200,
              listenerCount: 0,
              startedAt: nowTs,
              updatedAt: nowTs,
            });
            return next;
          });
        }
      }
      const fbRes = isCloudSignedIn
        ? await setStudyGroupLiveState({
            groupId: activeGroup.id,
            isLive: true,
            liveTitle: title,
            host: user,
            isOfficialHost: isAdmin || isOfficialGroup,
          })
        : { ok: false, error: '' };
      if (!sbOk && !fbRes.ok) {
        stream.getTracks().forEach((t) => t.stop());
        hostMicStreamRef.current = null;
        setGoLiveError(
          sbError ||
            fbRes.error ||
            'Could not start live lesson. Check your connection and try again.'
        );
        setAudioStatusMsg('');
        setStartingLive(false);
        return;
      }
      if (isSupabaseConfigured && !sbOk && sbError) {
        showNotice('err', `Started locally, but website live sync failed: ${sbError}`);
      }

      // Immediately open Live Stage — works cleanly even with 0 listeners joined!
      setShowGoLiveTitleModal(false);
      setVoiceModalOpen(true);
      setInVoiceRole('host');
      setHostMuted(false);
      setLiveElapsedSec(0);
      setWsListenerCount(0);
      setWsHostOnline(true);
      setWsHostMuted(false);
      setAudioStatusMsg('You are LIVE (voice only). Waiting for students to join...');
      setStartingLive(false);

      void joinVoiceParticipant({
        groupId: activeGroup.id,
        user,
        isHost: true,
        isOfficial: isAdmin || isOfficialGroup,
      });

      const ws = await openVoiceSocket(activeGroup.id, 'host');
      if (!ws) {
        setAudioStatusMsg('Live room open, but audio relay could not sign in. Try ending and restarting.');
        return;
      }

      try {
        const recorder = createSafeMediaRecorder(stream, 24000);
        hostMicRecRef.current = recorder;

        const sendMime = () => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'host-mime',
                mimeType: recorder.mimeType || pickSupportedAudioMime() || 'audio/webm',
              })
            );
          }
        };
        if (ws.readyState === WebSocket.OPEN) {
          sendMime();
        } else {
          ws.addEventListener('open', sendMime);
        }

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0 && ws.readyState === WebSocket.OPEN) {
            ev.data.arrayBuffer().then((buf) => {
              if (ws.readyState === WebSocket.OPEN) ws.send(buf);
            }).catch(() => {});
          }
        };
        recorder.start(400);
        setAudioStatusMsg('You are LIVE (voice only). Microphone is broadcasting clearly.');
      } catch {
        setAudioStatusMsg('You are LIVE. Your browser limited live audio encoding, but students can see your room.');
      }
    } catch (err) {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        hostMicStreamRef.current = null;
      }
      setAudioStatusMsg('');
      setStartingLive(false);
      setGoLiveError(formatMicErrorMessage(err));
    }
  };

  const handleToggleHostMute = () => {
    const next = !hostMuted;
    setHostMuted(next);
    hostMicStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    if (voiceWsRef.current?.readyState === WebSocket.OPEN) {
      voiceWsRef.current.send(JSON.stringify({ type: 'host-mute', muted: next }));
    }
  };

  const handleJoinAsListener = async () => {
    if (!activeGroup || !user) {
      onRequireLogin();
      return;
    }
    if (isRemovedFromActive) {
      showNotice('err', 'You have been removed from this group by the host.');
      return;
    }
    if (!isApprovedMemberOfActive) {
      showNotice(
        'err',
        isPendingMemberOfActive
          ? 'Your request to join is waiting for the group host to accept you.'
          : 'Request to join this group first so the host can accept you.'
      );
      return;
    }
    if (voiceParticipants.length >= MAX_LISTENERS) {
      showNotice('err', `This live room is full (${MAX_LISTENERS} listeners max).`);
      return;
    }
    setVoiceModalOpen(true);
    setInVoiceRole('listener');
    setAudioStatusMsg('Connecting to live voice lesson...');
    await joinVoiceParticipant({
      groupId: activeGroup.id,
      user,
      isHost: false,
      isOfficial: isAdmin,
    });
    await openVoiceSocket(activeGroup.id, 'listener');
  };

  const handleRequestJoinGroup = async () => {
    if (!activeGroup || !user) {
      onRequireLogin();
      return;
    }
    const desiredStatus: 'approved' | 'pending' = isHostOfActive ? 'approved' : 'pending';
    let okAny = false;
    let errMsg = '';

    if (isSupabaseConfigured) {
      const sbRes = await supabaseAddGroupMember({
        groupId: activeGroup.id,
        uid: user.uid,
        name: user.fullName || 'Student',
        email: user.email || '',
        photoUrl: user.photoUrl,
        role: isHostOfActive ? 'host' : 'member',
        status: desiredStatus,
      });
      if (sbRes.ok && sbRes.member) {
        okAny = true;
        setSbMembers((prev) => {
          const rest = prev.filter((m) => m.uid !== user.uid);
          return [...rest, sbRes.member!];
        });
      } else {
        errMsg = sbRes.error || 'Could not send join request.';
      }
    }

    if (isCloudSignedIn) {
      const invitedBy =
        urlInviteMeta && urlInviteMeta.groupId === activeGroup.id && urlInviteMeta.uid !== user.uid
          ? { uid: urlInviteMeta.uid, name: urlInviteMeta.name }
          : undefined;
      const res = await joinStudyGroup({
        groupId: activeGroup.id,
        user,
        approveDirectly: isHostOfActive,
        asOfficial: isAdmin,
        invitedBy,
      });
      if (res.ok) okAny = true;
      else if (!errMsg) errMsg = res.error || 'Could not send join request.';
    }

    if (okAny) {
      showNotice(
        'ok',
        desiredStatus === 'approved'
          ? 'You joined the group.'
          : 'Join request sent! The Admin/host will see it immediately.'
      );
    } else {
      showNotice('err', errMsg || 'Could not send join request. Please try again.');
    }
  };

  // Load non-sensitive student directory when Admin opens the Members modal
  useEffect(() => {
    if (!showMembersModal || !isHostOfActive || !isSupabaseConfigured) return;
    let cancelled = false;
    void supabaseFetchUsersDirectory().then((rows) => {
      if (!cancelled) setDirectoryUsers(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [showMembersModal, isHostOfActive]);

  const handleAdminAddMember = async (target: {
    uid?: string;
    name: string;
    email?: string;
    photoUrl?: string;
  }) => {
    if (!activeGroup || !isHostOfActive) return;
    const cleanName = target.name.trim();
    const cleanEmail = (target.email || '').trim().toLowerCase();
    if (!cleanName) {
      showNotice('err', 'Enter the member name to add.');
      return;
    }
    const uid =
      target.uid ||
      (cleanEmail
        ? `email-${cleanEmail.replace(/[^a-z0-9]/gi, '-').slice(0, 64)}`
        : `member-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

    setAddMemberBusy(true);
    let okAny = false;
    let errMsg = '';

    if (isSupabaseConfigured) {
      const sbRes = await supabaseAddGroupMember({
        groupId: activeGroup.id,
        uid,
        name: cleanName,
        email: cleanEmail,
        photoUrl: target.photoUrl,
        role: 'member',
        status: 'approved',
      });
      if (sbRes.ok && sbRes.member) {
        okAny = true;
        setSbMembers((prev) => {
          const rest = prev.filter((m) => m.uid !== uid);
          return [...rest, sbRes.member!];
        });
      } else {
        errMsg = sbRes.error || 'Could not save member to Supabase.';
      }
    }

    if (isCloudSignedIn) {
      const fbRes = await joinStudyGroup({
        groupId: activeGroup.id,
        user: {
          uid,
          studentCode: 'ADMIN-ADD',
          fullName: cleanName,
          email: cleanEmail,
          whatsapp: '',
          photoUrl: target.photoUrl,
          role: 'student',
          createdAt: Date.now(),
        },
        approveDirectly: true,
        asOfficial: false,
      });
      if (fbRes.ok) okAny = true;
      else if (!errMsg) errMsg = fbRes.error || 'Could not add member.';
    }

    setAddMemberBusy(false);
    if (okAny) {
      setAddMemberName('');
      setAddMemberEmail('');
      setMembersTab('approved');
      showNotice('ok', `${cleanName} has been added to ${activeGroup.name}.`);
    } else {
      showNotice('err', errMsg || 'Could not add member. Run the group_members SQL in Supabase first.');
    }
  };

  const handleModerateMember = async (
    member: GroupMember,
    nextStatus: 'approved' | 'removed' | 'decline'
  ) => {
    if (!activeGroup || !isHostOfActive) return;
    setMemberActionBusy(member.uid);
    let ok = false;
    let errMsg = '';

    if (nextStatus === 'decline') {
      if (isCloudSignedIn) await leaveStudyGroup(activeGroup.id, member.uid);
      if (isSupabaseConfigured) {
        await supabaseUpdateGroupMemberStatus(activeGroup.id, member.uid, 'removed');
        setSbMembers((prev) =>
          prev.map((m) => (m.uid === member.uid ? { ...m, status: 'removed' } : m))
        );
      }
      showNotice('ok', `Declined join request from ${member.name}.`);
      setMemberActionBusy(null);
      return;
    }

    if (isSupabaseConfigured) {
      const sbRes = await supabaseAddGroupMember({
        groupId: activeGroup.id,
        uid: member.uid,
        name: member.name,
        email: member.addedByName,
        photoUrl: member.photoUrl,
        role: member.role,
        status: nextStatus,
      });
      if (sbRes.ok) {
        ok = true;
        setSbMembers((prev) => {
          const exists = prev.some((m) => m.uid === member.uid);
          if (exists) return prev.map((m) => (m.uid === member.uid ? { ...m, status: nextStatus } : m));
          return [...prev, { ...member, status: nextStatus }];
        });
      } else {
        errMsg = sbRes.error || 'Could not update member in Supabase.';
      }
    }

    if (isCloudSignedIn) {
      const res = await updateGroupMemberStatus({
        groupId: activeGroup.id,
        memberUid: member.uid,
        status: nextStatus,
      });
      if (res.ok) {
        ok = true;
        if (nextStatus === 'removed') {
          await leaveVoiceParticipant(activeGroup.id, member.uid);
        }
      } else if (!errMsg) {
        errMsg = res.error || 'Could not update member.';
      }
    }

    if (ok) {
      showNotice(
        'ok',
        nextStatus === 'removed'
          ? `Removed ${member.name} from ${activeGroup.name}.`
          : `${member.name} is now approved in ${activeGroup.name}!`
      );
    } else {
      showNotice('err', errMsg || 'Could not update member.');
    }
    setMemberActionBusy(null);
  };

  const handleCopyInviteLink = async () => {
    if (!activeGroup || !user) return;
    const url = `${window.location.origin}/?group=${encodeURIComponent(activeGroup.id)}&invUid=${encodeURIComponent(user.uid)}&invName=${encodeURIComponent(user.fullName)}`;
    try {
      await navigator.clipboard.writeText(url);
      setInviteCopied(true);
      showNotice('ok', 'Invite link copied! Anyone you invite must still be accepted by the group host.');
      window.setTimeout(() => setInviteCopied(false), 2500);
    } catch {
      showNotice('err', 'Could not copy link right now.');
    }
  };

  // Voice Note Recording — fast {audio:true}, 7s timeout, never hangs on "Opening microphone…"
  const cancelOpeningMic = () => {
    micCancelledRef.current = true;
    setStartingRec(false);
    setMicError('');
    if (recStreamRef.current) {
      recStreamRef.current.getTracks().forEach((t) => t.stop());
      recStreamRef.current = null;
    }
  };

  const handleAudioFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMicError('');
    setModerationError(null);
    const maxBytes = isAdmin ? 4_500_000 : 320_000;
    if (file.size > maxBytes) {
      setMicError(
        isAdmin
          ? 'Audio file is too large (max ~4.5 MB).'
          : 'Audio clip is too large. Please pick a voice note under 30 seconds.'
      );
      return;
    }
    recordedAudioBlobRef.current = file;
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      if (!url.startsWith('data:audio/')) {
        setMicError('Please select a valid audio file (MP3, M4A, WAV, or WebM).');
        return;
      }
      setRecordedAudioUrl(url);
      setRecordedDuration(Math.max(1, Math.min(MAX_VOICE_NOTE_SECONDS, Math.round(file.size / 12000))));
    };
    reader.onerror = () => {
      setMicError('Could not read that audio file. Please try another clip.');
    };
    reader.readAsDataURL(file);
  };

  const handlePickMediaFile = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'file'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowMediaMenu(false);
    if (!file) return;
    const maxBytes = kind === 'image' ? 12 * 1024 * 1024 : 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      showNotice(
        'err',
        kind === 'image'
          ? 'Image is too large (max 12 MB).'
          : 'File is too large (max 25 MB).'
      );
      return;
    }
    const previewUrl = kind === 'image' ? URL.createObjectURL(file) : '';
    setPendingAttachment({
      kind,
      file,
      previewUrl,
      caption: '',
    });
  };

  const handleSendPendingAttachment = async () => {
    if (!activeGroup || !user || !pendingAttachment) return;
    const att = pendingAttachment;
    setUploadingMedia(true);
    setSending(true);
    let mediaUrl = '';
    let uploadErr = '';

    let uploadBlob: Blob = att.file;
    let uploadName = att.file.name;
    let uploadMime = att.file.type || undefined;
    if (att.kind === 'image') {
      const opt = await optimizeImageForUpload(att.file, {
        maxDimension: 1400,
        quality: 0.82,
        skipBelowBytes: 180_000,
      });
      uploadBlob = opt.blob;
      uploadName = opt.fileName;
      uploadMime = opt.contentType || uploadMime;
    }

    if (isSupabaseConfigured) {
      const up = await supabaseUploadGroupMedia({
        groupId: activeGroup.id,
        blob: uploadBlob,
        fileName: uploadName,
        contentType: uploadMime,
      });
      if (up.ok && up.url) {
        mediaUrl = up.url;
      } else {
        uploadErr = up.error || '';
      }
    }

    // Fallback for small images if Storage bucket hasn't been created yet
    if (!mediaUrl && att.kind === 'image' && att.file.size <= 350_000) {
      mediaUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(att.file);
      });
    }

    if (!mediaUrl) {
      setUploadingMedia(false);
      setSending(false);
      showNotice(
        'err',
        uploadErr
          ? `Upload failed (${uploadErr}). Run the latest SQL in Supabase to enable the group-media storage bucket.`
          : 'Could not upload file. Run the latest SQL in Supabase to enable media sharing.'
      );
      return;
    }

    const msgText = att.caption.trim() || (att.kind === 'image' ? 'Photo' : att.file.name);
    if (isSupabaseConfigured) {
      const sbRes = await supabaseSendGroupMessage({
        groupId: activeGroup.id,
        sender: user,
        senderIsHost: isHostOfActive,
        senderIsOfficial: isOwnerAdmin,
        type: att.kind,
        text: msgText,
        mediaUrl,
        fileName: uploadName,
        fileMime: uploadMime || 'application/octet-stream',
        fileSizeBytes: uploadBlob.size,
      });
      if (sbRes.ok && sbRes.message) {
        setSbMessages((prev) =>
          prev.some((x) => x.id === sbRes.message!.id) ? prev : [...prev, sbRes.message!]
        );
      } else {
        showNotice('err', sbRes.error || 'Could not send attachment.');
      }
    } else {
      showNotice('err', 'Connect Supabase Storage to share photos and files.');
    }

    if (att.previewUrl) URL.revokeObjectURL(att.previewUrl);
    setPendingAttachment(null);
    setUploadingMedia(false);
    setSending(false);
  };

  const startVoiceNoteRecording = async () => {
    if (!user) {
      onRequireLogin();
      return;
    }
    if (startingRec) {
      cancelOpeningMic();
      return;
    }
    if (recording) return;
    setMicError('');
    setModerationError(null);
    setAiVoiceError('');

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError(formatMicErrorMessage(new Error('MIC_UNSUPPORTED')));
      return;
    }

    micCancelledRef.current = false;
    setStartingRec(true);
    try {
      const stream = await requestMicStreamWithTimeout(7000);
      if (micCancelledRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      recStreamRef.current = stream;
      recChunksRef.current = [];
      recordedAudioBlobRef.current = null;
      setRecordedAudioUrl(null);
      setRecSeconds(0);

      // Clear low-bandwidth bitrate so even a full 20-minute teaching voice note stays lightweight (~3-4 MB)
      const rec = createSafeMediaRecorder(stream, isAdmin ? 24000 : 18000);
      mediaRecRef.current = rec;

      const startedAt = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onerror = () => {
        stopVoiceNoteRecording();
        setMicError('Recording interrupted. Tap the mic and try again.');
      };
      rec.onstop = () => {
        const dur = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        setRecordedDuration(Math.min(MAX_VOICE_NOTE_SECONDS, dur));
        const chunkType = rec.mimeType || pickSupportedAudioMime() || 'audio/webm';
        const blob = new Blob(recChunksRef.current, { type: chunkType });
        recordedAudioBlobRef.current = blob;
        stream.getTracks().forEach((t) => t.stop());
        recStreamRef.current = null;
        if (blob.size < 200) {
          setMicError('Voice note was too short. Tap the mic, speak clearly, then tap Stop.');
          setRecordedAudioUrl(null);
          recordedAudioBlobRef.current = null;
          return;
        }
        // Use fast object URL for instant preview even on 20-minute recordings!
        const objUrl = URL.createObjectURL(blob);
        setRecordedAudioUrl(objUrl);
      };

      // Timeslice 1000ms keeps memory smooth during long 20-minute voice lessons
      rec.start(1000);
      setStartingRec(false);
      setRecording(true);
      recTimerRef.current = window.setInterval(() => {
        setRecSeconds((s) => {
          if (s + 1 >= MAX_VOICE_NOTE_SECONDS) {
            stopVoiceNoteRecording();
            showNotice(
              'ok',
              'Maximum voice note length of 20 minutes reached. Recording stopped automatically — tap Send to share it.'
            );
            return MAX_VOICE_NOTE_SECONDS;
          }
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      setStartingRec(false);
      if (!micCancelledRef.current) {
        setMicError(formatMicErrorMessage(err));
      }
    }
  };

  const stopVoiceNoteRecording = () => {
    setStartingRec(false);
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      try {
        mediaRecRef.current.stop();
      } catch {
        // ignore
      }
    }
    setRecording(false);
  };

  const runServerModeration = async (payload: {
    type: 'text' | 'voice';
    text?: string;
    audioUrl?: string;
  }): Promise<{ allowed: boolean; reason?: string; suggestion?: string }> => {
    try {
      const idToken = await getAuthIdToken();
      if (!idToken) {
        return {
          allowed: false,
          reason: 'Please sign in with your verified email account first.',
        };
      }
      const res = await fetch('/api/chat/moderate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        allowed?: boolean;
        reason?: string;
        suggestion?: string;
      };
      if (json.allowed === false) {
        return {
          allowed: false,
          reason:
            json.reason ||
            'Denied: Only pure, standard English is allowed in Study Chat (no Pidgin or short words).',
          suggestion: json.suggestion,
        };
      }
      if (!res.ok) {
        return {
          allowed: false,
          reason: json.reason || 'Could not check your message right now. Please try again.',
        };
      }
      return { allowed: true };
    } catch {
      return {
        allowed: false,
        reason: 'Could not reach the pure English check service. Check your connection and try again.',
      };
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !user || !draftText.trim()) return;
    setModerationError(null);
    const trimmed = draftText.trim();

    // 1. Instant client-side check for shorthand ("u", "ur", "pls", etc.), Pidgin, and insults
    const localCheck = checkPureEnglishText(trimmed);
    if (!localCheck.allowed) {
      setModerationError({
        reason:
          localCheck.reason ||
          'Denied: Only pure standard English is allowed (no Pidgin English or short words).',
        suggestion: localCheck.suggestion,
      });
      return;
    }

    // 2. If signed in via Firebase, also run server-side AI check + save to Firestore.
    // On Supabase/Vercel sessions, save directly to Supabase group_messages just like WhatsApp!
    setSending(true);
    if (isCloudSignedIn) {
      setCheckingModeration(true);
      const serverCheck = await runServerModeration({ type: 'text', text: trimmed });
      setCheckingModeration(false);
      if (!serverCheck.allowed) {
        setSending(false);
        setModerationError({
          reason: serverCheck.reason || 'Denied: Only pure standard English is allowed.',
          suggestion: serverCheck.suggestion,
        });
        return;
      }

      const res = await sendGroupMessage({
        groupId: activeGroup.id,
        sender: user,
        senderIsHost: isHostOfActive,
        senderIsOfficial: isOwnerAdmin,
        type: 'text',
        text: trimmed,
      });
      if (isSupabaseConfigured) {
        void supabaseSendGroupMessage({
          groupId: activeGroup.id,
          sender: user,
          senderIsHost: isHostOfActive,
          senderIsOfficial: isOwnerAdmin,
          type: 'text',
          text: trimmed,
        }).then((sbRes) => {
          if (sbRes.ok && sbRes.message) {
            setSbMessages((prev) => [...prev, sbRes.message!]);
          }
        });
      }
      setSending(false);
      if (res.ok) {
        setDraftText('');
        setModerationError(null);
      } else {
        showNotice('err', res.error || 'Could not send message.');
      }
      return;
    }

    if (isSupabaseConfigured) {
      const sbRes = await supabaseSendGroupMessage({
        groupId: activeGroup.id,
        sender: user,
        senderIsHost: isHostOfActive,
        senderIsOfficial: isOwnerAdmin,
        type: 'text',
        text: trimmed,
      });
      setSending(false);
      if (sbRes.ok && sbRes.message) {
        setSbMessages((prev) =>
          prev.some((x) => x.id === sbRes.message!.id) ? prev : [...prev, sbRes.message!]
        );
        setDraftText('');
        setModerationError(null);
      } else {
        showNotice(
          'err',
          sbRes.error
            ? `Could not send message: ${sbRes.error}`
            : 'Could not send message. Please make sure the group_messages table is created in Supabase.'
        );
      }
      return;
    }

    setSending(false);
    showNotice('err', 'Please check your internet connection and try again.');
  };

  const handleSendVoiceNote = async () => {
    if (!activeGroup || !user || !recordedAudioUrl) return;
    setModerationError(null);
    setSending(true);
    setUploadingMedia(true);

    let finalAudioUrl = '';
    const rawBlob = recordedAudioBlobRef.current;

    // Upload directly to Supabase Storage `group-media` so even 20-minute voice notes stream smoothly!
    if (isSupabaseConfigured && rawBlob) {
      const ext = rawBlob.type.includes('mp4')
        ? 'm4a'
        : rawBlob.type.includes('ogg')
        ? 'ogg'
        : rawBlob.type.includes('mpeg')
        ? 'mp3'
        : 'webm';
      const up = await supabaseUploadGroupMedia({
        groupId: activeGroup.id,
        blob: rawBlob,
        fileName: `voice-note-${Date.now()}.${ext}`,
        contentType: rawBlob.type || 'audio/webm',
      });
      if (up.ok && up.url) {
        finalAudioUrl = up.url;
      }
    }

    // Fallback to inline base64 data URL only for short recordings if Storage bucket isn't ready
    if (!finalAudioUrl) {
      if (recordedAudioUrl.startsWith('data:audio/')) {
        finalAudioUrl = recordedAudioUrl;
      } else if (rawBlob && rawBlob.size <= 320_000) {
        finalAudioUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => resolve('');
          reader.readAsDataURL(rawBlob);
        });
      }
    }

    if (!finalAudioUrl) {
      setUploadingMedia(false);
      setSending(false);
      showNotice(
        'err',
        'Could not upload this long voice note. Please run the latest SQL in Supabase to enable the group-media storage bucket.'
      );
      return;
    }

    let okAny = false;
    let errMsg = '';

    if (isSupabaseConfigured) {
      const sbRes = await supabaseSendGroupMessage({
        groupId: activeGroup.id,
        sender: user,
        senderIsHost: isHostOfActive,
        senderIsOfficial: isOwnerAdmin,
        type: 'voice',
        text: 'Voice note',
        audioUrl: finalAudioUrl,
        audioDurationSec: recordedDuration,
      });
      if (sbRes.ok && sbRes.message) {
        okAny = true;
        setSbMessages((prev) =>
          prev.some((x) => x.id === sbRes.message!.id) ? prev : [...prev, sbRes.message!]
        );
      } else {
        errMsg = sbRes.error || 'Could not send voice note.';
      }
    }

    if (isCloudSignedIn && finalAudioUrl.length <= 445000) {
      const res = await sendGroupMessage({
        groupId: activeGroup.id,
        sender: user,
        senderIsHost: isHostOfActive,
        senderIsOfficial: isOwnerAdmin,
        type: 'voice',
        text: 'Voice note',
        audioUrl: finalAudioUrl,
        audioDurationSec: recordedDuration,
      });
      if (res.ok) okAny = true;
      else if (!errMsg) errMsg = res.error || 'Could not send voice note.';
    }

    setUploadingMedia(false);
    setSending(false);

    if (okAny) {
      if (recordedAudioUrl.startsWith('blob:')) URL.revokeObjectURL(recordedAudioUrl);
      recordedAudioBlobRef.current = null;
      setRecordedAudioUrl(null);
      setRecordedDuration(0);
      setModerationError(null);
    } else {
      showNotice('err', errMsg || 'Could not send voice note. Check your connection and try again.');
    }
  };

  // Owner-only: Convert recorded voice note OR typed script into clear Nigerian male AI voice
  const handleConvertToAiVoice = async (modeOverride?: 'audio' | 'text') => {
    if (!isAdmin) return;
    const mode = modeOverride || aiVoiceMode;
    setAiVoiceError('');
    if (mode === 'audio' && !recordedAudioUrl) {
      setAiVoiceError('Record a voice note using the mic button first, then tap Convert.');
      return;
    }
    if (mode === 'text' && aiVoiceText.trim().length < 2) {
      setAiVoiceError('Type the English message you want converted to Nigerian male AI voice.');
      return;
    }
    setAiVoiceBusy(true);
    setAiVoicePreview(null);
    try {
      const idToken = await getAuthIdToken();
      if (!idToken) {
        setAiVoiceError('Please sign in again first.');
        setAiVoiceBusy(false);
        return;
      }
      const res = await fetch('/api/chat/ai-voice', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          mode,
          audioUrl: mode === 'audio' ? recordedAudioUrl : undefined,
          text: mode === 'text' ? aiVoiceText.trim() : undefined,
          voice: aiVoiceActor,
        }),
      });
      const json = (await res.json()) as {
        audioUrl?: string;
        transcript?: string;
        durationSec?: number;
        error?: string;
      };
      if (!res.ok || !json.audioUrl) {
        setAiVoiceError(json.error || 'Could not generate the Nigerian male AI voice right now.');
        setAiVoiceBusy(false);
        return;
      }
      setAiVoicePreview({
        audioUrl: json.audioUrl,
        transcript: json.transcript || aiVoiceText.trim(),
        durationSec: json.durationSec || 5,
      });
      setShowAiVoicePanel(true);
    } catch {
      setAiVoiceError('Network error while generating AI voice. Please try again.');
    } finally {
      setAiVoiceBusy(false);
    }
  };

  const handleSendAiVoicePreview = async () => {
    if (!activeGroup || !user || !isAdmin || !aiVoicePreview) return;
    setSending(true);
    const res = await sendGroupMessage({
      groupId: activeGroup.id,
      sender: user,
      senderIsHost: isHostOfActive,
      senderIsOfficial: true,
      type: 'voice',
      text: aiVoicePreview.transcript.slice(0, 1200) || 'Voice announcement',
      audioUrl: aiVoicePreview.audioUrl,
      audioDurationSec: aiVoicePreview.durationSec,
    });
    setSending(false);
    if (res.ok) {
      setAiVoicePreview(null);
      setAiVoiceText('');
      setRecordedAudioUrl(null);
      setRecordedDuration(0);
      setShowAiVoicePanel(false);
      showNotice('ok', 'Clear Nigerian male AI voice note sent to the group!');
    } else {
      setAiVoiceError(res.error || 'Could not send AI voice note.');
    }
  };

  const handleSubmitGroupRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireLogin();
      return;
    }
    const planned = Number(createForm.plannedMembers);
    if (!createForm.name.trim() || createForm.name.trim().length < 3) {
      showNotice('err', 'Enter a group name (at least 3 characters).');
      return;
    }
    if (!createForm.reason.trim() || createForm.reason.trim().length < 10) {
      showNotice('err', 'Explain clearly why you want to create this group (at least 10 characters).');
      return;
    }
    if (!Number.isFinite(planned) || planned < 50) {
      showNotice('err', 'Minimum 50 planned members is required to apply for a verified group.');
      return;
    }
    setCreateBusy(true);
    const groupId = `grp-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    let sbOk = false;
    let fbOk = false;
    let lastError = '';

    if (isSupabaseConfigured) {
      const sbRes = await supabaseCreateStudyGroupRequest({
        id: groupId,
        name: createForm.name,
        subject: createForm.subject,
        description: createForm.description,
        reason: createForm.reason,
        plannedMembers: planned,
        creator: user,
        autoApproveAsAdmin: isAdmin,
      });
      sbOk = sbRes.ok;
      if (!sbRes.ok && sbRes.error) lastError = sbRes.error;
    }

    if (isCloudSignedIn) {
      const fbRes = await createStudyGroupRequest({
        id: groupId,
        name: createForm.name,
        subject: createForm.subject,
        description: createForm.description,
        reason: createForm.reason,
        plannedMembers: planned,
        creator: user,
        autoApproveAsAdmin: isAdmin,
      });
      fbOk = fbRes.ok;
      if (!fbRes.ok && fbRes.error && !lastError) lastError = fbRes.error;
    }

    setCreateBusy(false);
    if (sbOk || fbOk) {
      const nowMs = Date.now();
      const newGroup: StudyGroup = {
        id: groupId,
        name: createForm.name.trim().slice(0, 80),
        subject: createForm.subject,
        description: createForm.description.trim().slice(0, 300),
        reason: createForm.reason.trim().slice(0, 500),
        plannedMembers: Math.max(50, Math.min(5000, Math.round(planned || 50))),
        creatorUid: user.uid,
        creatorName: isAdmin ? OFFICIAL_BRAND_NAME : (user.fullName || 'Student').trim().slice(0, 80),
        status: isAdmin ? 'approved' : 'pending',
        isOfficial: isAdmin,
        postMode: 'open',
        isLive: false,
        liveTitle: '',
        liveHostUid: '',
        liveHostName: '',
        maxListeners: 200,
        createdAt: nowMs,
        updatedAt: nowMs,
      };
      setSbGroups((prev) => [newGroup, ...prev.filter((g) => g.id !== groupId)]);
      setShowCreateModal(false);
      setCreateForm({
        name: '',
        subject: 'biology',
        description: '',
        reason: '',
        plannedMembers: '50',
      });
      showNotice(
        'ok',
        isAdmin
          ? 'Verified study group created and live immediately!'
          : 'Success! Your group request has been sent to the Admin for approval.'
      );
    } else {
      showNotice('err', lastError || 'Could not submit request. Please check your connection and try again.');
    }
  };

  // Offline State Banner
  if (!isOnline) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
          <WifiOff className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-[#0B1F3A]">
          Online Chat Needs Mobile Data
        </h1>
        <p className="text-sm text-[#475569]">
          You are currently offline. Turn on mobile data or Wi-Fi to chat in verified study groups,
          send voice notes, and join live voice lessons. Your textbooks and CBT practice still work
          offline right now!
        </p>
        <button
          type="button"
          onClick={onGoPractice}
          className="rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-bold text-[#FDE047]"
        >
          Go to Offline CBT Practice
        </button>
      </div>
    );
  }

  // GROUP CHAT VIEW
  if (activeGroup) {
    const liveListenersList = voiceParticipants.filter((p) => !p.isHost);
    const liveCountShown = Math.max(liveListenersList.length, wsListenerCount);
    const hostParticipant = voiceParticipants.find((p) => p.isHost);

    return (
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-4">
        {notice && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
              notice.type === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-red-300 bg-red-50 text-red-900'
            }`}
          >
            {notice.msg}
          </div>
        )}

        {/* Group Header */}
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (inVoiceRole) void stopVoiceSession(activeGroup.id, false);
                setActiveGroupId(null);
              }}
              className="mt-0.5 rounded-lg border border-[#CBD5E1] p-2 text-[#0B1F3A] hover:bg-[#F8FAFC] shrink-0"
              aria-label="Back to groups"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            {isAdmin && onGoAdmin && (
              <button
                type="button"
                onClick={onGoAdmin}
                className="mt-0.5 shrink-0 rounded-lg border border-[#0B1F3A]/20 bg-[#EEF2F7] px-2.5 py-2 text-[11px] font-bold text-[#0B1F3A] hover:bg-[#E2E8F0]"
              >
                Admin
              </button>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#0B1F3A] truncate">
                  {activeGroup.name}
                </h1>
                <StarBadge tier={activeStarTier} />
                {isAnnouncementsOnly && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                    <Megaphone className="h-3 w-3" /> Announcements Only
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#64748B]">
                {isInteractionGroup
                  ? `Open Community Lounge · Students from different schools · ${activeApprovedCount} member${activeApprovedCount === 1 ? '' : 's'}`
                  : isOfficialGroup
                  ? `Official ${OFFICIAL_BRAND_NAME} ${isAnnouncementsOnly ? 'Announcements' : 'Hub'} · ${activeApprovedCount} member${activeApprovedCount === 1 ? '' : 's'} · ${isAnnouncementsOnly ? 'Only TopicEdge UTME posts updates' : 'Open Q&A (Pure English Only)'}`
                  : `${SUBJECT_LABELS[activeGroup.subject]} · Host: ${activeHostDisplayName} · ${activeApprovedCount} approved member${activeApprovedCount === 1 ? '' : 's'}${activeStarTier.nextTarget ? ` · Next star at ${activeStarTier.nextTarget.toLocaleString()}` : ''}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isHostOfActive && (
              <button
                type="button"
                disabled={officialBusy}
                onClick={async () => {
                  const nextMode = isAnnouncementsOnly ? 'open' : 'announcements';
                  setOfficialBusy(true);
                  const res = await setStudyGroupPostMode({
                    groupId: activeGroup.id,
                    postMode: nextMode,
                  });
                  setOfficialBusy(false);
                  if (res.ok) {
                    showNotice(
                      'ok',
                      nextMode === 'announcements'
                        ? 'Switched to Announcements Only — only you can post updates now.'
                        : 'Switched to Open Q&A — approved members can chat in Pure English.'
                    );
                  } else {
                    showNotice('err', res.error || 'Could not update posting mode.');
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                  isAnnouncementsOnly
                    ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                }`}
              >
                <Megaphone className="h-3.5 w-3.5" />
                {isAnnouncementsOnly ? 'Announcements Only' : 'Open Q&A'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMembersTab(isHostOfActive && pendingMembers.length > 0 ? 'pending' : 'approved');
                setShowMembersModal(true);
              }}
              className="relative inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#F8FAFC]"
            >
              <Users className="h-3.5 w-3.5 text-[#D4A017]" />
              Members ({approvedMembers.length})
              {isHostOfActive && pendingMembers.length > 0 && (
                <span className="ml-0.5 rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                  {pendingMembers.length}
                </span>
              )}
            </button>
            {!user ? (
              <button
                type="button"
                onClick={onRequireLogin}
                className="rounded-xl bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-[#FDE047]"
              >
                Sign In to Chat
              </button>
            ) : !isCloudSignedIn ? null : isApprovedMemberOfActive ? (
              !isHostOfActive && (
                <button
                  type="button"
                  onClick={() => void leaveStudyGroup(activeGroup.id, user.uid)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs font-bold text-[#475569] hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" /> Leave
                </button>
              )
            ) : isPendingMemberOfActive ? (
              <span className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
                <Clock className="h-3.5 w-3.5" /> Pending Host Approval
              </span>
            ) : isRemovedFromActive ? (
              <span className="inline-flex items-center gap-1 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-900">
                <Ban className="h-3.5 w-3.5" /> Removed
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void handleRequestJoinGroup()}
                className="rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
              >
                Request to Join
              </button>
            )}
          </div>
        </div>

        {/* Weekly Competition Winner Spotlight — shown strictly inside TopicEdge Competition channel */}
        {isCompetitionGroup && latestWinnerRound?.winner && (
          <div className="rounded-2xl border-2 border-[#D4A017] bg-gradient-to-r from-[#FFFBEB] via-[#FEF3C7] to-[#FFEDD5] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              {latestWinnerRound.winner.photoUrl ? (
                <img
                  src={latestWinnerRound.winner.photoUrl}
                  alt={latestWinnerRound.winner.name}
                  loading="lazy"
                  decoding="async"
                  className="h-10 w-10 shrink-0 rounded-full border-2 border-[#D4A017] object-cover"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0B1F3A] text-xs font-extrabold text-[#FDE047] border-2 border-[#D4A017]">
                  <Crown className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-800">
                  <Trophy className="h-3 w-3" /> This Week&apos;s Saturday Champion · ₦{latestWinnerRound.prizeNaira} Airtime
                </div>
                <div className="truncate text-sm font-extrabold text-[#0B1F3A]">
                  {latestWinnerRound.winner.name} —{' '}
                  <span className="text-amber-700 tabular-nums">{latestWinnerRound.winner.scoreOver400} / 400</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCompetitionTab('competition')}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
            >
              <Crown className="h-3.5 w-3.5" />
              View Champion Card
            </button>
          </div>
        )}

        {/* Competition / Group Chat tab bar exclusively inside TopicEdge Competition */}
        {isCompetitionGroup && (
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#CBD5E1] bg-white p-1.5 shadow-sm">
            <button
              type="button"
              onClick={() => setCompetitionTab('competition')}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold transition ${
                competitionTab === 'competition'
                  ? 'bg-[#0B1F3A] text-[#FDE047] shadow-sm'
                  : 'text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              <Trophy className="h-4 w-4" />
              Weekly Competition
            </button>
            <button
              type="button"
              onClick={() => setCompetitionTab('chat')}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold transition ${
                competitionTab === 'chat'
                  ? 'bg-[#0B1F3A] text-[#FDE047] shadow-sm'
                  : 'text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              <MessageCircle className="h-4 w-4" />
              Group Chat ({messages.length})
            </button>
          </div>
        )}

        {/* Competition Hub Tab */}
        {isCompetitionGroup && competitionTab === 'competition' && (
          <CompetitionPanel
            user={user}
            isAdmin={isAdmin}
            isCloudSignedIn={isCloudSignedIn}
            rounds={competitionRounds}
            allQuestions={allQuestions}
            cloudUsers={cloudUsers}
            unlockedSubjectIds={unlockedSubjectIds}
            onRequireSignIn={onRequireLogin}
            onGoPricing={onGoPricing}
          />
        )}

        {/* Normal Messages Feed & 20-min Voice Notes (TopicEdge Interaction, Competition Group Chat, Announcements & Peer Groups) */}
        {(!isCompetitionGroup || competitionTab === 'chat') && (
        <div className="rounded-2xl border border-[#CBD5E1] bg-white flex flex-col overflow-hidden h-[56vh] min-h-[380px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAFC]">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs text-[#64748B] px-4">
                <MessageCircle className="h-8 w-8 text-[#94A3B8] mb-2" />
                No messages yet. Say hello, ask a JAMB question, or send a voice note!
              </div>
            ) : (
              messages.map((m, msgIdx) => {
                const isMine = user?.uid === m.senderUid;
                const isTrueOwnerMsg = ownerAdminUids.has(m.senderUid);
                const isOfficialMsg = Boolean(isOfficialGroup && isTrueOwnerMsg);
                const isTrueGroupCreator = Boolean(
                  !isOfficialGroup &&
                    activeGroup.creatorUid !== 'owner' &&
                    m.senderUid === activeGroup.creatorUid
                );
                const msgSenderName = isMine
                  ? user?.fullName || 'You'
                  : resolveParticipantName(m.senderUid, m.senderName, isOfficialMsg);
                const msgStars = isOfficialMsg
                  ? 3
                  : isTrueGroupCreator
                  ? activeStarTier.stars
                  : 0;
                const viewers = readStates.filter(
                  (r) => r.uid !== m.senderUid && r.lastSeenAt >= m.createdAt
                );
                const seenCount = viewers.length;
                const reactionEntries = Object.entries(m.reactions || {}).filter(
                  ([, uids]) => Array.isArray(uids) && uids.length > 0
                );
                const isReactionPickerOpen = openReactionMsgId === m.id;
                const handleBubbleTapToReact = (e: ReactMouseEvent<HTMLDivElement>) => {
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('button, audio, a, input, textarea, [data-reaction-picker="true"]')) {
                    return;
                  }
                  setOpenReactionMsgId((prev) => (prev === m.id ? null : m.id));
                };
                return (
                  <div
                    key={m.id}
                    className={`flex gap-2.5 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    <Avatar
                      name={msgSenderName}
                      photoUrl={
                        m.senderPhotoUrl ||
                        members.find((mem) => mem.uid === m.senderUid)?.photoUrl
                      }
                      size="xs"
                    />
                    <div
                      data-reaction-scope="true"
                      onClick={handleBubbleTapToReact}
                      title={
                        m.type === 'voice'
                          ? 'Tap this voice note to react'
                          : 'Tap to react'
                      }
                      className={`relative max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 shadow-sm cursor-pointer transition ${
                        isMine
                          ? 'bg-[#0B1F3A] text-white rounded-tr-sm'
                          : isOfficialMsg
                          ? 'bg-[#FFFDF5] border border-[#D4A017] text-[#0B1F3A] rounded-tl-sm'
                          : 'bg-white border border-[#E2E8F0] text-[#0B1F3A] rounded-tl-sm'
                      } ${isReactionPickerOpen ? 'ring-2 ring-[#D4A017]/60' : ''}`}
                    >
                      {isReactionPickerOpen && (
                        <div
                          data-reaction-picker="true"
                          className={`absolute z-30 flex items-center gap-1 rounded-full border border-[#CBD5E1] bg-white px-2 py-1 shadow-lg ${
                            msgIdx === 0 ? 'top-2' : '-top-11'
                          } ${isMine ? 'right-0' : 'left-0'}`}
                        >
                          {VOICE_REACTION_OPTIONS.map((opt) => {
                            const reacted = Boolean(
                              user?.uid &&
                                m.reactions?.[opt.emoji]?.some((entry) => entry.uid === user.uid)
                            );
                            return (
                              <button
                                key={opt.emoji}
                                type="button"
                                disabled={reactingMsgId === m.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleToggleMessageReaction(m, opt.emoji);
                                }}
                                title={opt.label}
                                aria-label={opt.label}
                                className={`flex h-8 w-8 items-center justify-center rounded-full text-lg leading-none transition hover:scale-125 hover:bg-amber-50 active:scale-95 ${
                                  reacted ? 'bg-amber-100 ring-1 ring-amber-400' : ''
                                }`}
                              >
                                {opt.emoji}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] mb-1">
                        <span
                          className={`font-bold ${
                            isMine ? 'text-[#FDE047]' : 'text-[#0B1F3A]'
                          }`}
                        >
                          {msgSenderName}
                        </span>
                        {msgStars > 0 && (
                          <span
                            className={`inline-flex items-center ${
                              isMine || isOfficialMsg ? 'text-[#D4A017]' : 'text-emerald-600'
                            } ${isMine ? '!text-[#FDE047]' : ''}`}
                            title={isOfficialMsg ? 'Official Verified (3 Stars)' : `${msgStars}-Star Verified Host`}
                          >
                            <StarIcons count={msgStars} />
                          </span>
                        )}
                        {isOfficialMsg ? (
                          <span className="rounded bg-[#D4A017] px-1.5 py-0.2 font-bold text-[#0B1F3A] uppercase">
                            Official
                          </span>
                        ) : (
                          isTrueGroupCreator && (
                            <span className="rounded bg-emerald-600 px-1.5 py-0.2 font-bold text-white uppercase">
                              Host
                            </span>
                          )
                        )}
                        <span className={isMine ? 'text-slate-300' : 'text-[#94A3B8]'}>
                          {formatTime(m.createdAt)}
                        </span>
                        {(isMine || isOwnerAdmin || isHostOfActive) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isCloudSignedIn) void deleteGroupMessage(activeGroup.id, m.id);
                              if (isSupabaseConfigured) {
                                setSbMessages((prev) => prev.filter((x) => x.id !== m.id));
                                void supabaseDeleteGroupMessage(m.id, activeGroup.id);
                              }
                            }}
                            className={`ml-auto hover:opacity-100 opacity-60 ${
                              isMine ? 'text-red-300' : 'text-red-600'
                            }`}
                            title="Delete message"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      {m.type === 'voice' && m.audioUrl ? (
                        <div className="space-y-1">
                          <div className="text-[11px] opacity-80 inline-flex items-center gap-1 tabular-nums">
                            <Play className="h-3 w-3" /> Voice Note ({formatDuration(m.audioDurationSec || 0)})
                          </div>
                          <audio controls preload="metadata" src={m.audioUrl} className="w-56 sm:w-64 h-8" />
                          {m.text && m.text !== 'Voice note' && (
                            <p className={`text-[11px] leading-snug pt-0.5 ${isMine ? 'text-slate-200' : 'text-[#475569]'}`}>
                              {m.text}
                            </p>
                          )}
                        </div>
                      ) : m.type === 'image' && (m.mediaUrl || m.audioUrl) ? (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setLightboxZoom(1);
                              setLightboxImg({
                                url: m.mediaUrl || m.audioUrl || '',
                                fileName: m.fileName || 'topicedge-photo.jpg',
                              });
                            }}
                            className="group relative block overflow-hidden rounded-xl border border-black/10"
                            title="Tap to zoom or save"
                          >
                            <img
                              src={m.mediaUrl || m.audioUrl}
                              alt={m.text || m.fileName || 'Shared image'}
                              loading="lazy"
                              decoding="async"
                              className="max-h-72 w-auto rounded-xl object-cover transition group-hover:scale-[1.02]"
                            />
                            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">
                              <ZoomIn className="h-3 w-3" /> Zoom
                            </span>
                          </button>
                          <div className="flex items-center justify-between gap-2">
                            {m.text && m.text !== 'Photo' ? (
                              <p className="text-xs leading-snug break-words">{m.text}</p>
                            ) : (
                              <span />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void downloadMediaFile(
                                  m.mediaUrl || m.audioUrl || '',
                                  m.fileName || 'topicedge-photo.jpg'
                                )
                              }
                              className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
                                isMine
                                  ? 'bg-white/15 text-[#FDE047] hover:bg-white/25'
                                  : 'bg-slate-100 text-[#0B1F3A] hover:bg-slate-200'
                              }`}
                            >
                              <Download className="h-3 w-3" /> Save
                            </button>
                          </div>
                        </div>
                      ) : m.type === 'file' && (m.mediaUrl || m.audioUrl) ? (
                        <div className="space-y-1.5">
                          <div
                            className={`flex items-center gap-2.5 rounded-xl border p-2.5 ${
                              isMine
                                ? 'border-white/15 bg-white/10'
                                : 'border-[#E2E8F0] bg-[#F8FAFC]'
                            }`}
                          >
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                                isMine ? 'bg-[#D4A017] text-[#0B1F3A]' : 'bg-[#0B1F3A] text-[#FDE047]'
                              }`}
                            >
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-bold">
                                {m.fileName || m.text || 'Shared document'}
                              </div>
                              {m.fileSizeBytes ? (
                                <div className="text-[10px] opacity-75 tabular-nums">
                                  {formatBytesShort(m.fileSizeBytes)}
                                </div>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void downloadMediaFile(
                                  m.mediaUrl || m.audioUrl || '',
                                  m.fileName || 'topicedge-document'
                                )
                              }
                              className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-bold ${
                                isMine
                                  ? 'bg-[#FDE047] text-[#0B1F3A] hover:bg-amber-300'
                                  : 'bg-[#0B1F3A] text-[#FDE047] hover:bg-[#132E54]'
                              }`}
                            >
                              <Download className="h-3 w-3" /> Save
                            </button>
                          </div>
                          {m.text && m.text !== m.fileName && (
                            <p className="text-xs leading-snug break-words">{m.text}</p>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                          {m.text}
                        </p>
                      )}

                      {/* Saved Supabase Cloud Emoji Reactions + Visible Reactor Names */}
                      {reactionEntries.length > 0 && (() => {
                        const getReactorLabel = (entry: { uid: string; name: string }) => {
                          if (user?.uid && entry.uid === user.uid) return 'You';
                          const isOfficialReactor = Boolean(
                            isOfficialGroup && ownerAdminUids.has(entry.uid)
                          );
                          return resolveParticipantName(
                            entry.uid,
                            entry.name,
                            isOfficialReactor
                          );
                        };
                        const allNamedReactors: Array<{
                          uid: string;
                          emoji: string;
                          displayName: string;
                        }> = [];
                        for (const [emoji, list] of reactionEntries) {
                          for (const entry of list) {
                            allNamedReactors.push({
                              uid: entry.uid,
                              emoji,
                              displayName: getReactorLabel(entry),
                            });
                          }
                        }
                        const uniqueNames = Array.from(
                          new Set(allNamedReactors.map((r) => r.displayName))
                        );
                        const previewNames = uniqueNames.slice(0, 3).join(', ');
                        const extraCount = Math.max(0, uniqueNames.length - 3);
                        const totalReactionCount = allNamedReactors.length;
                        return (
                          <div className="mt-2 space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              {reactionEntries.map(([emoji, list]) => {
                                const hasReacted = Boolean(
                                  user?.uid && list.some((entry) => entry.uid === user.uid)
                                );
                                const label = REACTION_LABEL_BY_EMOJI[emoji] || 'Reaction';
                                const namesList = list.map(getReactorLabel).join(', ');
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    disabled={reactingMsgId === m.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleToggleMessageReaction(m, emoji);
                                    }}
                                    title={`${label} · ${namesList} — tap to toggle yours`}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold transition hover:scale-105 active:scale-95 ${
                                      hasReacted
                                        ? isMine
                                          ? 'border-[#FDE047] bg-[#FDE047]/20 text-[#FDE047]'
                                          : 'border-amber-400 bg-amber-50 text-[#0B1F3A]'
                                        : isMine
                                        ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:bg-slate-100'
                                    }`}
                                  >
                                    <span className="text-xs leading-none">{emoji}</span>
                                    <span className="tabular-nums">{list.length}</span>
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReactionsModalTab('all');
                                  setReactionsModalMsgId(m.id);
                                }}
                                title="See names of everyone who reacted"
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                                  isMine
                                    ? 'text-[#FDE047] hover:bg-white/10'
                                    : 'text-[#0B1F3A] hover:bg-amber-50'
                                }`}
                              >
                                <Users className="h-3 w-3" />
                                <span>See names ({totalReactionCount})</span>
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReactionsModalTab('all');
                                setReactionsModalMsgId(m.id);
                              }}
                              className={`block max-w-full truncate text-left text-[10px] leading-snug hover:underline ${
                                isMine ? 'text-slate-300' : 'text-[#64748B]'
                              }`}
                              title="Tap to view everyone who reacted"
                            >
                              Reacted by <span className="font-semibold">{previewNames}</span>
                              {extraCount > 0 ? ` +${extraCount} more` : ''}
                            </button>
                          </div>
                        );
                      })()}

                      {/* WhatsApp-Style Read Receipt Row: React trigger + 1 tick (sent) / 2 ticks (seen) + clickable round count circle */}
                      <div
                        className={`mt-1.5 pt-1 border-t flex items-center justify-between gap-2 ${
                          isMine ? 'border-white/10' : 'border-slate-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenReactionMsgId((prev) => (prev === m.id ? null : m.id));
                          }}
                          title="React with Love, Fire, Angry or more"
                          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition ${
                            isMine
                              ? 'text-slate-300 hover:bg-white/10 hover:text-[#FDE047]'
                              : 'text-[#64748B] hover:bg-amber-50 hover:text-[#0B1F3A]'
                          }`}
                        >
                          <SmilePlus className="h-3.5 w-3.5" />
                          <span>React</span>
                        </button>
                        <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${
                            seenCount > 0
                              ? isMine
                                ? 'text-sky-300'
                                : 'text-emerald-600'
                              : isMine
                              ? 'text-slate-300'
                              : 'text-slate-400'
                          }`}
                          title={seenCount > 0 ? `Seen by ${seenCount} member${seenCount === 1 ? '' : 's'}` : 'Sent — nobody else has viewed yet'}
                        >
                          {seenCount > 0 ? (
                            <CheckCheck className="h-3.5 w-3.5" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => setViewersModalMsg(m)}
                          className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold transition ${
                            seenCount > 0
                              ? isMine
                                ? 'bg-sky-400/20 text-sky-200 border border-sky-300/40 hover:bg-sky-400/30'
                                : 'bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100'
                              : isMine
                              ? 'bg-white/10 text-slate-300 border border-white/20 hover:bg-white/20'
                              : 'bg-slate-100 text-slate-500 border border-slate-200 hover:bg-slate-200'
                          }`}
                          title="Tap to see who viewed this message"
                        >
                          {seenCount}
                        </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Composer */}
          <div className="border-t border-[#E2E8F0] bg-white p-3 space-y-2">
            {!user ? (
              <div className="flex items-center justify-between gap-2 text-xs text-[#475569]">
                <span>Sign in to send messages &amp; voice notes.</span>
                <button
                  type="button"
                  onClick={onRequireLogin}
                  className="rounded-lg bg-[#0B1F3A] px-3 py-1.5 font-bold text-[#FDE047]"
                >
                  Sign In
                </button>
              </div>
            ) : isCloudSignedIn && isRemovedFromActive ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900 flex items-center gap-2">
                <Ban className="h-4 w-4 shrink-0" />
                You were removed from this group by the group host. You can no longer send messages or join live lessons here.
              </div>
            ) : isCloudSignedIn && isPendingMemberOfActive ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950 flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0" />
                Your request to join is waiting for the group host to accept you. Once accepted, you can chat and join voice lessons.
              </div>
            ) : isCloudSignedIn && !isApprovedMemberOfActive ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                <span>Request to join this group. Once the group host accepts you, you can send messages &amp; voice notes.</span>
                <button
                  type="button"
                  onClick={() => void handleRequestJoinGroup()}
                  className="rounded-lg bg-[#0B1F3A] px-3.5 py-2 font-bold text-[#FDE047]"
                >
                  Request to Join
                </button>
              </div>
            ) : isAnnouncementsOnly && !isHostOfActive ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <Megaphone className="h-4 w-4 shrink-0 text-[#D4A017]" />
                  {isOfficialGroup
                    ? 'Official TopicEdge UTME Announcements — Only TopicEdge UTME posts updates here. Want to talk with students from different schools?'
                    : 'Announcements Only — Only the group host can post updates here right now.'}
                </span>
                {isOfficialGroup && groups.some((g) => g.id === OFFICIAL_INTERACTION_GROUP_ID) && (
                  <button
                    type="button"
                    onClick={() => setActiveGroupId(OFFICIAL_INTERACTION_GROUP_ID)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    Go to {OFFICIAL_INTERACTION_GROUP_NAME}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Pure English Only — No Pidgin English or short words (write &ldquo;you&rdquo;, not &ldquo;u&rdquo;).
                  </span>
                  {checkingModeration && (
                    <span className="text-[11px] font-bold text-[#0B1F3A]">Checking English…</span>
                  )}
                </div>

                {moderationError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 space-y-0.5"
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      {moderationError.reason}
                    </div>
                    {moderationError.suggestion && (
                      <div className="text-[11px] text-red-800 pl-5">
                        {moderationError.suggestion}
                      </div>
                    )}
                  </div>
                )}

                {recordedAudioUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-xs font-bold text-emerald-900">
                        Voice Note ({recordedDuration}s)
                      </span>
                      <audio controls src={recordedAudioUrl} className="h-8 max-w-[200px]" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRecordedAudioUrl(null);
                          setModerationError(null);
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={sending || aiVoiceBusy}
                        onClick={() => void handleSendVoiceNote()}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {sending ? 'Sending…' : 'Send Voice'}
                      </button>
                    </div>
                  </div>
                )}

                {isAdmin && showAiVoicePanel && (
                  <div className="rounded-xl border border-[#D4A017] bg-[#FFFDF5] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A]">
                        <Sparkles className="h-3.5 w-3.5 text-[#D4A017]" />
                        Owner AI Voice Studio (Clear Nigerian Male Voice)
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAiVoicePanel(false);
                          setAiVoiceError('');
                        }}
                        className="p-0.5 text-[#64748B] hover:text-[#0B1F3A]"
                        aria-label="Close AI Voice Studio"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setAiVoiceMode('text')}
                        className={`rounded-lg px-2.5 py-1 font-bold ${
                          aiVoiceMode === 'text'
                            ? 'bg-[#0B1F3A] text-[#FDE047]'
                            : 'border border-[#CBD5E1] bg-white text-[#334155]'
                        }`}
                      >
                        Type Message
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiVoiceMode('audio')}
                        className={`rounded-lg px-2.5 py-1 font-bold ${
                          aiVoiceMode === 'audio'
                            ? 'bg-[#0B1F3A] text-[#FDE047]'
                            : 'border border-[#CBD5E1] bg-white text-[#334155]'
                        }`}
                      >
                        From My Recording
                      </button>
                      <select
                        value={aiVoiceActor}
                        onChange={(e) =>
                          setAiVoiceActor(e.target.value as 'Charon' | 'Fenrir' | 'Puck')
                        }
                        className="ml-auto rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-bold text-[#0B1F3A]"
                      >
                        <option value="Charon">Warm Male (Charon)</option>
                        <option value="Fenrir">Deep Male (Fenrir)</option>
                        <option value="Puck">Bright Male (Puck)</option>
                      </select>
                    </div>

                    {aiVoiceMode === 'text' ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={aiVoiceText}
                          onChange={(e) => {
                            setAiVoiceText(e.target.value);
                            if (aiVoiceError) setAiVoiceError('');
                          }}
                          placeholder="Type announcement to speak clearly in Nigerian male AI voice..."
                          maxLength={1000}
                          className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0B1F3A]"
                        />
                        <button
                          type="button"
                          disabled={aiVoiceBusy || !aiVoiceText.trim()}
                          onClick={() => void handleConvertToAiVoice('text')}
                          className="shrink-0 inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {aiVoiceBusy ? 'Generating…' : 'Generate Voice'}
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-[11px] text-[#475569]">
                        <span>
                          {recordedAudioUrl
                            ? `Ready to convert your ${recordedDuration}s recording into a clear Nigerian male AI voice.`
                            : 'Tap the Mic button below, record your message, then click Convert.'}
                        </span>
                        <button
                          type="button"
                          disabled={aiVoiceBusy || !recordedAudioUrl}
                          onClick={() => void handleConvertToAiVoice('audio')}
                          className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-bold text-[#FDE047] disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" />
                          {aiVoiceBusy ? 'Converting…' : 'Convert Recording'}
                        </button>
                      </div>
                    )}

                    {aiVoiceError && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-900">
                        {aiVoiceError}
                      </div>
                    )}

                    {aiVoicePreview && (
                      <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-emerald-900">
                            Preview — Nigerian Male AI Voice ({aiVoicePreview.durationSec}s)
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setAiVoicePreview(null)}
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700"
                            >
                              Discard
                            </button>
                            <button
                              type="button"
                              disabled={sending}
                              onClick={() => void handleSendAiVoicePreview()}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <Send className="h-3 w-3" />
                              {sending ? 'Sending…' : 'Send to Group'}
                            </button>
                          </div>
                        </div>
                        <audio controls src={aiVoicePreview.audioUrl} className="w-full h-8" />
                        {aiVoicePreview.transcript && (
                          <p className="text-[11px] text-emerald-950/90 italic">
                            &ldquo;{aiVoicePreview.transcript}&rdquo;
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={handleAudioFilePick}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handlePickMediaFile(e, 'image')}
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handlePickMediaFile(e, 'image')}
                />
                <input
                  ref={docFileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.zip,application/pdf"
                  className="hidden"
                  onChange={(e) => handlePickMediaFile(e, 'file')}
                />

                {pendingAttachment && (
                  <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-2.5 space-y-2">
                    <div className="flex items-start gap-2.5">
                      {pendingAttachment.kind === 'image' && pendingAttachment.previewUrl ? (
                        <img
                          src={pendingAttachment.previewUrl}
                          alt="Preview"
                          decoding="async"
                          className="h-16 w-16 shrink-0 rounded-lg border border-[#CBD5E1] object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#0B1F3A] text-[#FDE047]">
                          <FileText className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="truncate text-xs font-bold text-[#0B1F3A]">
                          {pendingAttachment.file.name}
                        </div>
                        <div className="text-[10px] text-[#64748B] tabular-nums">
                          {formatBytesShort(pendingAttachment.file.size)}
                        </div>
                        <input
                          type="text"
                          value={pendingAttachment.caption}
                          onChange={(e) =>
                            setPendingAttachment((prev) =>
                              prev ? { ...prev, caption: e.target.value } : null
                            )
                          }
                          placeholder="Add an optional caption..."
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs focus:border-[#0B1F3A] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (pendingAttachment.previewUrl) URL.revokeObjectURL(pendingAttachment.previewUrl);
                          setPendingAttachment(null);
                        }}
                        className="p-1 text-[#64748B] hover:text-red-600"
                        aria-label="Cancel attachment"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => void handleSendPendingAttachment()}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] py-2 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {uploadingMedia
                        ? 'Uploading & Sending...'
                        : pendingAttachment.kind === 'image'
                        ? 'Send Photo to Group'
                        : 'Send File to Group'}
                    </button>
                  </div>
                )}

                {showMediaMenu && (
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-2">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="flex flex-col items-center gap-1 rounded-lg bg-white border border-[#E2E8F0] py-2.5 text-[11px] font-bold text-[#0B1F3A] hover:border-[#0B1F3A]"
                    >
                      <Camera className="h-4 w-4 text-emerald-700" />
                      Open Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="flex flex-col items-center gap-1 rounded-lg bg-white border border-[#E2E8F0] py-2.5 text-[11px] font-bold text-[#0B1F3A] hover:border-[#0B1F3A]"
                    >
                      <ImageIcon className="h-4 w-4 text-blue-700" />
                      Gallery
                    </button>
                    <button
                      type="button"
                      onClick={() => docFileInputRef.current?.click()}
                      className="flex flex-col items-center gap-1 rounded-lg bg-white border border-[#E2E8F0] py-2.5 text-[11px] font-bold text-[#0B1F3A] hover:border-[#0B1F3A]"
                    >
                      <Paperclip className="h-4 w-4 text-amber-700" />
                      Book / File
                    </button>
                  </div>
                )}

                {startingRec && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-ping" />
                      Connecting microphone… (tap Allow if prompted)
                    </span>
                    <button
                      type="button"
                      onClick={cancelOpeningMic}
                      className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {micError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900 space-y-2"
                  >
                    <div className="font-semibold leading-snug">{micError}</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startVoiceNoteRecording()}
                        className="rounded-lg bg-[#0B1F3A] px-2.5 py-1 text-[11px] font-bold text-[#FDE047]"
                      >
                        Try Mic Again
                      </button>
                      <button
                        type="button"
                        onClick={() => audioFileInputRef.current?.click()}
                        className="rounded-lg border border-[#0B1F3A] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B1F3A] hover:bg-slate-50"
                      >
                        Pick Audio File
                      </button>
                      <button
                        type="button"
                        onClick={() => setMicError('')}
                        className="ml-auto text-[11px] font-bold text-red-700 hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

                {recording && (
                  <div className="flex items-center justify-between rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-900">
                    <span className="inline-flex items-center gap-2 tabular-nums">
                      <span className="h-2.5 w-2.5 rounded-full bg-red-600 animate-pulse" />
                      Recording voice note… {formatDuration(recSeconds)} / {formatDuration(MAX_VOICE_NOTE_SECONDS)}
                    </span>
                    <button
                      type="button"
                      onClick={stopVoiceNoteRecording}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1 text-white"
                    >
                      <Square className="h-3 w-3" /> Stop
                    </button>
                  </div>
                )}

                <form onSubmit={handleSendText} className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      recording ? stopVoiceNoteRecording() : void startVoiceNoteRecording()
                    }
                    className={`shrink-0 flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                      recording
                        ? 'border-red-500 bg-red-600 text-white'
                        : startingRec
                        ? 'border-amber-400 bg-amber-100 text-amber-900'
                        : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#0B1F3A] hover:bg-[#EEF2F7]'
                    }`}
                    title={
                      recording
                        ? 'Stop recording'
                        : startingRec
                        ? 'Cancel connecting mic'
                        : 'Record voice note (up to 20 minutes)'
                    }
                  >
                    {recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => setShowMediaMenu((v) => !v)}
                    className={`shrink-0 flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                      showMediaMenu
                        ? 'border-[#0B1F3A] bg-[#0B1F3A] text-[#FDE047]'
                        : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#0B1F3A] hover:bg-[#EEF2F7]'
                    }`}
                    title="Camera, Gallery, or Send File / Book"
                    aria-label="Open Camera, Gallery, or Send File"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                  <input
                    type="text"
                    value={draftText}
                    onChange={(e) => {
                      setDraftText(e.target.value);
                      if (moderationError) setModerationError(null);
                    }}
                    placeholder="Write in full, standard English..."
                    maxLength={1200}
                    className="flex-1 min-w-0 rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm focus:border-[#0B1F3A] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draftText.trim()}
                    className="shrink-0 flex h-10 items-center gap-1.5 rounded-xl bg-[#0B1F3A] px-3.5 sm:px-4 text-xs font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{sending ? 'Sending' : 'Send'}</span>
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
        )}

        {/* Image Zoom & Save to Gallery Lightbox */}
        {lightboxImg && (
          <div
            className="fixed inset-0 z-[70] flex flex-col bg-slate-950/95 p-4 backdrop-blur-sm"
            onClick={() => setLightboxImg(null)}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-2 pb-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="truncate text-xs font-bold text-white max-w-[45%]">
                {lightboxImg.fileName}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLightboxZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                  className="rounded-lg bg-white/15 p-2 text-white hover:bg-white/25"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="min-w-[44px] text-center text-xs font-bold text-white tabular-nums">
                  {Math.round(lightboxZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
                  className="rounded-lg bg-white/15 p-2 text-white hover:bg-white/25"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void downloadMediaFile(lightboxImg.url, lightboxImg.fileName)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A017] px-3 py-2 text-xs font-extrabold text-[#0B1F3A] hover:bg-[#FDE047]"
                >
                  <Download className="h-3.5 w-3.5" /> Save to Gallery
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxImg(null)}
                  className="rounded-lg bg-white/15 p-2 text-white hover:bg-white/25"
                  aria-label="Close viewer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div
              className="flex-1 overflow-auto flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={lightboxImg.url}
                alt={lightboxImg.fileName}
                decoding="async"
                style={{ transform: `scale(${lightboxZoom})`, transformOrigin: 'center center' }}
                className="max-h-[82vh] max-w-full rounded-lg object-contain transition-transform duration-150"
                onClick={() => setLightboxZoom((z) => (z >= 2.5 ? 1 : Number((z + 0.75).toFixed(2))))}
              />
            </div>
          </div>
        )}

        {/* Live Voice Lesson Stage Modal — Big Host Circle + Clean Joinable Space (up to 200 listeners) */}
        {voiceModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071529]/90 p-4 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-3xl border border-[#2C4E7C] bg-[#0B1F3A] p-6 text-white shadow-2xl space-y-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-red-600/20 border border-red-400/50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-red-300">
                    <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                    Live Voice Lesson · {formatDuration(liveElapsedSec)}
                  </div>
                  <h2 className="mt-1.5 font-display text-xl font-extrabold">
                    {activeGroup.liveTitle || activeGroup.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setVoiceModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
                  title="Minimize (keep listening)"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Big Central Host Circle */}
              <div className="flex flex-col items-center text-center py-4">
                <div
                  className={`rounded-full p-2 transition ${
                    (inVoiceRole === 'host' ? !hostMuted : wsHostOnline && !wsHostMuted)
                      ? 'bg-red-500/25 ring-4 ring-red-400/60 animate-pulse'
                      : 'bg-white/10 ring-2 ring-white/20'
                  }`}
                >
                  <Avatar
                    name={activeLiveHostDisplayName}
                    photoUrl={
                      activeGroup.liveHostPhotoUrl ||
                      hostParticipant?.photoUrl ||
                      activeGroup.creatorPhotoUrl
                    }
                    size="lg"
                  />
                </div>
                <div className="mt-4 font-display text-lg font-bold inline-flex items-center gap-1.5">
                  <span>{activeLiveHostDisplayName}</span>
                  {activeStarTier.stars > 0 && (
                    <span className="inline-flex items-center text-[#FDE047]">
                      <StarIcons count={activeStarTier.stars} className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-xs font-semibold text-[#FDE047]">
                  {isOfficialGroup ? 'Official Host' : 'Verified Host'} ·{' '}
                  {inVoiceRole === 'host'
                    ? hostMuted
                      ? 'Mic Muted'
                      : 'Speaking Live'
                    : wsHostMuted
                    ? 'Host Muted'
                    : wsHostOnline
                    ? 'Speaking Live'
                    : 'Waiting for host audio'}
                </div>
                {audioStatusMsg && (
                  <p className="mt-2 text-[11px] text-slate-300">{audioStatusMsg}</p>
                )}
              </div>

              {/* Hidden/Compact audio element for live listener playback */}
              {inVoiceRole === 'listener' && (
                <audio ref={listenerAudioRef} autoPlay controls className="w-full h-9 opacity-90" />
              )}

              {/* Compact Listener Count Bar — up to 200 capacity without cluttering screen */}
              <div className="rounded-2xl border border-white/15 bg-white/5 px-4 py-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white inline-flex items-center gap-1.5">
                    <Headphones className="h-4 w-4 text-[#FDE047]" />
                    Students Listening
                  </span>
                  <span className="font-mono font-bold text-[#FDE047]">
                    {liveCountShown} / {MAX_LISTENERS} joined
                  </span>
                </div>
                {liveListenersList.length === 0 ? (
                  <p className="text-[11px] text-slate-300">
                    Space for up to {MAX_LISTENERS} students. As members join, they appear right here.
                  </p>
                ) : (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {liveListenersList.slice(0, 10).map((p) => (
                      <div key={p.uid} title={p.name}>
                        <Avatar name={p.name} photoUrl={p.photoUrl} size="xs" />
                      </div>
                    ))}
                    {liveListenersList.length > 10 && (
                      <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold text-[#FDE047]">
                        +{liveListenersList.length - 10} more
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Controls */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                {inVoiceRole === 'host' ? (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleHostMute}
                      className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition ${
                        hostMuted
                          ? 'bg-amber-500 text-[#0B1F3A]'
                          : 'bg-white/15 text-white hover:bg-white/25'
                      }`}
                    >
                      {hostMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      {hostMuted ? 'Unmute Mic' : 'Mute Mic'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceModalOpen(false);
                        void stopVoiceSession(activeGroup.id, true);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white hover:bg-red-700"
                    >
                      <PhoneOff className="h-4 w-4" /> End Live Lesson
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setVoiceModalOpen(false);
                      void stopVoiceSession(activeGroup.id, false);
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-6 py-3 text-sm font-bold text-white hover:bg-red-700"
                  >
                    <PhoneOff className="h-4 w-4" /> Leave Voice Live
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Viewed By Modal — Opened by clicking the round count circle on any message */}
        {viewersModalMsg && (() => {
          const msgViewers = readStates.filter(
            (r) => r.uid !== viewersModalMsg.senderUid && r.lastSeenAt >= viewersModalMsg.createdAt
          );
          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
              onClick={() => setViewersModalMsg(null)}
            >
              <div
                className="w-full max-w-sm rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-2xl space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-extrabold text-[#0B1F3A] inline-flex items-center gap-1.5">
                      <Eye className="h-4 w-4 text-[#D4A017]" />
                      Viewed By ({msgViewers.length})
                    </h2>
                    <p className="text-[11px] text-[#64748B] truncate max-w-[260px]">
                      {viewersModalMsg.type === 'voice'
                        ? `Voice note (${viewersModalMsg.audioDurationSec || 0}s)`
                        : viewersModalMsg.text}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewersModalMsg(null)}
                    className="p-1 text-[#64748B] hover:text-[#0B1F3A]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {msgViewers.length === 0 ? (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B] space-y-1">
                    <Check className="h-5 w-5 mx-auto text-[#94A3B8]" />
                    <div className="font-bold text-[#0B1F3A]">1 Tick — Sent</div>
                    <p>No other group member has opened this message yet.</p>
                  </div>
                ) : (
                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                    {msgViewers.map((v) => {
                      const vIsOfficial = Boolean(
                        isOfficialGroup && ownerAdminUids.has(v.uid)
                      );
                      const vName = resolveParticipantName(v.uid, v.name, vIsOfficial);
                      return (
                        <div
                          key={v.uid}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={vName} photoUrl={v.photoUrl} size="xs" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#0B1F3A] truncate inline-flex items-center gap-1">
                                <span>{vName}</span>
                                {vIsOfficial && (
                                  <span className="inline-flex items-center text-[#D4A017]">
                                    <StarIcons count={3} />
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#64748B]">
                                Seen at {formatTime(v.lastSeenAt)}
                              </div>
                            </div>
                          </div>
                          <CheckCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Who Reacted Modal — Shows names, avatars, and emojis saved in Supabase Cloud */}
        {reactionsModalMsgId && (() => {
          const targetMsg = messages.find((x) => x.id === reactionsModalMsgId) || null;
          if (!targetMsg) return null;
          const entries = Object.entries(targetMsg.reactions || {}).filter(
            ([, list]) => Array.isArray(list) && list.length > 0
          );
          const flattened = entries.flatMap(([emoji, list]) =>
            list.map((entry) => ({
              key: `${emoji}-${entry.uid}`,
              emoji,
              uid: entry.uid,
              rawName: entry.name,
              photoUrl:
                entry.photoUrl ||
                members.find((mem) => mem.uid === entry.uid)?.photoUrl,
              reactedAt: entry.reactedAt,
            }))
          );
          const visibleRows =
            reactionsModalTab === 'all'
              ? flattened
              : flattened.filter((row) => row.emoji === reactionsModalTab);
          const sortedRows = [...visibleRows].sort(
            (a, b) => (b.reactedAt || 0) - (a.reactedAt || 0)
          );
          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
              onClick={() => setReactionsModalMsgId(null)}
            >
              <div
                className="w-full max-w-sm rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-2xl space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-extrabold text-[#0B1F3A] inline-flex items-center gap-1.5">
                      <SmilePlus className="h-4 w-4 text-[#D4A017]" />
                      Who Reacted ({flattened.length})
                    </h2>
                    <p className="text-[11px] text-[#64748B] truncate max-w-[260px]">
                      {targetMsg.type === 'voice'
                        ? `Voice note (${formatDuration(targetMsg.audioDurationSec || 0)})`
                        : targetMsg.text || 'Message'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReactionsModalMsgId(null)}
                    className="p-1 text-[#64748B] hover:text-[#0B1F3A]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {entries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E2E8F0] pb-2.5">
                    <button
                      type="button"
                      onClick={() => setReactionsModalTab('all')}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                        reactionsModalTab === 'all'
                          ? 'bg-[#0B1F3A] text-[#FDE047]'
                          : 'bg-[#F8FAFC] text-[#475569] hover:bg-slate-100'
                      }`}
                    >
                      All ({flattened.length})
                    </button>
                    {entries.map(([emoji, list]) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setReactionsModalTab(emoji)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                          reactionsModalTab === emoji
                            ? 'bg-[#0B1F3A] text-[#FDE047]'
                            : 'bg-[#F8FAFC] text-[#475569] hover:bg-slate-100'
                        }`}
                      >
                        <span className="text-xs leading-none">{emoji}</span>
                        <span className="tabular-nums">{list.length}</span>
                      </button>
                    ))}
                  </div>
                )}

                {sortedRows.length === 0 ? (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                    No reactions yet.
                  </div>
                ) : (
                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                    {sortedRows.map((r) => {
                      const isMe = Boolean(user?.uid && r.uid === user.uid);
                      const rIsOfficial = Boolean(
                        isOfficialGroup && ownerAdminUids.has(r.uid)
                      );
                      const rName = isMe
                        ? user?.fullName?.trim() || r.rawName || 'You'
                        : resolveParticipantName(r.uid, r.rawName, rIsOfficial);
                      const rLabel = REACTION_LABEL_BY_EMOJI[r.emoji] || 'Reaction';
                      return (
                        <div
                          key={r.key}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={rName} photoUrl={r.photoUrl} size="xs" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#0B1F3A] truncate inline-flex items-center gap-1">
                                <span>{rName}</span>
                                {isMe && (
                                  <span className="rounded bg-amber-100 px-1 py-0.2 text-[9px] font-bold text-amber-900">
                                    You
                                  </span>
                                )}
                                {rIsOfficial && (
                                  <span className="inline-flex items-center text-[#D4A017]">
                                    <StarIcons count={3} />
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#64748B]">
                                {rLabel}
                                {r.reactedAt ? ` · ${formatTime(r.reactedAt)}` : ''}
                              </div>
                            </div>
                          </div>
                          <span className="text-xl leading-none shrink-0" title={rLabel}>
                            {r.emoji}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Group Members & WhatsApp-Style Host Moderation Modal */}
        {showMembersModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm"
            onClick={() => setShowMembersModal(false)}
          >
            <div
              className="my-auto w-full max-w-lg rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-[#0B1F3A] inline-flex items-center gap-2">
                    <Users className="h-5 w-5 text-[#D4A017]" />
                    Group Members
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    {isOfficialGroup
                      ? `Official Verified ${OFFICIAL_BRAND_NAME} group (3 Stars).`
                      : activeStarTier.nextTarget
                      ? `${activeApprovedCount} / ${activeStarTier.nextTarget.toLocaleString()} approved members toward ${activeStarTier.stars + 1}★ (${activeStarTier.stars === 0 ? '1★ at 200 · 2★ at 500 · 3★ at 2,000' : 'automatic upgrade'}).`
                      : `${activeStarTier.label} — maximum 3 stars achieved automatically!`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMembersModal(false)}
                  className="p-1 text-[#64748B] hover:text-[#0B1F3A]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Admin-only Add Member Directly */}
              {isHostOfActive && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2.5">
                  <div className="text-[11px] font-extrabold text-emerald-950 inline-flex items-center gap-1.5">
                    <UserPlus className="h-3.5 w-3.5 text-emerald-700" />
                    Add Member Directly (Admin / Host)
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={addMemberName}
                      onChange={(e) => setAddMemberName(e.target.value)}
                      placeholder="Student full name *"
                      maxLength={80}
                      className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
                    />
                    <input
                      type="email"
                      value={addMemberEmail}
                      onChange={(e) => setAddMemberEmail(e.target.value)}
                      placeholder="Email (optional)"
                      maxLength={120}
                      className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={addMemberBusy || !addMemberName.trim()}
                    onClick={() =>
                      void handleAdminAddMember({
                        name: addMemberName,
                        email: addMemberEmail,
                      })
                    }
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {addMemberBusy ? 'Adding…' : `Add to ${activeGroup.name}`}
                  </button>
                  {directoryUsers.length > 0 && (
                    <div className="pt-1 border-t border-emerald-200/80">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 mb-1">
                        Quick-add registered student
                      </div>
                      <div className="max-h-24 overflow-y-auto space-y-1 pr-1">
                        {directoryUsers
                          .filter(
                            (u) => !approvedMembers.some((m) => m.uid === u.id)
                          )
                          .slice(0, 20)
                          .map((u) => (
                            <div
                              key={u.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white border border-emerald-200 px-2 py-1"
                            >
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-[#0B1F3A] truncate">
                                  {u.fullName}
                                </div>
                                <div className="text-[10px] text-[#64748B] truncate">
                                  {u.email}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={addMemberBusy}
                                onClick={() =>
                                  void handleAdminAddMember({
                                    uid: u.id,
                                    name: u.fullName,
                                    email: u.email,
                                    photoUrl: u.photoUrl,
                                  })
                                }
                                className="shrink-0 rounded-md bg-[#0B1F3A] px-2 py-1 text-[10px] font-bold text-[#FDE047] hover:bg-[#132E54]"
                              >
                                + Add
                              </button>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Invite Link Bar (Host must still accept new people) */}
              {isApprovedMemberOfActive && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-[#334155]">
                    <div className="font-bold text-[#0B1F3A] inline-flex items-center gap-1">
                      <UserPlus className="h-3.5 w-3.5 text-[#D4A017]" /> Invite a Classmate
                    </div>
                    <div>Invited students still need the group host&rsquo;s approval before joining.</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteLink()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-[11px] font-bold text-[#FDE047]"
                  >
                    <Copy className="h-3 w-3" />
                    {inviteCopied ? 'Copied!' : 'Copy Invite Link'}
                  </button>
                </div>
              )}

              {/* Tabs */}
              <div className="flex gap-1.5 border-b border-[#E2E8F0] pb-2">
                <button
                  type="button"
                  onClick={() => setMembersTab('approved')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    membersTab === 'approved'
                      ? 'bg-[#0B1F3A] text-[#FDE047]'
                      : 'bg-[#F8FAFC] text-[#475569] hover:bg-[#EEF2F7]'
                  }`}
                >
                  Approved ({approvedMembers.length})
                </button>
                {isHostOfActive && (
                  <>
                    <button
                      type="button"
                      onClick={() => setMembersTab('pending')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                        membersTab === 'pending'
                          ? 'bg-amber-500 text-white'
                          : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      Pending ({pendingMembers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMembersTab('removed')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                        membersTab === 'removed'
                          ? 'bg-red-600 text-white'
                          : 'bg-red-50 text-red-900 hover:bg-red-100'
                      }`}
                    >
                      Removed ({removedMembers.length})
                    </button>
                  </>
                )}
              </div>

              {/* Member Lists */}
              <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {membersTab === 'approved' && (
                  <>
                    {approvedMembers.length === 0 ? (
                      <p className="text-xs text-[#64748B] text-center py-6">
                        No approved members yet.
                      </p>
                    ) : (
                      approvedMembers.map((m) => {
                        const isTrueOwnerMember = ownerAdminUids.has(m.uid);
                        const isOfficialMember = isOfficialGroup && isTrueOwnerMember;
                        const isHostMember = isOfficialGroup
                          ? isTrueOwnerMember
                          : activeGroup.creatorUid !== 'owner' && m.uid === activeGroup.creatorUid;
                        const memDisplayName = resolveParticipantName(
                          m.uid,
                          m.name,
                          isOfficialMember
                        );
                        const memberStars = isOfficialMember
                          ? 3
                          : isHostMember
                          ? activeStarTier.stars
                          : 0;
                        return (
                        <div
                          key={m.uid}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={memDisplayName} photoUrl={m.photoUrl} size="xs" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#0B1F3A] truncate inline-flex items-center gap-1">
                                <span>{memDisplayName}</span>
                                {memberStars > 0 && (
                                  <span className="inline-flex items-center text-[#D4A017]">
                                    <StarIcons count={memberStars} />
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#64748B] uppercase font-bold">
                                {isOfficialMember
                                  ? 'Official Owner'
                                  : isHostMember
                                  ? 'Group Host'
                                  : 'Member'}
                              </div>
                            </div>
                          </div>
                          {isHostOfActive && m.uid !== activeGroup.creatorUid && m.uid !== user?.uid && (
                            <button
                              type="button"
                              disabled={memberActionBusy === m.uid}
                              onClick={() => void handleModerateMember(m, 'removed')}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              <UserMinus className="h-3 w-3" /> Remove
                            </button>
                          )}
                        </div>
                        );
                      })
                    )}
                  </>
                )}

                {isHostOfActive && membersTab === 'pending' && (
                  <>
                    {pendingMembers.length === 0 ? (
                      <p className="text-xs text-[#64748B] text-center py-6">
                        No pending join requests right now.
                      </p>
                    ) : (
                      pendingMembers.map((m) => (
                        <div
                          key={m.uid}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={m.name} photoUrl={m.photoUrl} size="xs" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#0B1F3A] truncate">
                                {m.name}
                              </div>
                              <div className="text-[10px] text-amber-900">
                                {m.addedByName
                                  ? `Invited by ${m.addedByName}`
                                  : 'Requested to join'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={memberActionBusy === m.uid}
                              onClick={() => void handleModerateMember(m, 'approved')}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <UserCheck className="h-3 w-3" /> Accept
                            </button>
                            <button
                              type="button"
                              disabled={memberActionBusy === m.uid}
                              onClick={() => void handleModerateMember(m, 'decline')}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#475569] hover:bg-slate-50 disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </>
                )}

                {isHostOfActive && membersTab === 'removed' && (
                  <>
                    {removedMembers.length === 0 ? (
                      <p className="text-xs text-[#64748B] text-center py-6">
                        No removed members.
                      </p>
                    ) : (
                      removedMembers.map((m) => (
                        <div
                          key={m.uid}
                          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/60 px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={m.name} photoUrl={m.photoUrl} size="xs" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#0B1F3A] truncate">
                                {m.name}
                              </div>
                              <div className="text-[10px] font-bold text-red-800 uppercase">
                                Removed (Blocked)
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={memberActionBusy === m.uid}
                            onClick={() => void handleModerateMember(m, 'approved')}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3" /> Restore
                          </button>
                        </div>
                      ))
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // GROUPS DIRECTORY VIEW
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Online Community · Text and Chat
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-[#0B1F3A]">
            Verified Study Groups &amp; Channels
          </h1>
          <p className="mt-1 text-sm text-[#475569] max-w-2xl">
            Join official TopicEdge channels and verified study groups to talk with fellow students,
            share text messages, up to 20-minute voice notes, photos, and PDF books.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && onGoAdmin && (
            <button
              type="button"
              onClick={onGoAdmin}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-4 py-3 text-xs font-bold text-[#0B1F3A] hover:bg-[#F1F5F9]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Admin
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!user) {
                onRequireLogin();
                return;
              }
              setShowCreateModal(true);
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0B1F3A] px-4 py-3 text-xs font-bold text-[#FDE047] hover:bg-[#132E54]"
          >
            <Plus className="h-4 w-4" />
            Request New Group
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            notice.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {notice.msg}
        </div>
      )}

      {/* Owner 1-click Official TopicEdge UTME Group Setup */}
      {isAdmin && user && isCloudSignedIn && !groups.some((g) => g.id === OFFICIAL_GROUP_ID) && (
        <div className="rounded-2xl border-2 border-[#D4A017] bg-[#0B1F3A] p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FDE047]">
              <ShieldCheck className="h-4 w-4" /> Owner Action
            </div>
            <h2 className="font-display text-lg font-extrabold">
              Launch Your Official &ldquo;TopicEdge UTME&rdquo; Group
            </h2>
            <p className="text-xs text-slate-200 max-w-xl">
              Creates your permanently verified owner hub in <strong>Announcements Only</strong> mode (you post updates, mock schedules, and referral notices — no daily lesson classes required). You can toggle Open Q&amp;A on anytime.
            </p>
          </div>
          <button
            type="button"
            disabled={officialBusy}
            onClick={async () => {
              setOfficialBusy(true);
              const res = await createOfficialStudyGroup({ owner: user, postMode: 'announcements' });
              setOfficialBusy(false);
              if (res.ok && res.id) {
                showNotice('ok', 'Your Official Verified "TopicEdge UTME" group is now live!');
                setActiveGroupId(res.id);
              } else {
                showNotice('err', res.error || 'Could not create official group.');
              }
            }}
            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4A017] px-5 py-3 text-xs font-extrabold text-[#0B1F3A] hover:bg-[#FDE047] disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {officialBusy ? 'Creating…' : 'Create TopicEdge UTME Group'}
          </button>
        </div>
      )}

      {/* Owner 1-click Official TopicEdge Competition Group Setup */}
      {isAdmin && user && isCloudSignedIn && !groups.some((g) => g.id === OFFICIAL_COMPETITION_GROUP_ID) && (
        <div className="rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-[#0B1F3A] via-[#132E54] to-[#0B1F3A] p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Trophy className="h-4 w-4" /> Official Weekly Competition Hub
            </div>
            <h2 className="font-display text-lg font-extrabold">
              Launch &ldquo;{OFFICIAL_COMPETITION_GROUP_NAME}&rdquo; (3★ Verified)
            </h2>
            <p className="text-xs text-slate-200 max-w-xl">
              Creates your second official 3-star group for weekly Saturday competitions (4 subjects · 100 questions: English 40 + 3 other subjects × 20, 66m 40s total, 40s per question, scored over 400, live leaderboard, ₦200 airtime winner card &amp; AI congratulatory voice note). Your existing TopicEdge UTME members remain untouched!
            </p>
          </div>
          <button
            type="button"
            disabled={competitionBusy}
            onClick={async () => {
              setCompetitionBusy(true);
              const res = await createOfficialCompetitionGroup({ owner: user, postMode: 'open' });
              setCompetitionBusy(false);
              if (res.ok && res.id) {
                showNotice('ok', 'Your Official Verified "TopicEdge Competition" group is now live!');
                setActiveGroupId(res.id);
              } else {
                showNotice('err', res.error || 'Could not create TopicEdge Competition group.');
              }
            }}
            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-xs font-extrabold text-[#0B1F3A] hover:bg-amber-300 disabled:opacity-50"
          >
            <Trophy className="h-4 w-4" />
            {competitionBusy ? 'Creating…' : 'Create Competition Group'}
          </button>
        </div>
      )}

      {/* Owner 1-click Official TopicEdge Interaction Group Setup */}
      {isAdmin && user && isCloudSignedIn && !groups.some((g) => g.id === OFFICIAL_INTERACTION_GROUP_ID) && (
        <div className="rounded-2xl border-2 border-emerald-500 bg-gradient-to-r from-[#064E3B] via-[#065F46] to-[#0B1F3A] p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
              <MessageCircle className="h-4 w-4" /> Open Community Interaction Lounge
            </div>
            <h2 className="font-display text-lg font-extrabold">
              Launch &ldquo;{OFFICIAL_INTERACTION_GROUP_NAME}&rdquo; (3★ Verified)
            </h2>
            <p className="text-xs text-emerald-50 max-w-xl">
              Creates your third official 3-star channel where <strong>every registered student from different schools</strong> joins automatically to meet each other, talk freely, ask questions, and share voice notes, photos, and PDF books!
            </p>
          </div>
          <button
            type="button"
            disabled={interactionBusy}
            onClick={async () => {
              setInteractionBusy(true);
              const res = await createOfficialInteractionGroup({ owner: user, postMode: 'open' });
              setInteractionBusy(false);
              if (res.ok && res.id) {
                showNotice('ok', 'Your Official Verified "TopicEdge Interaction" lounge is now live!');
                setActiveGroupId(res.id);
              } else {
                showNotice('err', res.error || 'Could not create TopicEdge Interaction group.');
              }
            }}
            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-400 px-5 py-3 text-xs font-extrabold text-[#0B1F3A] hover:bg-emerald-300 disabled:opacity-50"
          >
            <MessageCircle className="h-4 w-4" />
            {interactionBusy ? 'Creating…' : 'Create Interaction Lounge'}
          </button>
        </div>
      )}

      {/* Channel Search Bar + Subject Filter Chips */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="search"
            value={channelSearch}
            onChange={(e) => setChannelSearch(e.target.value)}
            placeholder="Search channels by name..."
            className="w-full rounded-xl border border-[#CBD5E1] bg-white py-2.5 pl-10 pr-9 text-sm text-[#0B1F3A] placeholder:text-[#94A3B8] focus:border-[#0B1F3A] focus:outline-none"
          />
          {channelSearch && (
            <button
              type="button"
              onClick={() => setChannelSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#64748B] hover:bg-slate-100 hover:text-[#0B1F3A]"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(SUBJECT_LABELS) as StudyGroupSubject[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubjectFilter(key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                subjectFilter === key
                  ? 'border-[#0B1F3A] bg-[#0B1F3A] text-[#FDE047]'
                  : 'border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              {SUBJECT_LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      {/* User's own pending / rejected group requests */}
      {myPendingOrRejected.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
            Your Group Requests
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {myPendingOrRejected.map((g) => (
              <div
                key={g.id}
                className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-[#0B1F3A]">{g.name}</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      g.status === 'pending'
                        ? 'bg-amber-200 text-amber-950'
                        : 'bg-red-200 text-red-900'
                    }`}
                  >
                    <Clock className="h-3 w-3" /> {g.status}
                  </span>
                </div>
                <p className="text-xs text-amber-950">
                  Target: <strong>{g.plannedMembers} members</strong> · {SUBJECT_LABELS[g.subject]}
                </p>
                {g.status === 'pending' ? (
                  <p className="text-[11px] text-amber-900">
                    Waiting for Admin verification before this group opens publicly.
                  </p>
                ) : (
                  g.rejectionReason && (
                    <p className="text-[11px] text-red-800">Reason: {g.rejectionReason}</p>
                  )
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Approved Groups Grid */}
      {approvedGroups.length === 0 ? (
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-10 text-center space-y-3">
          <Users className="mx-auto h-10 w-10 text-[#94A3B8]" />
          <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
            No Verified Study Groups Yet
          </h2>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            {channelSearch.trim()
              ? `No channels match "${channelSearch.trim()}". Try a different name.`
              : 'Apply to start the first verified study group (50+ planned members required). Once the Admin verifies your request, students can chat, share photos, books, and voice notes!'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {approvedGroups.map((g) => {
            const official = isOfficialStudyGroup(g);
            const isCompCard = g.id === OFFICIAL_COMPETITION_GROUP_ID;
            const isInteractCard = g.id === OFFICIAL_INTERACTION_GROUP_ID;
            const announceOnly = g.postMode === 'announcements';
            const count = groupCounts[g.id] || 0;
            const tier = getGroupStarTier(count, official);
            const hostName = resolveParticipantName(g.creatorUid, g.creatorName, official);
            return (
            <div
              key={g.id}
              className={`flex flex-col rounded-2xl border p-5 transition shadow-sm ${
                isInteractCard
                  ? 'border-2 border-emerald-500 bg-gradient-to-b from-emerald-50/70 to-white hover:border-[#0B1F3A]'
                  : official
                  ? 'border-2 border-[#D4A017] bg-gradient-to-b from-[#FFFDF5] to-white hover:border-[#0B1F3A]'
                  : 'border-[#CBD5E1] bg-white hover:border-[#0B1F3A]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={hostName} photoUrl={g.creatorPhotoUrl} size="sm" />
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-extrabold text-[#0B1F3A] truncate">
                      {g.name}
                    </h3>
                    <div className="text-[11px] text-[#64748B] truncate">
                      {isInteractCard
                        ? 'Open Talk · All Schools'
                        : isCompCard
                        ? 'Official Weekly Contest'
                        : official
                        ? 'Official Announcements'
                        : `Host: ${hostName}`}
                    </div>
                  </div>
                </div>
                <StarBadge tier={tier} />
              </div>

              <p className="mt-3 text-xs text-[#475569] line-clamp-2 flex-1">
                {g.description || g.reason}
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#64748B]">
                <span className="font-semibold text-[#0B1F3A]">
                  {isCompCard
                    ? '₦200 Weekly · Saturday'
                    : isInteractCard
                    ? 'Everyone · Auto-Joined'
                    : official
                    ? OFFICIAL_BRAND_NAME
                    : SUBJECT_LABELS[g.subject]}
                </span>
                {announceOnly ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                    <Megaphone className="h-3 w-3" /> Announcements Only
                  </span>
                ) : (
                  <span>{count > 0 ? `${count} members` : `Goal: ${g.plannedMembers}+`}</span>
                )}
              </div>

              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setActiveGroupId(g.id)}
                  className={`w-full rounded-xl py-2.5 text-xs font-bold transition ${
                    isCompCard
                      ? 'bg-amber-400 text-[#0B1F3A] hover:bg-amber-300'
                      : isInteractCard
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-[#0B1F3A] text-[#FDE047] hover:bg-[#132E54]'
                  }`}
                >
                  {isCompCard
                    ? 'Enter Weekly Competition'
                    : isInteractCard
                    ? 'Open Interaction Lounge'
                    : announceOnly
                    ? 'Open Announcements'
                    : 'Open Group Chat'}
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Request New Group Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSubmitGroupRequest}
            className="my-auto w-full max-w-lg rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-extrabold text-[#0B1F3A]">
                  {isAdmin ? 'Create Verified Study Group' : 'Apply for a Verified Study Group'}
                </h2>
                <p className="text-xs text-[#64748B]">
                  Groups require Admin verification before opening. Minimum target:{' '}
                  <strong>50 members</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-[#64748B] hover:text-[#0B1F3A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#475569] mb-1">Group Name *</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={80}
                value={createForm.name}
                onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Medicine Aspirants 2026"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[#475569] mb-1">Subject Focus</label>
                <select
                  value={createForm.subject}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, subject: e.target.value as StudyGroupSubject }))
                  }
                  className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2.5 text-sm"
                >
                  {(Object.keys(SUBJECT_LABELS) as StudyGroupSubject[]).map((key) => (
                    <option key={key} value={key}>
                      {SUBJECT_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#475569] mb-1">
                  Planned Members (Min 50) *
                </label>
                <input
                  type="number"
                  required
                  min={50}
                  max={5000}
                  value={createForm.plannedMembers}
                  onChange={(e) => setCreateForm((f) => ({ ...f, plannedMembers: e.target.value }))}
                  className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#475569] mb-1">
                Reason for Creating This Group *
              </label>
              <textarea
                required
                minLength={10}
                maxLength={500}
                rows={3}
                value={createForm.reason}
                onChange={(e) => setCreateForm((f) => ({ ...f, reason: e.target.value }))}
                placeholder="Tell the Admin how you will teach, organize revision, and grow to 50+ students..."
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#475569] mb-1">
                Short Description (Optional)
              </label>
              <input
                type="text"
                maxLength={300}
                value={createForm.description}
                onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="e.g. Daily 8pm voice revision for Biology & Chemistry"
                className="w-full rounded-xl border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={createBusy}
              className="w-full rounded-xl bg-[#0B1F3A] py-3 text-sm font-bold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-50"
            >
              {createBusy
                ? 'Submitting...'
                : isAdmin
                ? 'Create & Verify Group Now'
                : 'Submit for Admin Verification'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
