import { z } from 'zod';

export const LANGS = { ru: 'Русский', kk: 'Қазақша', en: 'English' } as const;
export type Lang = keyof typeof LANGS;
export const langSchema = z.enum(['ru', 'kk', 'en']);

export const SHADOWS = ['city', 'walker', 'mountains', 'ocean', 'road', 'forest', 'steppe', 'rain', 'room', 'mind', 'time', 'money', 'phone', 'stairs', 'space', 'chess'] as const;
export const ASSET_TYPES = ['ai_video_hook', 'static_image_zoom', 'stock_broll', 'text_card'] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

/* ---------- what the LLM must return ---------- */
export const scriptSchema = z.object({
  title: z.string().min(1).max(120),
  hooks: z.array(z.object({ angle: z.string().max(60), text: z.string().min(1).max(160) })).length(3),
  recommended: z.number().int().min(0).max(2),
  lines: z.array(z.string().min(1).max(220)).min(2).max(16),
  stopWords: z.array(z.string().max(40)).max(20),
  titles: z.array(z.string().max(120)).min(1).max(5),
  description: z.string().max(600),
  hashtags: z.array(z.string().max(40)).max(8),
});
export type ScriptOut = z.infer<typeof scriptSchema>;

export const storyboardSchema = z.object({
  scenes: z.array(z.object({
    type: z.enum(ASSET_TYPES),
    prompt: z.string().max(600),
    stockQuery: z.string().max(80),
    card: z.string().max(80),
    shadow: z.enum(SHADOWS),
  })).min(1).max(17),
});
export type StoryboardOut = z.infer<typeof storyboardSchema>;

/* ---------- stored state ---------- */
export type Word = { w: string; s: number; e: number };
export type Voice = { key: string; seconds: number; words: Word[] };
export type Scene = {
  id: string;
  type: AssetType;
  text: string;
  prompt: string;
  stockQuery: string;
  card: string;
  shadow: (typeof SHADOWS)[number];
  seed: number;
  /** estimated until a voice exists, then real */
  start: number;
  seconds: number;
  visual?: { key: string; kind: 'image' | 'video'; src: string; credit?: string };
  hook?: { key: string; src: string };
  voice: { draft?: Voice; final?: Voice };
  clip: { draft?: string; final?: string };
};

export const STATES = ['IDLE', 'RESEARCH_SCRIPT', 'STORYBOARD_JSON', 'DRAFT_PREVIEW', 'FINAL_RENDER', 'READY'] as const;
export type State = (typeof STATES)[number];
export type JobType = 'script' | 'storyboard' | 'draft' | 'rewrite' | 'translate' | 'final';
export type Job = { type: JobType; sceneId?: string; note?: string; attempts: number; lease?: string; leaseUntil?: number };
export type Msg = { id: string; at: number; who: 'agent' | 'user'; text: string };
export type Quote = { usd: number; items: { label: string; usd: number }[]; warnings: string[]; hash: string };

export type Project = {
  id: string;
  channelId: string;
  createdAt: number;
  updatedAt: number;
  state: State;
  status: 'working' | 'waiting' | 'error';
  step: string;
  brief: { topic: string; url?: string; lang: Lang; seconds: number };
  script?: Omit<ScriptOut, 'recommended' | 'lines'> & { chosen: number };
  scenes: Scene[];
  log: Msg[];
  job: Job | null;
  approval?: { hash: string; usd: number; at: number };
  out: { draft?: string; final?: string; cover?: string; srt?: string; seconds?: number };
  error?: string;
  sourceId?: string;
  auto?: boolean;
};

export type Channel = {
  id: string;
  name: string;
  niche: string;
  tone: string;
  style: string;
  handle: string;
  lang: Lang;
  music: 'tense' | 'calm' | 'drive' | 'none';
  voiceId: string;
  stopWords: string[];
  /** what the agent learned from the owner's edits */
  lessons: string[];
  recent: string[];
};

export const briefSchema = z.object({
  channelId: z.string().max(60),
  topic: z.string().trim().max(1500).default(''),
  url: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]).optional(),
  langs: z.array(langSchema).min(1).max(3),
  seconds: z.number().int().min(15).max(60),
}).refine(b => b.topic || b.url, 'Нужна тема или ссылка');

export const channelSchema = z.object({
  name: z.string().trim().min(1).max(60),
  niche: z.string().trim().min(1).max(300),
  tone: z.string().trim().max(200),
  style: z.string().trim().max(300),
  handle: z.string().trim().max(40),
  lang: langSchema,
  music: z.enum(['tense', 'calm', 'drive', 'none']),
  voiceId: z.string().trim().regex(/^[A-Za-z0-9]*$/).max(60),
  stopWords: z.array(z.string().trim().min(1).max(40)).max(60),
  lessons: z.array(z.string().max(300)).max(30),
});

const sid = z.string().max(40);
export const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('PICK_HOOK'), index: z.number().int().min(0).max(2) }),
  z.object({ type: z.literal('EDIT_TEXT'), sceneId: sid, text: z.string().trim().min(1).max(220) }),
  z.object({ type: z.literal('EDIT_VISUAL'), sceneId: sid, assetType: z.enum(ASSET_TYPES), prompt: z.string().trim().max(600) }),
  z.object({ type: z.literal('NEW_VISUAL'), sceneId: sid }),
  z.object({ type: z.literal('REWRITE'), sceneId: sid, note: z.string().trim().max(300) }),
  z.object({ type: z.literal('APPROVE'), hash: z.string().max(80) }),
  z.object({ type: z.literal('CANCEL') }),
  z.object({ type: z.literal('RETRY') }),
  z.object({ type: z.literal('REOPEN') }),
]);
export type UserEvent = z.infer<typeof eventSchema>;
