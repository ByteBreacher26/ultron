// Shared domain types. Mock and live adapters both return these shapes.

export type IntegrationMode = "live" | "demo" | "error";

export interface ChannelInfo {
  id: string;
  title: string;
  handle: string;
  avatarInitials: string;
  subscribers: number;
  videoCount: number;
  totalViews: number;
}

export interface DailyStat {
  date: string; // yyyy-MM-dd
  views: number;
  watchHours: number;
  subscribersGained: number;
  avgViewDurationSec: number;
}

export interface MonetizationStatus {
  subscribers: number;
  subscribersGoal: number;
  publicWatchHours12mo: number;
  watchHoursGoal: number;
}

export interface VideoItem {
  id: string;
  title: string;
  publishedAt: string; // ISO
  views: number;
  likes: number;
  comments: number;
  durationSec: number;
  thumbHue: number; // demo thumbnail tint
  status: "public" | "scheduled" | "private";
}

export interface CommentItem {
  id: string;
  videoId: string;
  videoTitle: string;
  author: string;
  text: string;
  publishedAt: string;
  likes: number;
  draftReply: string;
}

export interface YouTubeOverview {
  channel: ChannelInfo;
  daily: DailyStat[]; // last 180 days, oldest first (ranges + previous-period deltas)
  monetization: MonetizationStatus;
  videos: VideoItem[];
  comments: CommentItem[];
}

export interface CalendarEvent {
  id: string;
  title: string;
  start: string; // ISO
  end: string; // ISO
  meetUrl?: string;
  attendees: string[];
  description?: string;
}

export type CallIntent = "Brand deal" | "Personal" | "Spam" | "Other";

export interface CallRecord {
  id: string;
  caller: string;
  number: string;
  startedAt: string;
  durationSec: number;
  summary: string;
  intent: CallIntent;
  missed: boolean;
}

export interface LiveCall {
  id: string;
  caller: string;
  number: string;
  startedAt: string;
  transcriptTail: string;
}

export interface Candle {
  t: string; // yyyy-MM-dd
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface NewsItem {
  title: string;
  source: string;
  publishedAt: string;
  url?: string;
}

export interface StockSnapshot {
  ticker: string;
  exchange: string;
  name: string;
  currency: string;
  candles: Candle[]; // oldest first, ~260 sessions
  news: NewsItem[];
}

export interface MemoryItem {
  id: string;
  key: string;
  value: string;
  createdAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  notes?: string;
  priority: 1 | 2 | 3;
  project?: string;
  dueAt?: string;
  remindAt?: string;
  repeatRule?: string;
  remindedAt?: string;
  done: boolean;
  doneAt?: string;
  source: string;
}

export interface WatchItem {
  id: string;
  ticker: string;
  exchange: string;
}

export type ApprovalStatus = "pending" | "approved" | "cancelled";

export interface ApprovalRequest {
  id: string;
  tool: string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  status: ApprovalStatus;
  createdAt: string;
  decidedAt?: string;
}

export interface ActionLogEntry {
  id: string;
  tool: string;
  input: Record<string, unknown>;
  result: string;
  ok: boolean;
  createdAt: string;
}

export type NoteKind = "idea" | "meeting" | "journal" | "script" | "lecture" | "book" | "briefing" | "review" | "general";

export interface NoteActionItem {
  title: string;
  done?: boolean;
  dueAt?: string;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  summary: string;
  kind: NoteKind;
  tags: string[];
  actionItems: NoteActionItem[];
  pinned: boolean;
  source: string;
  sourceRef?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface NoteSearchHit {
  id: string;
  title: string;
  summary: string;
  kind: NoteKind;
  tags: string[];
  pinned: boolean;
  updatedAt: string;
  similarity?: number;
}

export interface NoteTemplate {
  id: string;
  label: string;
  kind: NoteKind;
  title: string;
  body: string;
}

export interface DocumentRecord {
  id: string;
  name: string;
  mime: string;
  sizeBytes: number;
  storagePath: string | null;
  pages: number | null;
  geminiFileUri: string | null;
  geminiFileExpiresAt: string | null;
  createdAt: string;
}

export type DocumentQuickStyle =
  | "summary"
  | "key_dates"
  | "action_items"
  | "quiz"
  | "video_script";

export interface DocumentQaResult {
  documentId: string;
  documentName: string;
  question: string;
  answer: string;
  mode: IntegrationMode;
}
