import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { hash } from '../cost.ts';
import { store } from '../store.ts';
import type { Channel, Project, Scene } from '../types.ts';
import { coverAss, sceneAss } from './captions.ts';
import { ffmpeg, withDir } from './ffmpeg.ts';

export type Tier = 'draft' | 'final';
const T = {
  draft: { w: 540, h: 960, fps: 25, x264: ['-preset', 'ultrafast', '-crf', '28'], up: 1 },
  final: { w: 1080, h: 1920, fps: 30, x264: ['-preset', 'veryfast', '-crf', '20'], up: 1.5 },
};
const VERSION = 2; // bump to drop cached clips after changing the look
const root = () => process.cwd();
const fonts = async (dir: string) => { await mkdir(path.join(dir, 'f')); await copyFile(path.join(root(), 'assets/fonts/Montserrat-ExtraBold.ttf'), path.join(dir, 'f/m.ttf')); };

/** Pause after each line, and whole frames only, so that picture and sound never drift apart. */
export const sceneSeconds = (voice: number, tier: Tier) => { const f = T[tier].fps; return Math.max(Math.ceil(1.2 * f), Math.ceil((voice + .28) * f)) / f; };
export const scenePlan = (s: Scene, tier: Tier, i: number, last: boolean, handle: string) => {
  const media = tier === 'final' && s.type === 'ai_video_hook' && s.hook ? { key: s.hook.key, kind: 'video' as const } : s.visual!;
  const voice = s.voice[tier]!, seconds = sceneSeconds(voice.seconds, tier);
  return { media, voice, seconds, key: `clip/${tier}-${hash(VERSION, media.key, voice.key, seconds, s.type === 'text_card' ? s.card || s.text : '', s.type === 'text_card', i % 4, i === 0, last, handle)}.mp4` };
};

/** One scene = one cached clip with its own zoom, captions and soft edges. */
export async function renderScene(s: Scene, tier: Tier, i: number, last: boolean, handle: string): Promise<string> {
  const { media, voice, seconds, key } = scenePlan(s, tier, i, last, handle), t = T[tier], st = store();
  if (await st.hasFile(key)) return key;
  await withDir(async d => {
    await fonts(d.path);
    const video = media.kind === 'video', src = video ? 'in.mp4' : 'in.jpg', n = Math.round(seconds * t.fps);
    await d.write(src, await st.getFile(media.key));
    await d.write('c.ass', sceneAss(s, voice.words, seconds, handle));
    const cover = (w: number, h: number) => `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=bicubic,crop=${w}:${h}`;
    const u = `(1-pow(1-on/${n},2))`; // ease-out
    const zoom = [`1.02+0.13*${u}`, `1.15-0.13*${u}`, '1.13', '1.13'][i % 4];
    const x = i % 4 === 2 ? `(iw-iw/zoom)*${u}` : i % 4 === 3 ? `(iw-iw/zoom)*(1-${u})` : '(iw-iw/zoom)/2';
    const vf = [
      video ? `${cover(t.w, t.h)},fps=${t.fps}` : `${cover(t.w * t.up * 1.5 & ~1, t.h * t.up * 1.5 & ~1)},zoompan=z='${zoom}':x='${x}':y='(ih-ih/zoom)*0.4':d=${n}:s=${t.w}x${t.h}:fps=${t.fps}`,
      s.type === 'text_card' ? 'eq=brightness=-0.1:contrast=0.75:saturation=0.8,boxblur=3:1' : 'eq=saturation=1.06:contrast=1.03',
      'ass=c.ass:fontsdir=f',
      i === 0 ? '' : 'fade=t=in:st=0:d=0.14',
      last ? `fade=t=out:st=${(seconds - .3).toFixed(3)}:d=0.3` : `fade=t=out:st=${(seconds - .12).toFixed(3)}:d=0.12`,
      'setsar=1,format=yuv420p',
    ].filter(Boolean).join(',');
    await ffmpeg([...(video ? ['-stream_loop', '-1'] : []), '-i', src, '-vf', vf, '-frames:v', String(n), '-an', '-c:v', 'libx264', ...t.x264, '-profile:v', 'high', '-g', String(t.fps * 2), '-video_track_timescale', '90000', 'o.mp4'], d.path);
    await st.putFile(key, await d.read('o.mp4'), 'video/mp4');
  });
  return key;
}

/** Joins ready clips without re-encoding the picture, then mixes voice and music with ducking. */
export async function assemble(p: Project, tier: Tier, ch: Channel): Promise<string> {
  const st = store(), clips = p.scenes.map(s => s.clip[tier]!), voices = p.scenes.map(s => s.voice[tier]!), secs = p.scenes.map(s => sceneSeconds(s.voice[tier]!.seconds, tier));
  const key = `out/${tier}-${hash(VERSION, clips, voices.map(v => v.key), ch.music)}.mp4`;
  if (await st.hasFile(key)) return key;
  const total = secs.reduce((a, b) => a + b, 0), music = ch.music !== 'none';
  await withDir(async d => {
    await Promise.all(clips.map(async (k, i) => d.write(`${i}.mp4`, await st.getFile(k))));
    await Promise.all(voices.map(async (v, i) => d.write(`${i}.wav`, await st.getFile(v.key))));
    await d.write('l.txt', clips.map((_, i) => `file '${i}.mp4'`).join('\n'));
    if (music) await copyFile(path.join(root(), 'assets/music', ch.music + '.mp3'), path.join(d.path, 'm.mp3'));
    const n = voices.length, fc = [
      ...voices.map((_, i) => `[${i + 1}:a]aresample=48000,aformat=channel_layouts=mono,apad,atrim=0:${secs[i].toFixed(5)},asetpts=N/SR/TB[v${i}]`),
      `${voices.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=0:a=1,highpass=f=70,acompressor=threshold=0.12:ratio=3:attack=8:release=160:makeup=1.6,aformat=channel_layouts=stereo${music ? ',asplit[v][sc]' : '[mix]'}`,
      ...(music ? [
        `[${n + 1}:a]aresample=48000,volume=0.42,atrim=0:${total.toFixed(5)},afade=t=in:d=0.4,afade=t=out:st=${Math.max(0, total - 1.2).toFixed(3)}:d=1.2[m]`,
        '[m][sc]sidechaincompress=threshold=0.02:ratio=9:attack=15:release=380[duck]',
        '[v][duck]amix=inputs=2:duration=first:normalize=0[mix]',
      ] : []),
      '[mix]loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000[a]',
    ];
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', 'l.txt', ...voices.flatMap((_, i) => ['-i', `${i}.wav`]), ...(music ? ['-stream_loop', '-1', '-i', 'm.mp3'] : []),
      '-filter_complex', fc.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', tier === 'final' ? '192k' : '96k', '-t', total.toFixed(5), '-movflags', '+faststart', 'o.mp4'], d.path);
    await st.putFile(key, await d.read('o.mp4'), 'video/mp4');
  });
  return key;
}

export async function renderCover(p: Project): Promise<string> {
  const v = p.scenes[0].visual!, title = p.script!.title, key = `cover/${hash(VERSION, v.key, title)}.jpg`, st = store();
  if (await st.hasFile(key)) return key;
  await withDir(async d => {
    await fonts(d.path); await d.write('in', await st.getFile(v.key)); await d.write('c.ass', coverAss(title));
    await ffmpeg(['-i', 'in', '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,eq=brightness=-0.06,ass=c.ass:fontsdir=f', '-frames:v', '1', '-update', '1', '-q:v', '2', 'o.jpg'], d.path);
    await st.putFile(key, await d.read('o.jpg'), 'image/jpeg');
  });
  return key;
}
