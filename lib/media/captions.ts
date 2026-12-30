import type { Scene, Word } from '../types.ts';

/** 1080x1920 canvas. TikTok, Reels and Shorts cover the bottom, the right edge and the top with buttons. */
export const SAFE = { left: 70, right: 170, top: 250, bottom: 480 };
const W = 1080, H = 1920, CX = (SAFE.left + W - SAFE.right) / 2, WIDTH = W - SAFE.left - SAFE.right, Y = H - SAFE.bottom - 110;

const ts = (s: number) => { const c = Math.max(0, Math.round(s * 100)); return `${c / 360000 | 0}:${String(c / 6000 % 60 | 0).padStart(2, '0')}:${String(c / 100 % 60 | 0).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
const esc = (s: string) => s.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim();
const size = (chars: number, max: number, width = WIDTH) => Math.min(max, Math.floor(width / (.5 * Math.max(1, chars))));
const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: C,Montserrat ExtraBold,126,&H00FFFFFF,&H00FFFFFF,&H00090C10,&H78000000,0,0,0,0,100,100,0,0,1,9,3,5,0,0,0,1
Style: H,Montserrat ExtraBold,34,&H30FFFFFF,&H00FFFFFF,&H64000000,&H00000000,0,0,0,0,100,100,0,0,1,3,0,8,0,0,${SAFE.top - 60},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
const ev = (s: number, e: number, style: string, t: string) => `Dialogue: 0,${ts(s)},${ts(e)},${style},,0,0,0,,${t}\n`;

/** Two or three words at a time; the spoken one turns yellow and pops. */
export function groups(words: Word[]): Word[][] {
  const g: Word[][] = [];
  for (const w of words) { const l = g.at(-1); if (l && l.length < 3 && l.reduce((a, x) => a + x.w.length + 1, 0) + w.w.length <= 17 && !/[.!?…]$/.test(l.at(-1)!.w)) l.push(w); else g.push([w]); }
  return g;
}
export function wrap(text: string, max: number): string[] {
  const rows = ['']; for (const w of esc(text).split(' ')) { const l = rows.at(-1)!; if (l && l.length + w.length + 1 > max) rows.push(w); else rows[rows.length - 1] = (l + ' ' + w).trim(); }
  return rows;
}
const big = (text: string, y: number, max: number) => { const rows = wrap(text, 14), fs = size(Math.max(...rows.map(r => r.length)), max); return `{\\pos(${CX | 0},${y})\\fs${fs}}` + rows.join('\\N'); };

export function sceneAss(s: Scene, words: Word[], seconds: number, handle: string): string {
  let out = head;
  if (handle) out += ev(0, seconds, 'H', esc(handle));
  if (s.type === 'text_card') return out + ev(0, seconds, 'C', '{\\fad(120,0)\\t(0,180,\\fscx104\\fscy104)\\t(180,320,\\fscx100\\fscy100)}' + big(s.card || s.text, 820, 178));
  const gs = groups(words.map(w => ({ ...w, w: esc(w.w) })).filter(w => w.w));
  gs.forEach((g, gi) => {
    const fs = size(g.reduce((a, w) => a + w.w.length + 1, -1), 126), until = gs[gi + 1]?.[0].s ?? seconds;
    g.forEach((w, i) => {
      const s0 = gi === 0 && i === 0 ? 0 : w.s, e0 = Math.min(seconds, g[i + 1]?.s ?? until);
      if (e0 - s0 < .01) return;
      out += ev(s0, e0, 'C', `{\\an5\\pos(${CX | 0},${Y})\\fs${fs}}` + g.map((x, j) => j === i ? `{\\c&H2ACAFF&\\fscx100\\fscy100\\t(0,70,\\fscx112\\fscy112)\\t(70,160,\\fscx104\\fscy104)}${x.w}{\\r\\fs${fs}}` : x.w).join(' '));
    });
  });
  return out;
}
export const coverAss = (title: string) => head + ev(0, 5, 'C', '{\\an5}' + big(title, 900, 172));

export function srt(scenes: Scene[], voice: (s: Scene) => Word[]): string {
  const f = (s: number) => { const m = Math.round(s * 1000); return `${String(m / 36e5 | 0).padStart(2, '0')}:${String(m / 6e4 % 60 | 0).padStart(2, '0')}:${String(m / 1e3 % 60 | 0).padStart(2, '0')},${String(m % 1000).padStart(3, '0')}`; };
  return scenes.flatMap(s => { const w = voice(s); return w.length ? [[s.start, s.start + w.at(-1)!.e, s.text] as const] : []; }).map(([a, b, t], i) => `${i + 1}\n${f(a)} --> ${f(b)}\n${t}\n`).join('\n');
}
