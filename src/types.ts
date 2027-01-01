export type SubjectId = 'biology' | 'chemistry' | 'physics' | 'english' | 'mathematics';

export type UserRole = 'student' | 'admin';

export type SourceType = 'past_verified' | 'demo_sample' | 'ai_possible';

export type QuestionStatus = 'draft' | 'approved' | 'rejected';

export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export type OptionKey = 'A' | 'B' | 'C' | 'D';

export type PaymentStatus =
  | 'awaiting_payment'
  | 'proof_submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'expired';

export type AppPage =
  | 'home'
  | 'about'
  | 'register'
  | 'login'
  | 'dashboard'
  | 'subjects'
  | 'learning'
  | 'subject-detail'
  | 'topic-detail'
  | 'practice'
  | 'qa-study'
  | 'possible'
  | 'ai-practice'
  | 'cbt'
  | 'full-mock'
  | 'performance'
  | 'purchased'
  | 'payment-instructions'
  | 'submit-proof'
  | 'payment-history'
  | 'support'
  | 'chat'
  | 'profile'
  | 'admin-login'
  | 'admin'
  | 'privacy'
  | 'terms';

export interface SubjectMeta {
  id: SubjectId;
  name: string;
  shortName: string;
  description: string;
  targetQuestions: number;
  priceNaira: number;
  accessDays: number;
  accentHex: string;
}

export interface Topic {
  id: string;
  subjectId: SubjectId;
  name: string;
  description: string;
  subtopics: string[];
  order: number;
  isFree: boolean;
  studyNotes?: string;
}

export interface StudyLessonSection {
  heading: string;
  content: string;
  keyPoints: string[];
}

export interface StudyLessonDefinition {
  term: string;
  meaning: string;
}

export interface StudyLesson {
  topicId: string;
  subjectId: SubjectId;
  topicName: string;
  chapterTitle: string;
  subtitle: string;
  estimatedReadMinutes: number;
  introduction: string;
  sections: StudyLessonSection[];
  keyDefinitions: StudyLessonDefinition[];
  realWorldExamples: string[];
  memoryTips: string[];
  chapterSummary: string;
  generatedAt: number;
}

export type JambNovelStatus = 'draft' | 'published';

export interface JambNovelChapterMeta {
  id: string;
  novelId: string;
  chapterNumber: number;
  title: string;
  summary: string;
  wordCount: number;
  sourceFileName?: string;
  status: JambNovelStatus;
  createdAt: number;
  updatedAt: number;
}

export interface JambNovelChapter extends JambNovelChapterMeta {
  content: string;
}

export interface JambNovel {
  id: string;
  title: string;
  author: string;
  examYear: string;
  description: string;
  coverUrl: string;
  status: JambNovelStatus;
  chapters: JambNovelChapterMeta[];
  createdAt: number;
  updatedAt: number;
}

export interface Passage {
  id: string;
  subjectId: SubjectId;
  title: string;
  body: string;
}

export interface Question {
  id: string;
  subjectId: SubjectId;
  topicId: string;
  subtopic: string;
  text: string;
  options: Record<OptionKey, string>;
  correctAnswer: OptionKey;
  explanation: string;
  examYear: number | null;
  sourceType: SourceType;
  sourceReference: string;
  difficulty: DifficultyLevel;
  imageUrl?: string;
  diagramAddedAt?: number;
  diagramRequired?: boolean;
  diagramNote?: string;
  passageId?: string;
  status: QuestionStatus;
  isFree: boolean;
  createdAt: number;
}

export interface UserProfile {
  uid: string;
  studentCode: string;
  fullName: string;
  email: string;
  whatsapp: string;
  photoUrl?: string;
  referredByCode?: string;
  role: UserRole;
  createdAt: number;
}

export type StudyGroupSubject = SubjectId | 'all';

export type StudyGroupStatus = 'pending' | 'approved' | 'rejected';

export type StudyGroupPostMode = 'announcements' | 'open';

