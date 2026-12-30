'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMsg } from '@/lib/chat';
import type { Task } from '@/lib/tasks';
import type { AssetType, Channel, Lang, Project, Quote, Scene, State, UserEvent } from '@/lib/types';

type Full = Project & { urls: { draft?: string; final?: string; cover?: string; srt?: string; dlFinal?: string; dlCover?: string; thumbs: (string | null)[] }; spent: number; quote: Quote | null };
type Card = { id: string; title: string; state: State; status: string; step: string; error?: string; key?: string; video?: string; quote: Quote | null };
type Data = { chat: { name: string; msgs: ChatMsg[]; busy: boolean; step: string }; tasks: Task[]; cards: Card[]; channels: Channel[]; project: Full | null; projects: { id: string; title: string; state: State; status: string; lang: Lang; auto: boolean }[]; budget: { month: number; monthly: number; perVideo: number }; keys: Record<'llm' | 'fal' | 'eleven' | 'pexels' | 'bot' | 'owner', boolean> };
const LANG: Record<Lang, string> = { ru: 'Русский', kk: 'Қазақша', en: 'English' };
const TYPE: Record<AssetType, string> = { ai_video_hook: 'AI-клип', static_image_zoom: 'Кадр с движением', stock_broll: 'Сток-видео', text_card: 'Крупный текст' };
const STEPS: [State, string][] = [['IDLE', 'Задача'], ['RESEARCH_SCRIPT', 'Сценарий'], ['STORYBOARD_JSON', 'Раскадровка'], ['DRAFT_PREVIEW', 'Черновик'], ['FINAL_RENDER', 'Финал'], ['READY', 'Готово']];
const usd = (n: number) => '$' + n.toFixed(n > 0 && n < .1 ? 3 : 2);

async function send(url: string, body: unknown, method = 'POST') {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, ...(method === 'DELETE' ? {} : { body: JSON.stringify(body) }) }).catch(() => { throw new Error('Нет связи с сервером'); });
  if (r.status === 401) location.reload();
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? 'Ошибка сервера'); return j;
}

export default function Studio() {
  const [data, setData] = useState<Data | null>(null), [view, setView] = useState('chat'), [toast, setToast] = useState(''), [offline, setOffline] = useState(false);
  const cur = useRef(view); cur.current = view;
  const load = useCallback(async () => {
    const v = cur.current, r = await fetch('/api/state?id=' + (['new', 'channel'].includes(v) ? '' : encodeURIComponent(v))).catch(() => null);
    if (r?.status === 401) return location.reload();
    setOffline(!r?.ok); if (r?.ok) { const d = await r.json() as Data; if (cur.current === v) setData(d); }
  }, []);
  const working = !!data?.projects.some(p => p.status === 'working') || !!data?.chat.busy;
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, working ? 1800 : 9000); return () => clearInterval(t); }, [load, view, working]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 5000); return () => clearTimeout(t); }, [toast]);
  const act = useCallback(async (f: () => Promise<unknown>) => { try { await f(); await load(); return true; } catch (e) { setToast((e as Error).message); await load(); return false; } }, [load]);
  if (!data) return <main className="gate"><h1>ShadowCut</h1><p>{offline ? 'Сервер не отвечает. Пробую ещё раз…' : 'Открываю студию…'}</p></main>;
  const { budget: b } = data, p = data.project?.id === view ? data.project : null;
  return <div className="app">
    <nav className="rail"><div className="logo"><img src="/icon.svg" alt="" />ShadowCut</div>
      <button className={'new' + (view === 'chat' ? ' on' : '')} onClick={() => setView('chat')}>{data.chat.name}, напарник</button>
      <div className="list">{data.projects.map(x => <button key={x.id} className={`${x.id === view ? 'on' : ''} ${x.status !== 'working' && x.state === 'DRAFT_PREVIEW' ? 'hot' : ''}`} onClick={() => setView(x.id)}>{x.title}<small>{x.status === 'error' ? 'Нужна помощь' : x.status === 'working' ? 'В работе' : x.state === 'READY' ? 'Готово' : 'Ждёт вас'}, {LANG[x.lang]}{x.auto ? ', идея агента' : ''}</small></button>)}</div>
      <div><button className={view === 'new' ? 'on' : ''} onClick={() => setView('new')}>Задача через форму</button><button className={view === 'channel' ? 'on' : ''} onClick={() => setView('channel')}>Память и Telegram</button></div>
      <div className="small">Потрачено за месяц<div className="meter"><i style={{ width: Math.min(100, b.month / (b.monthly || 1) * 100) + '%' }} /></div><b>{usd(b.month)}</b> из {usd(b.monthly)}</div>
    </nav>
    <main className="work">
      {view === 'chat' && <Chat data={data} open={setView} onSend={text => act(() => send('/api/chat', { text }))} onEvent={(id, e) => act(() => send(`/api/projects/${id}/events`, e))} onDrop={id => act(() => send('/api/tasks/' + id, null, 'DELETE'))} />}
      {view === 'new' && <Brief data={data} onSend={body => act(async () => setView((await send('/api/projects', body)).id))} />}
      {view === 'channel' && <Telegram keys={data.keys} say={setToast} />}
      {view === 'channel' && <Memory key={data.channels[0].id} ch={data.channels[0]} onSave={c => act(async () => { await send('/api/channels/' + c.id, c, 'PUT'); setToast('Память канала сохранена'); })} />}
      {!['chat', 'new', 'channel'].includes(view) && (p ? <Work key={p.id} p={p} onEvent={e => act(() => send(`/api/projects/${p.id}/events`, e))} onLang={l => act(async () => setView((await send(`/api/projects/${p.id}/localize`, { lang: l })).id))} say={setToast} /> : <p>Открываю видео…</p>)}
    </main>
    {(toast || offline) && <div className="toast" role="status">{toast || 'Нет связи с сервером, пробую ещё раз'}</div>}
  </div>;
}

