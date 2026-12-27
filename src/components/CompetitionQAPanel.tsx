import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import type { GroupMessage, UserProfile } from '../types';
import { getInitials } from '../utils/profileImage';
import {
  isSupabaseConfigured,
  supabaseDeleteGroupMessage,
  supabaseSendGroupMessage,
  supabaseUploadGroupMedia,
} from '../lib/supabase';
import { deleteGroupMessage, sendGroupMessage } from '../lib/firebase';
import { OFFICIAL_BRAND_NAME } from '../utils/groupBadges';

interface CompetitionQAPanelProps {
  groupId: string;
  user: UserProfile | null;
  isAdmin: boolean;
  isCloudSignedIn: boolean;
  messages: GroupMessage[];
  onRequireLogin: () => void;
  onOpenImage: (url: string, name: string) => void;
}

const QA_Q_PREFIX = '[QA_Q|';
const QA_A_PREFIX = '[QA_A|';

interface ParsedQuestionItem {
  msg: GroupMessage;
  subject: string;
  body: string;
  answers: Array<{ msg: GroupMessage; body: string }>;
}

function parseTag(raw: string, prefix: string): { tag: string; body: string } | null {
  if (!raw.startsWith(prefix)) return null;
  const end = raw.indexOf(']');
  if (end === -1) return null;
  const tag = raw.slice(prefix.length, end).trim();
  const body = raw.slice(end + 1).trim();
  return { tag, body };
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.readAsDataURL(file);
  });
}

async function compressImageForAi(file: File): Promise<{ dataUrl: string; blob: Blob }> {
  const rawUrl = await readImageAsDataUrl(file);
  try {
    const img = new Image();
    img.src = rawUrl;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Image decode failed'));
    });
    const maxDim = 1280;
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl: rawUrl, blob: file };
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b || file), 'image/jpeg', 0.82)
    );
    return { dataUrl, blob };
  } catch {
    return { dataUrl: rawUrl, blob: file };
  }
}

