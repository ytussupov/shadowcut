'use client';
import { useState } from 'react';
export default function Login() {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  return <main className="gate"><h1>ShadowCut</h1><p>Контент без лица, аудитория без границ.</p>
    <form onSubmit={async e => { e.preventDefault(); setBusy(true); setErr(''); const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: new FormData(e.currentTarget).get('password') }) }).catch(() => null); if (r?.ok) location.reload(); else { setErr((await r?.json().catch(() => null))?.error ?? 'Нет связи с сервером'); setBusy(false); } }}>
      <label>Пароль<input type="password" name="password" autoComplete="current-password" required autoFocus /></label><button className="main" disabled={busy}>{busy ? 'Проверяю…' : 'Войти'}</button>{err && <p className="err" role="alert">{err}</p>}
    </form></main>;
}
