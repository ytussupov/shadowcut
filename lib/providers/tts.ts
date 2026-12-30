import { cfg, PRICE } from '../config.ts';
import { book } from '../cost.ts';
import { store } from '../store.ts';
import { ffmpeg, withDir, wavSeconds } from '../media/ffmpeg.ts';
import type { Lang, Voice, Word } from '../types.ts';
import { call } from './http.ts';

export interface Tts { synth(o: { text: string; lang: Lang; key: string; projectId: string }): Promise<Voice> }

const wav = (pcm: Buffer, rate: number) => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};

/** No timestamps from the engine: spread words by length over the spoken part. */
export const guessWords = (text: string, seconds: number): Word[] => {
  const ws = text.split(/\s+/).filter(Boolean), w = ws.map(x => x.length + 2 + (/[.!?…]$/.test(x) ? 4 : /[,;:]$/.test(x) ? 2 : 0)), sum = w.reduce((a, b) => a + b, 0);
  let t = 0; return ws.map((x, i) => { const s = t; t += w[i] / sum * seconds; return { w: x, s, e: t }; });
};

/* ---------- draft: eSpeak NG compiled to WebAssembly. Free, offline, speaks Russian, Kazakh and English ---------- */
type Speak = { set_voice(v: string): number; set_rate(n: number): void; synthesize(t: string, cb: (a: Int16Array | null) => number): void; get_samplerate(): number };
let engine: Promise<Speak> | null = null;
export const draftTts: Tts = {
  async synth({ text, lang, key }) {
    engine ??= import('@echogarden/espeak-ng-emscripten').then(async m => { const M = await m.default(); return new M.eSpeakNGWorker() as Speak; });
    const w = await engine, parts: Buffer[] = [];
    w.set_voice({ ru: 'ru', kk: 'kk', en: 'en-us' }[lang]); w.set_rate(155);
    w.synthesize(text, a => { if (a?.length) parts.push(Buffer.from(new Int16Array(a).buffer)); return 0; });
    const data = wav(Buffer.concat(parts), w.get_samplerate()), seconds = wavSeconds(data);
    await store().putFile(key, data, 'audio/wav');
    return { key, seconds, words: guessWords(text, seconds) };
  },
};

/* ---------- final: ElevenLabs, with real character timings for the captions ---------- */
export const elevenTts = (voiceId: string): Tts => ({
  async synth({ text, lang, key, projectId }) {
    await book(projectId, key, 'Финальный голос', text.length / 1000 * PRICE.ttsPer1k);
    let r: { audio_base64: string; alignment: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } | null };
    try {
      r = await (await call(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
        name: 'ElevenLabs', method: 'POST', timeout: 120_000, headers: { 'xi-api-key': cfg.elevenKey, 'content-type': 'application/json' },
        body: JSON.stringify({ text, model_id: cfg.elevenModel, ...(cfg.elevenModel.includes('multilingual_v2') ? {} : { language_code: lang }) }),
      })).json();
    } catch (e) { await store().setSpend(key, { status: 'refunded' }); throw e; }
    await store().setSpend(key, { status: 'done' });
    const data = await withDir(async d => { await d.write('a.mp3', Buffer.from(r.audio_base64, 'base64')); await ffmpeg(['-i', 'a.mp3', '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', 'a.wav'], d.path); return d.read('a.wav'); });
    await store().putFile(key, data, 'audio/wav');
    const seconds = wavSeconds(data), words: Word[] = [], a = r.alignment;
    if (a) { let cur: Word | null = null; a.characters.forEach((c, i) => { if (/\s/.test(c)) { cur = null; return; } if (!cur) words.push(cur = { w: '', s: a.character_start_times_seconds[i], e: 0 }); cur.w += c; cur.e = a.character_end_times_seconds[i]; }); }
    return { key, seconds, words: words.length ? words : guessWords(text, seconds) };
  },
});