const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const IDEAS = ['Сделай видео про то, почему мы берём телефон без причины', 'Каждый будний день в 9:00 придумывай тему и готовь черновик', 'Запомни: я не люблю пафос и слова на английском'];
const STATUS = (c: Card) => c.status === 'error' ? c.error ?? 'Ошибка' : c.status === 'working' ? c.step || 'Работаю' : c.state === 'READY' ? 'Готово' : 'Черновик ждёт вас';

function Chat({ data, open, onSend, onEvent, onDrop }: { data: Data; open: (id: string) => void; onSend: (t: string) => Promise<boolean>; onEvent: (id: string, e: UserEvent) => Promise<boolean>; onDrop: (id: string) => Promise<boolean> }) {
  const { chat, cards, tasks } = data, [text, setText] = useState(''), [busy, setBusy] = useState(false), end = useRef<HTMLDivElement>(null), links = useRef<Record<string, string>>({});
  const lastId = chat.msgs.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [lastId, chat.busy]);
  const go = async (t: string) => { if (!t.trim() || busy) return; setBusy(true); if (await onSend(t)) setText(''); setBusy(false); };
  // each video gets one card, under the latest message that mentions it
  const place = new Map<string, Card[]>(); for (const c of cards) { const m = chat.msgs.findLast(x => x.projects?.includes(c.id)); if (m) place.set(m.id, [...place.get(m.id) ?? [], c]); }
  return <div className="chat">
    {!!tasks.length && <details className="tasks"><summary>Расписание: {tasks.length}</summary>{tasks.map(t => <div key={t.id} className="task"><span><b>{t.title}</b><br /><span className="small soft">{t.days.length === 7 ? 'каждый день' : [...t.days].sort((a, b) => (a || 7) - (b || 7)).map(d => WD[d]).join(', ')} в {t.time}</span></span><button onClick={() => onDrop(t.id)}>Убрать</button></div>)}</details>}
    <div className="log" aria-live="polite">
      {!chat.msgs.length && <div className="hello"><h1>Привет, я {chat.name}</h1><p>Поручите мне видео обычными словами. Я напишу сценарий, соберу черновик и спрошу вас, прежде чем тратить деньги.</p>{!data.keys.llm && <p className="err">ИИ ещё не подключён: без ANTHROPIC_API_KEY я собираю только пример.</p>}<div className="ideas">{IDEAS.map(x => <button key={x} disabled={busy} onClick={() => go(x)}>{x}</button>)}</div></div>}
      {chat.msgs.map(m => <div key={m.id} className={'turn ' + (m.who === 'agent' ? '' : 'user')}>
        {!!m.did?.length && <p className="did">{[...new Set(m.did)].join(', ')}</p>}
        <div className={'msg ' + (m.who === 'agent' ? 'agent' : m.who === 'task' ? 'plan' : 'user')}>{m.who === 'task' && <b>По расписанию: </b>}{m.text}</div>
        {place.get(m.id)?.map(c => <article key={c.id} className="card">
          {c.key && c.video ? <video key={c.key} src={links.current[c.key] ??= c.video} controls playsInline preload="metadata" /> : <div className="hold">{c.step || '…'}</div>}
          <div><h3>{c.title}</h3><p className={c.status === 'error' ? 'err' : 'soft'}>{STATUS(c)}</p>
            {c.quote && <p className="small">{c.quote.items.length ? c.quote.items.map(i => `${i.label}: ${usd(i.usd)}`).join('. ') : c.quote.warnings.join('. ')}</p>}
            <div className="row">{c.quote && <button className="main" disabled={busy} onClick={async () => { setBusy(true); await onEvent(c.id, { type: 'APPROVE', hash: c.quote!.hash }); setBusy(false); }}>Утверждаю, {usd(c.quote.usd)}</button>}{c.status === 'error' && <button className="main" onClick={() => onEvent(c.id, { type: 'RETRY' })}>Ещё раз</button>}<button onClick={() => open(c.id)}>{c.state === 'READY' ? 'Открыть и скачать' : 'Открыть сцены'}</button></div></div>
        </article>)}</div>)}
      {chat.busy && <div className="msg live">{chat.step || 'Читаю'}</div>}
      <div ref={end} />
    </div>
    <form className="compose" onSubmit={e => { e.preventDefault(); go(text); }}><textarea rows={1} value={text} maxLength={3000} aria-label="Сообщение" placeholder={chat.msgs.length ? 'Например: сделай третью сцену короче' : 'Что нужно сделать?'} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(text); } }} /><button className="main" disabled={busy || !text.trim()}>Отправить</button></form>
  </div>;
}

