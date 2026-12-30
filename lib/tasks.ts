import { randomUUID } from 'node:crypto';
import { cfg } from './config.ts';
import { mutateDoc, store } from './store.ts';

export type Task = { id: string; title: string; instruction: string; days: number[]; time: string; nextAt: number; lastAt?: number; paused?: boolean };
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parts = (t: number, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, x.value]));
  return { wd: DAY.indexOf(p.weekday), utc: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) };
};
/** Next local HH:MM on one of the weekdays (0 = Sunday), strictly after `from`. */
export function nextRun(days: number[], time: string, from = Date.now(), tz = cfg.timezone): number {
  const [h, m] = time.split(':').map(Number);
  for (let d = 0; d <= 8; d++) {
    const n = parts(from + d * 864e5, tz), local = n.utc - n.utc % 864e5 + (h * 60 + m) * 6e4;
    let at = local - (n.utc - Math.floor((from + d * 864e5) / 6e4) * 6e4);
    at += local - parts(at, tz).utc; // corrects a daylight-saving change in between
    if (at > from && days.includes(n.wd)) return at;
  }
  throw new Error('Не удалось найти время запуска');
}

export const listTasks = async () => (await store().getDoc<Task[]>('tasks'))?.data ?? [];
export async function addTask(t: Pick<Task, 'title' | 'instruction' | 'days' | 'time'>): Promise<Task> {
  const task: Task = { ...t, id: 't' + randomUUID().slice(0, 6), days: [...new Set(t.days)], nextAt: nextRun(t.days, t.time) };
  await mutateDoc<Task[]>('tasks', [], l => { if (l.length >= 20) throw new Error('Больше 20 регулярных задач нельзя'); return [...l, task]; });
  return task;
}
export async function removeTask(id: string) { let hit = false; await mutateDoc<Task[]>('tasks', [], l => { hit = l.some(t => t.id === id); return l.filter(t => t.id !== id); }); return hit; }
/** Takes due tasks and moves them to the next date in the same write, so two crons cannot run one task twice. */
export async function takeDue(now = Date.now()): Promise<Task[]> {
  if (!(await listTasks()).some(t => t.nextAt <= now)) return [];
  let due: Task[] = [];
  await mutateDoc<Task[]>('tasks', [], l => { due = l.filter(t => t.nextAt <= now); return l.map(t => t.nextAt <= now ? { ...t, lastAt: now, nextAt: nextRun(t.days, t.time, now) } : t); });
  return due;
}
