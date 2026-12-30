const env = (k: string) => process.env[k]?.trim() || '';
const num = (k: string, d: number) => { const n = Number(env(k)); return env(k) && Number.isFinite(n) && n >= 0 ? n : d; };

/** Hook clip models on fal. Prices: fal.ai model pages, checked December 2026. Re-check before raising the budget. */
export const HOOK_MODELS = {
  // Cheapest, but only 16:9 and at least 6 s: the page crops the middle to 9:16.
  ltx2: { id: 'fal-ai/ltx-2/image-to-video/fast', usdPerSec: 0.04, seconds: 6, landscape: true, input: { resolution: '1080p' } },
  // Native vertical, more than twice the price.
  ltx25: { id: 'lightricks/ltx-2.5/image-to-video/fast', usdPerSec: 0.09, seconds: 6, landscape: false, input: { resolution: '720p', aspect_ratio: '9:16' } },
} as const;

export const cfg = {
  get password() { return env('APP_PASSWORD'); },
  get cronSecret() { return env('CRON_SECRET'); },
  get onVercel() { return !!env('VERCEL'); },
  get supabaseUrl() { return env('SUPABASE_URL') || env('NEXT_PUBLIC_SUPABASE_URL'); },
  get supabaseKey() { return env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY'); }, // the second name comes from the Vercel integration
  get anthropicKey() { return env('ANTHROPIC_API_KEY'); },
  get llmModel() { return env('LLM_MODEL') || 'claude-haiku-5-5'; },
  get falKey() { return env('FAL_KEY'); },
  get pexelsKey() { return env('PEXELS_API_KEY'); },
  get elevenKey() { return env('ELEVENLABS_API_KEY'); },
  get elevenVoice() { return env('ELEVENLABS_VOICE_ID'); },
  get elevenModel() { return env('ELEVENLABS_MODEL') || 'eleven_v3'; },
  get telegramToken() { return env('TELEGRAM_BOT_TOKEN'); },
  get telegramOwner() { return env('TELEGRAM_OWNER_ID'); },
  get webSearch() { return env('WEB_SEARCH') === '1'; },
  get timezone() { return env('TIMEZONE') || 'Asia/Almaty'; },
  get agentName() { return env('AGENT_NAME') || 'Кат'; },
  get hook() { return env('HOOK_MODEL') === 'ltx25' ? HOOK_MODELS.ltx25 : HOOK_MODELS.ltx2; },
  get monthly() { return num('MONTHLY_BUDGET_USD', 14); },
  get perVideo() { return num('PER_VIDEO_MAX_USD', 0.8); },
};

export const PRICE = {
  search: 0.01, // Claude web search, per query
  image: 0.003, // FLUX.1 [schnell], per megapixel, rounded up
  ttsPer1k: 0.08, // ElevenLabs API, upper rate per 1,000 characters
  llmIn: 0.1 / 1e6, llmOut: 0.5 / 1e6, // claude-haiku-5-5, prompts up to 100k tokens
};
if (env('LLM_PRICE_IN')) PRICE.llmIn = num('LLM_PRICE_IN', 0.1) / 1e6;
if (env('LLM_PRICE_OUT')) PRICE.llmOut = num('LLM_PRICE_OUT', 0.5) / 1e6;

/** What must be set before the deployed app will run at all. */
export const missingSetup = () => cfg.onVercel
  ? ([['APP_PASSWORD', cfg.password], ['SUPABASE_URL', cfg.supabaseUrl], ['SUPABASE_SERVICE_ROLE_KEY', cfg.supabaseKey]] as const).filter(([, v]) => !v).map(([k]) => k)
  : [];
