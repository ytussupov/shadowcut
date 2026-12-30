import { missingSetup } from '@/lib/config';
import { signedIn } from '@/lib/server';
import Login from './login';
import Studio from './studio';

export const dynamic = 'force-dynamic';
const WHAT: Record<string, string> = { APP_PASSWORD: 'пароль для входа, придумайте длинный', SUPABASE_URL: 'появится сам, если подключить Supabase во вкладке Storage', SUPABASE_SERVICE_ROLE_KEY: 'тоже появится сам вместе с Supabase' };

export default async function Page() {
  const miss = missingSetup();
  if (miss.length) return <main className="gate"><h1>Сайт работает, осталась настройка</h1><p>В Vercel не хватает этих переменных: Settings → Environment Variables. Добавьте их и сделайте Redeploy.</p><ul>{miss.map(k => <li key={k}><code>{k}</code><br />{WHAT[k]}</li>)}</ul></main>;
  return await signedIn() ? <Studio /> : <Login />;
}