function Telegram({ keys, say }: { keys: Data['keys']; say: (s: string) => void }) {
  const [bot, setBot] = useState(''), [busy, setBusy] = useState(false);
  return <section className="brief"><h1>Напарник в Telegram</h1>
    {!keys.bot ? <p>Откройте @BotFather, создайте бота командой /newbot и сохраните токен в переменную <code>TELEGRAM_BOT_TOKEN</code>. После Redeploy вернитесь сюда.</p>
      : <><p>{keys.owner ? 'Бот отвечает только вам. Нажмите кнопку один раз после первого запуска сайта.' : <>Подключите бота и отправьте ему /start. Он назовёт ваш номер: добавьте его в <code>TELEGRAM_OWNER_ID</code> и сделайте Redeploy.</>}</p>
        <div className="row"><button className="main" disabled={busy} onClick={async () => { setBusy(true); try { setBot((await send('/api/telegram/connect', {})).username); say('Бот подключён'); } catch (e) { say((e as Error).message); } setBusy(false); }}>Подключить бота</button>{bot && <a href={'https://t.me/' + bot} target="_blank" rel="noreferrer">Открыть @{bot}</a>}</div></>}
  </section>;
}

function Brief({ data, onSend }: { data: Data; onSend: (b: object) => Promise<boolean> }) {
  const ch = data.channels[0], [langs, setLangs] = useState<Lang[]>([ch.lang]), [busy, setBusy] = useState(false), k = data.keys;
  const miss = [!k.llm && 'ИИ-сценарии: ANTHROPIC_API_KEY. Сейчас сценарий всегда один и тот же пример', !k.fal && 'Кадры и AI-клип: FAL_KEY. Сейчас работают бесплатные силуэты', !k.eleven && 'Живой голос: ELEVENLABS_API_KEY. Сейчас голос роботизированный', !k.pexels && 'Сток-видео: PEXELS_API_KEY, бесплатно'].filter(Boolean);
  return <form className="brief" onSubmit={async e => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); await onSend({ channelId: ch.id, topic: f.get('topic'), url: f.get('url'), seconds: +f.get('seconds')!, langs }); setBusy(false); }}>
    <h1>Какое видео сделать?</h1><p className="soft">Напишите задачу как коллеге. Агент сам подготовит сценарий и черновик, а деньги потратит только после вашего «Утверждаю».</p>
    <textarea name="topic" aria-label="Тема" maxLength={1500} placeholder="Например: почему мы берём телефон, даже когда нет уведомлений" />
    <div className="grid2"><label>Ссылка на статью, если есть<input name="url" type="url" placeholder="https://" /></label><label>Длина<select name="seconds" defaultValue="30"><option value="15">15 секунд</option><option value="30">30 секунд</option><option value="45">45 секунд</option><option value="60">60 секунд</option></select></label></div>
    <div className="row">{(Object.keys(LANG) as Lang[]).map(l => <label key={l} className="check"><input type="checkbox" checked={langs.includes(l)} onChange={e => setLangs(e.target.checked ? [...langs, l] : langs.filter(x => x !== l))} />{LANG[l]}</label>)}</div>
    <button className="main" disabled={busy || !langs.length}>{busy ? 'Передаю…' : 'Поручить агенту'}</button>
    {!!miss.length && <div className="warn"><b>Что ещё не подключено</b><ul>{miss.map(m => <li key={m as string}>{m}</li>)}</ul></div>}
  </form>;
}