export interface StudyGroup {
  id: string;
  name: string;
  subject: StudyGroupSubject;
  description: string;
  reason: string;
  plannedMembers: number;
  creatorUid: string;
  creatorName: string;
  creatorPhotoUrl?: string;
  status: StudyGroupStatus;
  rejectionReason?: string;
  isOfficial?: boolean;
  postMode?: StudyGroupPostMode;
  isLive: boolean;
  liveTitle: string;
  liveHostUid: string;
  liveHostName: string;
  liveHostPhotoUrl?: string;
  maxListeners: number;
  liveStartedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export type GroupMemberStatus = 'pending' | 'approved' | 'removed';

export interface GroupMember {
  uid: string;
  name: string;
  photoUrl?: string;
  role: 'host' | 'member';
  status: GroupMemberStatus;
  addedByUid?: string;
  addedByName?: string;
  joinedAt: number;
}

export interface GroupMessageReaction {
  uid: string;
  name: string;
  photoUrl?: string;
  reactedAt?: number;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  senderUid: string;
  senderName: string;
  senderPhotoUrl?: string;
  senderIsHost: boolean;
  senderIsOfficial?: boolean;
  type: 'text' | 'voice' | 'image' | 'file';
  text: string;
  audioUrl?: string;
  audioDurationSec?: number;
  mediaUrl?: string;
  fileName?: string;
  fileMime?: string;
  fileSizeBytes?: number;
  reactions?: Record<string, GroupMessageReaction[]>;
  createdAt: number;
}

export interface VoiceParticipant {
  uid: string;
  name: string;
  photoUrl?: string;
  isHost: boolean;
  joinedAt: number;
}

export interface GroupReadState {
  uid: string;
  name: string;
  photoUrl?: string;
  isOfficial?: boolean;
  lastSeenAt: number;
}

export type CompetitionStatus = 'scheduled' | 'active' | 'closed';

export interface CompetitionQuestion {
  id: string;
  subjectId: SubjectId;
  text: string;
  options: Record<OptionKey, string>;
  correctAnswer: OptionKey;
  explanation: string;
  sourceType: 'ai_tough' | 'past_verified' | 'jamb_novel';
  examYear: number | null;
}

export interface CompetitionWinner {
  uid: string;
  name: string;
  photoUrl?: string;
  phoneMasked: string;
  scoreOver400: number;
  correct: number;
  total: number;
  timeUsedSec: number;
  voiceUrl?: string;
  voiceTranscript?: string;
  voiceDurationSec?: number;
  airtimeStatus: 'pending' | 'paid';
  crownedAt: number;
  paidAt?: number;
}

export interface CompetitionRound {
  id: string;
  title: string;
  weekLabel: string;
  status: CompetitionStatus;
  durationMinutes: number;
  totalQuestions: number;
  englishCount: number;
  prizeNaira: number;
  startsAt: number;
  endsAt: number;
  subjectPool: CompetitionQuestion[];
  winner?: CompetitionWinner | null;
  createdAt: number;
  updatedAt: number;
}

export interface CompetitionEntry {
  uid: string;
  studentName: string;
  studentPhotoUrl?: string;
  phoneMasked: string;
  selectedSubjects: SubjectId[];
  scoreOver400: number;
  correct: number;
  wrong: number;
  unanswered: number;
  total: number;
  timeUsedSec: number;
  subjectScores: Partial<Record<SubjectId, { correct: number; total: number }>>;
  submittedAt: number;
}

export interface ReferralRecord {
  id: string;
  referrerUid?: string;
  referrerCode: string;
  referrerName: string;
  referrerPhone: string;
  referredUid: string;
  referredName: string;
  referredEmail: string;
  referredPhone: string;
  subscribed: boolean;
  airtimeAmountNaira: number;
  airtimeStatus: 'waiting' | 'eligible' | 'paid';
  createdAt: number;
  subscribedAt?: number;
  paidAt?: number;
}

export interface PaymentRecord {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  studentEmail: string;
  studentWhatsapp: string;
  subjectId: SubjectId;
  subjectIds?: SubjectId[];
  amount: number;
  senderAccountName: string;
  transactionRef: string;
  narration: string;
  proofUrl?: string;
  proofFileName?: string;
  status: PaymentStatus;
  rejectionReason?: string;
  createdAt: number;
  expiresAt: number;
  submittedAt?: number;
  reviewedAt?: number;
  reviewedBy?: string;
}

export interface Entitlement {
  id: string; // `${studentId}_${subjectId}`
  studentId: string;
  subjectId: SubjectId;
  paymentId: string;
  approvedBy: string;
  approvedAt: number;
  expiresAt: number;
  active: boolean;
}

export interface AttemptRecord {
  id: string;
  studentId: string;
  subjectId: SubjectId;
  topicId: string; // topicId or 'cbt-mixed' or 'possible'
  mode: 'topic' | 'cbt' | 'possible';
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  percentage: number;
  timeUsedSec: number;
  answers: Record<string, OptionKey>;
  wrongQuestionIds: string[];
  createdAt: number;
}

export interface AppNotification {
  id: string;
  studentId: string;
  title: string;
  message: string;
  createdAt: number;
  read: boolean;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  action: string;
  targetId: string;
  note: string;
  createdAt: number;
}

export interface PlatformSettings {
  allowCalculatorInStrictCbt: boolean;
  defaultPriceNaira: number;
  defaultAccessDays: number;
}

export interface BulkValidationResult {
  totalDetected: number;
  validQuestions: Question[];
  failedRows: Array<{ rowNumber: number; questionId: string; reason: string }>;
  duplicateCount: number;
}