export function CompetitionQAPanel({
  groupId,
  user,
  isAdmin,
  isCloudSignedIn,
  messages,
  onRequireLogin,
  onOpenImage,
}: CompetitionQAPanelProps) {
  const [questionText, setQuestionText] = useState('');
  const [imageFile, setImageFile] = useState<{
    dataUrl: string;
    blob: Blob;
    name: string;
  } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<{
    verified: boolean;
    subject?: string;
    reason: string;
  } | null>(null);
  const [postingQ, setPostingQ] = useState(false);
  const [postError, setPostError] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  const resetVerification = () => {
    setVerification(null);
    setPostError('');
  };

  const handleImagePick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPostError('Please select a JPG, PNG, or WEBP photo.');
      return;
    }
    try {
      const { dataUrl, blob } = await compressImageForAi(file);
      setImageFile({
        dataUrl,
        blob,
        name: file.name || `question-${Date.now()}.jpg`,
      });
      resetVerification();
    } catch {
      setPostError('Could not load that image. Please try another photo.');
    }
  };

  const handleAiVerify = async () => {
    const clean = questionText.trim();
    if (!clean && !imageFile) {
      setPostError('Type a question or attach a question photo before clicking AI Verify.');
      return;
    }
    setVerifying(true);
    setPostError('');
    setVerification(null);
    try {
      const resp = await fetch('/api/chat/verify-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: clean,
          imageDataUrl: imageFile?.dataUrl || undefined,
        }),
      });
      const data = (await resp.json()) as {
        verified?: boolean;
        subject?: string;
        reason?: string;
      };
      setVerification({
        verified: Boolean(data.verified),
        subject: data.subject || 'UTME Question',
        reason:
          data.reason ||
          (data.verified
            ? 'Verified academic question!'
            : 'This is not a valid academic question and cannot be posted here.'),
      });
    } catch {
      setPostError('Could not reach the AI verifier right now. Please check your connection and try again.');
    } finally {
      setVerifying(false);
    }
  };

  const handlePostVerifiedQuestion = async () => {
    if (!user) {
      onRequireLogin();
      return;
    }
    if (!verification?.verified) {
      setPostError('Click "AI Verify Question" first — only verified questions can be posted here.');
      return;
    }
    setPostingQ(true);
    setPostError('');
    try {
      const subjectLabel = (verification.subject || 'UTME Question').replace(/\|/g, '/').slice(0, 36);
      const taggedText = `${QA_Q_PREFIX}${subjectLabel}] ${questionText.trim() || 'Solve this question from the image.'}`.slice(
        0,
        1200
      );

      let uploadedUrl: string | undefined;
      if (imageFile) {
        if (isSupabaseConfigured) {
          const up = await supabaseUploadGroupMedia({
            groupId,
            blob: imageFile.blob,
            fileName: imageFile.name,
            contentType: 'image/jpeg',
          });
          if (up.ok && up.url) {
            uploadedUrl = up.url;
          } else if (imageFile.dataUrl.length <= 320_000) {
            uploadedUrl = imageFile.dataUrl;
          } else {
            throw new Error(up.error || 'Could not upload question image. Please run the latest Supabase SQL.');
          }
        } else if (imageFile.dataUrl.length <= 320_000) {
          uploadedUrl = imageFile.dataUrl;
        }
      }

      if (isSupabaseConfigured) {
        const res = await supabaseSendGroupMessage({
          groupId,
          sender: user,
          senderIsHost: isAdmin,
          senderIsOfficial: isAdmin,
          type: uploadedUrl ? 'image' : 'text',
          text: taggedText,
          mediaUrl: uploadedUrl,
          fileName: imageFile?.name,
          fileMime: imageFile ? 'image/jpeg' : undefined,
        });
        if (!res.ok) throw new Error(res.error || 'Could not post question.');
      } else if (isCloudSignedIn) {
        const fbRes = await sendGroupMessage({
          groupId,
          sender: user,
          senderIsHost: isAdmin,
          senderIsOfficial: isAdmin,
          type: 'text',
          text: taggedText,
        });
        if (!fbRes.ok) throw new Error(fbRes.error || 'Could not post question.');
      }

      setQuestionText('');
      setImageFile(null);
      setVerification(null);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Could not post verified question.');
    } finally {
      setPostingQ(false);
    }
  };

  const handlePostAnswer = async (questionMsgId: string) => {
    if (!user) {
      onRequireLogin();
      return;
    }
    const clean = (replyDrafts[questionMsgId] || '').trim();
    if (!clean) return;
    setReplyBusyId(questionMsgId);
    try {
      const tagged = `${QA_A_PREFIX}${questionMsgId}] ${clean}`.slice(0, 1200);
      if (isSupabaseConfigured) {
        const res = await supabaseSendGroupMessage({
          groupId,
          sender: user,
          senderIsHost: isAdmin,
          senderIsOfficial: isAdmin,
          type: 'text',
          text: tagged,
        });
        if (!res.ok) throw new Error(res.error || 'Could not send answer.');
      } else if (isCloudSignedIn) {
        await sendGroupMessage({
          groupId,
          sender: user,
          senderIsHost: isAdmin,
          senderIsOfficial: isAdmin,
          type: 'text',
          text: tagged,
        });
      }
      setReplyDrafts((prev) => ({ ...prev, [questionMsgId]: '' }));
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Could not send answer.');
    } finally {
      setReplyBusyId(null);
    }
  };

  const handleDelete = async (msgId: string) => {
    if (isSupabaseConfigured) await supabaseDeleteGroupMessage(msgId);
    if (isCloudSignedIn) await deleteGroupMessage(groupId, msgId).catch(() => {});
  };

  const questionThreads = useMemo<ParsedQuestionItem[]>(() => {
    const qMap = new Map<string, ParsedQuestionItem>();
    const answersList: Array<{ parentId: string; msg: GroupMessage; body: string }> = [];

    for (const m of messages) {
      const ans = parseTag(m.text || '', QA_A_PREFIX);
      if (ans) {
        answersList.push({ parentId: ans.tag, msg: m, body: ans.body });
        continue;
      }
      const q = parseTag(m.text || '', QA_Q_PREFIX);
      if (q) {
        qMap.set(m.id, {
          msg: m,
          subject: q.tag || 'UTME Question',
          body: q.body,
          answers: [],
        });
        continue;
      }
      // Also render any legacy question images or text cleanly inside Q&A if they predate tags
      if ((m.text || '').trim().length > 0 || m.mediaUrl) {
        qMap.set(m.id, {
          msg: m,
          subject: 'Competition Q&A',
          body: m.text || '',
          answers: [],
        });
      }
    }

    for (const a of answersList) {
      const parent = qMap.get(a.parentId);
      if (parent) {
        parent.answers.push({ msg: a.msg, body: a.body });
      }
    }

    // Show newest questions first
    return Array.from(qMap.values()).sort(
      (a, b) => (b.msg.createdAt || 0) - (a.msg.createdAt || 0)
    );
  }, [messages]);

  return (
    <div className="space-y-4">
      {/* AI-Verified Question Submission Box */}
      <div className="rounded-2xl border-2 border-[#0B1F3A] bg-white p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="inline-flex items-center gap-2 font-display text-base font-extrabold text-[#0B1F3A]">
              <Sparkles className="h-4 w-4 text-[#D4A017]" />
              AI-Verified Question &amp; Answer
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Type a question or snap/upload an image of a question. Click <strong>AI Verify Question</strong> first — casual chatting is blocked here (use <strong>TopicEdge Interaction</strong> to chat).
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[10px] font-bold text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" /> Questions Only
          </span>
        </div>

        {!user ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs text-[#334155]">
            <span>Log in to post AI-verified questions and submit answers.</span>
            <button
              type="button"
              onClick={onRequireLogin}
              className="rounded-lg bg-[#0B1F3A] px-3.5 py-2 font-bold text-[#FDE047]"
            >
              Log In
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <textarea
              rows={2}
              value={questionText}
              onChange={(e) => {
                setQuestionText(e.target.value);
                resetVerification();
              }}
              placeholder="Example: If 2x + 5 = 17, find the value of x. (or attach a photo of a question below)"
              className="w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 text-sm text-[#0B1F3A] placeholder:text-[#94A3B8] focus:border-[#0B1F3A] focus:bg-white focus:outline-none"
            />

            {imageFile && (
              <div className="relative inline-flex items-center gap-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-2">
                <img
                  src={imageFile.dataUrl}
                  alt="Attached question"
                  loading="lazy"
                  decoding="async"
                  className="h-16 w-16 rounded-lg object-cover border border-slate-200"
                />
                <div className="min-w-0 pr-6">
                  <div className="truncate text-xs font-bold text-[#0B1F3A] max-w-[180px]">
                    {imageFile.name}
                  </div>
                  <div className="text-[11px] text-[#64748B]">Ready for AI verification</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImageFile(null);
                    resetVerification();
                  }}
                  className="absolute right-1.5 top-1.5 rounded-full bg-slate-200 p-1 text-slate-700 hover:bg-red-100 hover:text-red-700"
                  aria-label="Remove image"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                void handleImagePick(e.target.files?.[0]);
                e.currentTarget.value = '';
              }}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void handleImagePick(e.target.files?.[0]);
                e.currentTarget.value = '';
              }}
            />

            {verification && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                  verification.verified
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : 'border-red-300 bg-red-50 text-red-900'
                }`}
              >
                {verification.verified ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                )}
                <div>
                  <div className="font-bold">
                    {verification.verified
                      ? `AI Verified Question · ${verification.subject || 'UTME'}`
                      : 'Blocked — Not Verified as a Question'}
                  </div>
                  <div className="mt-0.5">{verification.reason}</div>
                </div>
              </div>
            )}

            {postError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                {postError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#F8FAFC]"
                >
                  <Camera className="h-3.5 w-3.5 text-[#0B1F3A]" /> Camera
                </button>
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1F3A] hover:bg-[#F8FAFC]"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-[#0B1F3A]" /> Gallery
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={verifying || (!questionText.trim() && !imageFile)}
                  onClick={() => void handleAiVerify()}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#D4A017] bg-[#FEF9C3] px-3.5 py-2 text-xs font-extrabold text-[#0B1F3A] hover:bg-[#FEF08A] disabled:opacity-50"
                >
                  {verifying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-[#0B1F3A]" />
                  )}
                  {verifying ? 'AI Verifying…' : 'AI Verify Question'}
                </button>

                <button
                  type="button"
                  disabled={postingQ || !verification?.verified}
                  onClick={() => void handlePostVerifiedQuestion()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1F3A] px-4 py-2 text-xs font-extrabold text-[#FDE047] hover:bg-[#132E54] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Send className="h-3.5 w-3.5" />
                  {postingQ ? 'Posting…' : 'Post Question'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Verified Questions & Threaded Student Answers */}
      <div className="space-y-3">
        {questionThreads.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center text-xs text-[#64748B]">
            <MessageSquare className="mx-auto mb-2 h-8 w-8 text-[#94A3B8]" />
            No verified questions yet. Post the first AI-verified UTME question above and let students solve it together!
          </div>
        ) : (
          questionThreads.map((item) => {
            const { msg, subject, body, answers } = item;
            const canDelete = Boolean(isAdmin || (user && user.uid === msg.senderUid));
            const replyVal = replyDrafts[msg.id] || '';
            return (
              <div
                key={msg.id}
                className="rounded-2xl border border-[#CBD5E1] bg-white p-4 space-y-3 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B1F3A] text-[11px] font-bold text-[#FDE047]">
                      {getInitials(msg.senderName || 'Student')}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-extrabold text-[#0B1F3A]">
                          {msg.senderName}
                        </span>
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                          <ShieldCheck className="h-3 w-3" /> AI Verified · {subject}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#64748B]">{formatTime(msg.createdAt)}</div>
                    </div>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(msg.id)}
                      className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-red-50 hover:text-red-600"
                      aria-label="Delete question"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {body && (
                  <p className="text-sm font-medium text-[#0B1F3A] whitespace-pre-wrap leading-relaxed">
                    {body}
                  </p>
                )}

                {msg.mediaUrl && (
                  <div className="relative inline-block overflow-hidden rounded-xl border border-[#CBD5E1] bg-slate-50">
                    <img
                      src={msg.mediaUrl}
                      alt={msg.fileName || 'Question image'}
                      loading="lazy"
                      decoding="async"
                      className="max-h-72 w-auto cursor-zoom-in object-contain"
                      onClick={() => onOpenImage(msg.mediaUrl!, msg.fileName || 'question.jpg')}
                    />
                    <button
                      type="button"
                      onClick={() => onOpenImage(msg.mediaUrl!, msg.fileName || 'question.jpg')}
                      className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-[#0B1F3A]/85 px-2 py-1 text-[10px] font-bold text-white"
                    >
                      <ZoomIn className="h-3 w-3" /> Zoom
                    </button>
                  </div>
                )}

                {/* Answers Thread */}
                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <div className="text-[11px] font-bold text-[#475569]">
                    {answers.length} Answer{answers.length === 1 ? '' : 's'}
                  </div>

                  {answers.length > 0 && (
                    <div className="space-y-1.5 pl-2 border-l-2 border-emerald-200">
                      {answers.map((a) => (
                        <div
                          key={a.msg.id}
                          className="rounded-xl bg-[#F8FAFC] px-3 py-2 text-xs text-[#0B1F3A] flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-[#0B1F3A]">{a.msg.senderName}: </span>
                            <span className="whitespace-pre-wrap text-[#334155]">{a.body}</span>
                            <div className="mt-0.5 text-[10px] text-[#94A3B8]">
                              {formatTime(a.msg.createdAt)}
                            </div>
                          </div>
                          {(isAdmin || (user && user.uid === a.msg.senderUid)) && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(a.msg.id)}
                              className="shrink-0 rounded p-1 text-[#94A3B8] hover:text-red-600"
                              aria-label="Delete answer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {user && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handlePostAnswer(msg.id);
                      }}
                      className="flex items-center gap-2 pt-1"
                    >
                      <input
                        type="text"
                        value={replyVal}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))
                        }
                        placeholder="Write your answer (e.g., The answer is B — 2)..."
                        className="flex-1 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0B1F3A] placeholder:text-[#94A3B8] focus:border-[#0B1F3A] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={replyBusyId === msg.id || !replyVal.trim()}
                        className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-45"
                      >
                        <Send className="h-3 w-3" />
                        Answer
                      </button>
                    </form>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