function Memory({ ch, onSave }: { ch: Channel; onSave: (c: Channel) => Promise<boolean> }) {
  const [c, set] = useState(ch), up = (x: Partial<Channel>) => set({ ...c, ...x }), [words, setWords] = useState(ch.stopWords.join(', '));
  return <form className="brief" onSubmit={e => { e.preventDefault(); onSave({ ...c, stopWords: words.split(',').map(x => x.trim()).filter(Boolean) }); }}>
    <h2 style={{ marginTop: 26 }}>Память канала</h2><p className="soft">Агент сверяется с этим перед каждым сценарием.</p>
    <div className="grid2"><label>Название<input required value={c.name} onChange={e => up({ name: e.target.value })} /></label><label>Ник на видео<input value={c.handle} placeholder="@kanal" onChange={e => up({ handle: e.target.value })} /></label></div>
    <label>Ниша<textarea required value={c.niche} onChange={e => up({ niche: e.target.value })} /></label><label>Тон<input value={c.tone} onChange={e => up({ tone: e.target.value })} /></label><label>Визуальный стиль<textarea value={c.style} onChange={e => up({ style: e.target.value })} /></label>
    <label>Запрещённые слова, через запятую<textarea value={words} onChange={e => setWords(e.target.value)} /></label>
    <div className="grid2"><label>Основной язык<select value={c.lang} onChange={e => up({ lang: e.target.value as Lang })}>{(Object.keys(LANG) as Lang[]).map(l => <option key={l} value={l}>{LANG[l]}</option>)}</select></label><label>Музыка<select value={c.music} onChange={e => up({ music: e.target.value as Channel['music'] })}><option value="tense">Напряжение</option><option value="calm">Спокойно</option><option value="drive">Драйв</option><option value="none">Без музыки</option></select></label></div>
    <label>Voice ID в ElevenLabs<input value={c.voiceId} onChange={e => up({ voiceId: e.target.value })} /></label>
    <div><h3>Чему научили ваши правки</h3>{c.lessons.length ? c.lessons.map((l, i) => <div key={l} className="row" style={{ padding: '8px 0', borderTop: '1.5px solid var(--line)', flexWrap: 'nowrap', justifyContent: 'space-between' }}><span className="small">{l}</span><button type="button" onClick={() => up({ lessons: c.lessons.filter((_, j) => j !== i) })}>Забыть</button></div>) : <p className="soft small">Пока пусто. Исправьте реплику в черновике, и агент это запомнит.</p>}</div>
    <button className="main">Сохранить</button>
  </form>;
}

