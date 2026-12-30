import { z } from 'zod';
import { cfg, PRICE } from '../config.ts';
import { book, hash } from '../cost.ts';
import { store } from '../store.ts';
import { call } from './http.ts';

/** One structured call. The answer is forced through a tool schema and checked again with zod. */
export async function askJson<T extends z.ZodType>(o: { projectId: string; label: string; system: string; user: string; schema: T; check?: (v: z.infer<T>) => string | null }): Promise<z.infer<T>> {
  const { $schema: _, ...input_schema } = z.toJSONSchema(o.schema) as Record<string, unknown>;
  const messages: { role: 'user' | 'assistant'; content: string }[] = [{ role: 'user', content: o.user }];
  let why = '';
  for (let i = 0; i < 3; i++) {
    const key = `llm/${hash(o.projectId, o.label, Date.now(), i)}`, cap = 4000;
    await book(o.projectId, key, o.label, (o.system.length + o.user.length) / 2 * PRICE.llmIn + cap * PRICE.llmOut);
    const r = await (await call('https://api.anthropic.com/v1/messages', {
      name: 'Claude API', method: 'POST', timeout: 90_000, retries: 2,
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.anthropicKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: cfg.llmModel, max_tokens: cap, system: o.system, messages, tools: [{ name: 'result', description: 'Return the finished result', input_schema }], tool_choice: { type: 'tool', name: 'result' } }),
    })).json() as { content: { type: string; input?: unknown }[]; usage: { input_tokens: number; output_tokens: number } };
    await store().setSpend(key, { status: 'done', usd: r.usage.input_tokens * PRICE.llmIn + r.usage.output_tokens * PRICE.llmOut });
    const out = o.schema.safeParse(r.content.find(c => c.type === 'tool_use')?.input);
    why = out.success ? o.check?.(out.data) ?? '' : out.error.issues.slice(0, 4).map(x => x.path.join('.') + ': ' + x.message).join('; ');
    if (out.success && !why) return out.data;
    messages[0].content = `${o.user}\n\nПрошлый ответ не подошёл: ${why}. Исправь это.`;
  }
  throw new Error('ИИ трижды вернул неподходящий ответ: ' + why);
}
