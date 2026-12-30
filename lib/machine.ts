/** The whole pipeline as a pure state machine: (project, event) -> project. No I/O here. */
import type { JobType, Project, UserEvent } from './types.ts';

export type SystemEvent =
  | { type: 'START' }
  | { type: 'SCRIPT_OK' }
  | { type: 'STORYBOARD_OK' }
  | { type: 'DRAFT_OK' }
  | { type: 'REWRITE_OK' }
  | { type: 'FINAL_OK' }
  | { type: 'FAIL'; error: string };
export type Event = UserEvent | SystemEvent;

export class Rejected extends Error {}

const work = (p: Project, state: Project['state'], type: JobType, extra: object = {}): Project =>
  ({ ...p, state, status: 'working', error: undefined, step: '', job: { type, attempts: 0, ...extra } });

export function next(p: Project, e: Event, currentHash = ''): Project {
  const no = (why: string): never => { throw new Rejected(why); };
  const inState = (...s: Project['state'][]) => { if (!s.includes(p.state)) no(`Событие ${e.type} недоступно в состоянии ${p.state}`); };
  const editable = () => { inState('DRAFT_PREVIEW'); 
    // A draft in progress may be edited: the running worker loses its lease and stops, ready files stay cached.
    if (p.status === 'working' && p.job?.type !== 'draft') no('Агент ещё работает, подождите'); };
  const scene = (id: string) => p.scenes.find(s => s.id === id) ?? no('Сцена не найдена');
  // Every edit voids an earlier approval: money is only spent on exactly what was shown.
  const edit = (scenes: Project['scenes']) => work({ ...p, scenes, approval: undefined }, 'DRAFT_PREVIEW', 'draft');

  switch (e.type) {
    case 'START': inState('IDLE'); return work(p, 'RESEARCH_SCRIPT', 'script');
    case 'SCRIPT_OK': inState('RESEARCH_SCRIPT'); return work(p, 'STORYBOARD_JSON', 'storyboard');
    case 'STORYBOARD_OK': inState('STORYBOARD_JSON'); return work(p, 'DRAFT_PREVIEW', 'draft');
    case 'REWRITE_OK': inState('DRAFT_PREVIEW'); return work(p, 'DRAFT_PREVIEW', 'draft');
    case 'DRAFT_OK': inState('DRAFT_PREVIEW'); return { ...p, status: 'waiting', step: '', job: null };
    case 'FINAL_OK': inState('FINAL_RENDER'); return { ...p, state: 'READY', status: 'waiting', step: '', job: null };
    case 'FAIL': return { ...p, status: 'error', step: '', error: e.error };

    case 'PICK_HOOK': {
      editable();
      const h = p.script?.hooks[e.index] ?? no('Нет такого хука');
      return { ...edit(p.scenes.map((s, i) => i ? s : { ...s, text: h.text })), script: { ...p.script!, chosen: e.index } };
    }
    case 'EDIT_TEXT': editable(); scene(e.sceneId); return edit(p.scenes.map(s => s.id === e.sceneId ? { ...s, text: e.text } : s));
    case 'EDIT_VISUAL': {
      editable(); scene(e.sceneId);
      if (e.assetType === 'ai_video_hook' && p.scenes[0].id !== e.sceneId) no('Платный AI-клип разрешён только в первой сцене');
      return edit(p.scenes.map(s => s.id === e.sceneId ? { ...s, type: e.assetType, prompt: e.prompt || s.prompt, card: e.assetType === 'text_card' ? s.card || s.text.slice(0, 80) : s.card } : s));
    }
    case 'NEW_VISUAL': editable(); scene(e.sceneId); return edit(p.scenes.map(s => s.id === e.sceneId ? { ...s, seed: s.seed + 1 } : s));
    case 'REWRITE': editable(); scene(e.sceneId); return work({ ...p, approval: undefined }, 'DRAFT_PREVIEW', 'rewrite', { sceneId: e.sceneId, note: e.note });
    case 'APPROVE':
      editable();
      if (p.status !== 'waiting') no('Сначала исправьте ошибку черновика');
      if (!currentHash || e.hash !== currentHash) no('Черновик изменился. Проверьте его и цену ещё раз');
      return work(p, 'FINAL_RENDER', 'final');
    case 'CANCEL': inState('FINAL_RENDER'); return { ...p, state: 'DRAFT_PREVIEW', status: 'waiting', job: null, step: '', error: undefined, approval: undefined };
    case 'RETRY': if (p.status !== 'error' || !p.job) no('Повторять нечего'); return { ...p, status: 'working', error: undefined, job: { ...p.job!, attempts: 0, lease: undefined, leaseUntil: undefined } };
    case 'REOPEN': inState('READY'); return { ...p, state: 'DRAFT_PREVIEW', status: 'waiting', job: null, approval: undefined };
  }
}