function Work({ p, onEvent, onLang, say }: { p: Full; onEvent: (e: UserEvent) => Promise<boolean>; onLang: (l: Lang) => Promise<boolean>; say: (s: string) => void }) {
  const [busy, setBusy] = useState(false), idx = STEPS.findIndex(s => s[0] === p.state), can = p.state === 'DRAFT_PREVIEW' && p.status !== 'working' && !busy;
  const go = async (f: Promise<boolean>) => { setBusy(true); await f; setBusy(false); }, ev = (e: UserEvent) => go(onEvent(e));
  // Signed links change on every poll: keep the first link for a file, or the player would restart.
  const links = useRef<Record<string, string>>({}), keep = (k?: string | null, u?: string | null) => k && u ? links.current[k] ??= u : undefined;
  const final = p.state === 'READY', video = final ? keep(p.out.final, p.urls.final) : keep(p.out.draft, p.urls.draft);
  const more = p.log.length - 6, q = p.quote, post = p.script && [p.script.title, p.script.description, p.script.hashtags.map(h => '#' + h.replace(/^#/, '')).join(' ')].filter(Boolean).join('\n\n');
  return <><h1>{p.script?.title ?? p.brief.topic ?? 'Новое видео'}</h1>
    <ol className="steps">{STEPS.map(([s, t], i) => <li key={s} className={i < idx || final ? 'ok' : i === idx ? 'now' : ''}>{t}</li>)}</ol>
    <div className="cols"><div>
      <div className="log" aria-live="polite">{more > 0 && <details><summary>Раньше: {more}</summary><div className="log">{p.log.slice(0, more).map(m => <div key={m.id} className={'msg ' + m.who}>{m.text}</div>)}</div></details>}{p.log.slice(-6).map(m => <div key={m.id} className={'msg ' + m.who}>{m.text}</div>)}
        {p.status === 'working' && <div className="msg live">{p.step || 'Начинаю'}</div>}
        {p.status === 'error' && <div className="row"><button className="main" disabled={busy} onClick={() => ev({ type: 'RETRY' })}>Попробовать ещё раз</button></div>}</div>
      {p.script && p.state === 'DRAFT_PREVIEW' && <><h2>Первая фраза</h2><div className="hooks">{p.script.hooks.map((h, i) => <button key={i} disabled={!can} aria-pressed={i === p.script!.chosen} onClick={() => i !== p.script!.chosen && ev({ type: 'PICK_HOOK', index: i })}><span><b>{h.angle}</b>{h.text}</span></button>)}</div></>}
      {p.state === 'DRAFT_PREVIEW' && <h2 style={{ marginBottom: 12 }}>Сцены</h2>}
      {p.state === 'DRAFT_PREVIEW' && p.scenes.map((s, i) => <SceneRow key={s.id} s={s} i={i} pic={keep(s.visual?.key, p.urls.thumbs[i])} can={can} ev={ev} />)}
      {final && p.script && <><h2>Для публикации</h2><textarea readOnly value={post || ''} aria-label="Текст поста" style={{ margin: '12px 0' }} /><div className="row"><button onClick={() => navigator.clipboard.writeText(post || '').then(() => say('Скопировано'), () => say('Скопируйте текст вручную'))}>Скопировать</button><a className="btn" href={p.urls.dlCover}>Обложка</a><a className="btn" href={p.urls.srt}>Субтитры .srt</a></div>
        {p.script.titles.length > 0 && <p style={{ marginTop: 14 }}><b>Другие заголовки:</b> {p.script.titles.join(' / ')}</p>}
        <h2 style={{ margin: '28px 0 10px' }}>Версия на другом языке</h2><p className="soft small" style={{ marginBottom: 10 }}>Кадры и AI-клип возьмём те же. Платить нужно только за перевод и голос.</p><div className="row">{(Object.keys(LANG) as Lang[]).filter(l => l !== p.brief.lang).map(l => <button key={l} disabled={busy} onClick={() => go(onLang(l))}>{LANG[l]}</button>)}<button disabled={busy} onClick={() => ev({ type: 'REOPEN' })}>Вернуть в правку</button></div>
        {p.scenes.some(s => s.visual?.credit) && <p className="small soft" style={{ marginTop: 18 }}>Сток: {[...new Set(p.scenes.map(s => s.visual?.credit).filter(Boolean))].join(', ')}</p>}</>}
    </div>
    <aside className="view">{video ? <video key={video} src={video} controls playsInline preload="metadata" /> : <div className="hold">{p.step || 'Здесь появится черновик'}</div>}
      {final && <><a className="btn main" href={p.urls.dlFinal}>Скачать MP4</a><p className="small soft">Потрачено {usd(p.spent)}. При публикации включите отметку об ИИ-контенте.</p></>}
      {q && !final && <div className="approve"><h3>Финальный рендер</h3><dl>{q.items.map(x => <div key={x.label} style={{ display: 'contents' }}><dt>{x.label}</dt><dd>{usd(x.usd)}</dd></div>)}<dt className="sum">Итого</dt><dd className="sum">{usd(q.usd)}</dd></dl>{q.warnings.map(w => <p key={w} className="small">{w}</p>)}<button className="main" disabled={!can} onClick={() => ev({ type: 'APPROVE', hash: q.hash })}>Утверждаю, собирай</button></div>}
      {p.state === 'FINAL_RENDER' && <button disabled={busy} onClick={() => ev({ type: 'CANCEL' })}>Остановить финал</button>}
    </aside></div></>;
}

function SceneRow({ s, i, pic, can, ev }: { s: Scene; i: number; pic?: string; can: boolean; ev: (e: UserEvent) => void }) {
  const [text, setText] = useState(s.text), [prompt, setPrompt] = useState(s.prompt), [type, setType] = useState(s.type), [note, setNote] = useState('');
  useEffect(() => setText(s.text), [s.text]); useEffect(() => setPrompt(s.prompt), [s.prompt]); useEffect(() => setType(s.type), [s.type]);
  return <section className="scene" aria-label={`Сцена ${i + 1}`}>{pic && s.visual?.kind === 'video' ? <video className="pic" src={pic} muted playsInline preload="metadata" /> : pic ? <img className="pic" src={pic} alt="" /> : <div className="pic" />}
    <div><p className="small soft">{i + 1}. {TYPE[s.type]}, {s.start.toFixed(1)}–{(s.start + s.seconds).toFixed(1)} сек</p>
      <textarea value={text} maxLength={220} disabled={!can} aria-label={`Текст сцены ${i + 1}`} onChange={e => setText(e.target.value)} />
      <div className="row">{text.trim() !== s.text && <button className="main" disabled={!can || !text.trim()} onClick={() => ev({ type: 'EDIT_TEXT', sceneId: s.id, text })}>Сохранить текст</button>}<button disabled={!can} onClick={() => ev({ type: 'NEW_VISUAL', sceneId: s.id })}>Другой кадр</button></div>
      <details><summary>Ещё правки</summary><div style={{ display: 'grid', gap: 10 }}>
        <label>Что показать, лучше на английском<textarea value={prompt} maxLength={600} disabled={!can} onChange={e => setPrompt(e.target.value)} /></label>
        <div className="row"><select value={type} disabled={!can} aria-label="Тип кадра" onChange={e => setType(e.target.value as AssetType)}>{(Object.keys(TYPE) as AssetType[]).filter(t => t !== 'ai_video_hook' || i === 0).map(t => <option key={t} value={t}>{TYPE[t]}</option>)}</select><button disabled={!can} onClick={() => ev({ type: 'EDIT_VISUAL', sceneId: s.id, assetType: type, prompt })}>Заменить картинку</button></div>
        <label>Пожелание к тексту<input value={note} maxLength={300} disabled={!can} placeholder="короче и с юмором" onChange={e => setNote(e.target.value)} /></label><div className="row"><button disabled={!can} onClick={() => ev({ type: 'REWRITE', sceneId: s.id, note })}>Переписать с ИИ</button></div>
      </div></details></div></section>;
}
