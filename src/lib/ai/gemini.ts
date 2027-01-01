/**
 * Gemini, on Google's free plan only. The key stays on the server and is sent in a header, never in a URL.
 * Each free model has its own small daily limit, so the app asks one question for all three filters,
 * keeps the answer, and starts the next model when one is busy, used up or too slow.
 * Server only: never import this from a component.
 */

/** Best first. All are free of charge on Google's price page (1 January 2027). */
export const MODELS = [
  { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', thinking: 'low', seconds: 25 },
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', thinking: 'high', seconds: 30 },
  { id: 'gemini-4-helium', name: 'Gemini 4 Helium', thinking: 'low', seconds: 25 },
  { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite', thinking: 'medium', seconds: 15 },
] as const;
type Model = (typeof MODELS)[number];

export const geminiKey = (): string | null => process.env.Gemini_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || null;

export class AiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Until when a model is not asked (ms). In memory: after a restart Google's own limits still count. */
const pausedUntil = new Map<string, number>();
/** For tests only. */
export const resetModels = () => pausedUntil.clear();

/** Google's daily limits start again at midnight in California. */
export function nextReset(now: number): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  const of = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return now + (86_400 - (of('hour') % 24) * 3600 - of('minute') * 60 - of('second')) * 1000;
}

interface GoogleError { error?: { message?: string; status?: string; details?: { retryDelay?: string; violations?: { quotaId?: string }[] }[] } }
/** How long to leave a model alone after an error. */
export function pauseFor(status: number, body: GoogleError, now: number): number {
  const details = body.error?.details ?? [];
  if (status === 429) {
    if (details.some((d) => d.violations?.some((v) => /PerDay/i.test(v.quotaId ?? '')))) return nextReset(now);
    const wait = Number(details.find((d) => d.retryDelay)?.retryDelay?.replace('s', ''));
    return now + (Number.isFinite(wait) && wait > 0 ? Math.min(wait, 3600) : 60) * 1000;
  }
  // Not for this key, or gone: no use to ask it again soon.
  return now + (status === 404 || status === 403 ? 12 * 3_600_000 : status >= 500 ? 2 * 60_000 : 10 * 60_000);
}

async function askModel(model: Model, key: string, system: string, question: string, schema: object, ms: number, stop: AbortSignal): Promise<unknown> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent`, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.any([AbortSignal.timeout(ms), stop]), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: question }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: model.thinking } },
    }),
  });
  const body = (await response.json().catch(() => ({}))) as GoogleError & { candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  if (!response.ok) {
    if (response.status === 400 && /api key/i.test(body.error?.message ?? '')) throw new AiError('Google does not accept the Gemini key. Check Gemini_API_KEY in the .env file.', 401);
    pausedUntil.set(model.id, pauseFor(response.status, body, Date.now()));
    throw new AiError(`${model.id} answered ${response.status}`, response.status);
  }
  const text = body.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('') ?? '';
  return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
}

/** When a model is silent this long, the next one starts too. The first good answer wins. */
const NEXT_AFTER = 8000;
/** A model that was too slow is left alone this long, so the next question does not wait for it again. */
const SLOW_PAUSE = 10 * 60_000;

/** One good answer. `check` returns null for an answer that is no use, then the next model tries. */
export async function askGemini<T>(system: string, question: string, schema: object, check: (raw: unknown) => T | null, limitMs = 50_000): Promise<{ answer: T; model: string }> {
  const key = geminiKey();
  if (!key) throw new AiError('The AI is not connected. Add Gemini_API_KEY to the .env file and start the app again.', 503);
  const free = MODELS.filter((m) => (pausedUntil.get(m.id) ?? 0) <= Date.now());
  const stop = new AbortController();
  const errors: number[] = [];
  const silent = new Set<string>();
  let badKey = null as AiError | null;
  const hit = await new Promise<{ answer: T; model: string } | null>((resolve) => {
    let next = 0;
    let running = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const end = setTimeout(() => finish(null), limitMs);
    const finish = (value: { answer: T; model: string } | null) => {
      clearTimeout(end);
      clearTimeout(timer);
      resolve(value);
      stop.abort();
    };
    const start = () => {
      clearTimeout(timer);
      if (stop.signal.aborted) return;
      const model = free[next++];
      if (!model) return running ? undefined : finish(null);
      running++;
      silent.add(model.id);
      if (next < free.length) timer = setTimeout(start, NEXT_AFTER);
      askModel(model, key, system, question, schema, model.seconds * 1000, stop.signal).then((raw) => {
        const answer = check(raw);
        if (answer === null) throw new AiError(`${model.id} gave no useful answer`, 422);
        silent.delete(model.id);
        // The ones before it had more time and still say nothing.
        for (const m of free.slice(0, free.indexOf(model))) if (silent.has(m.id)) pausedUntil.set(m.id, Date.now() + SLOW_PAUSE);
        finish({ answer, model: model.name });
      }).catch((error: unknown) => {
        running--;
        silent.delete(model.id);
        if (stop.signal.aborted) return;
        if (error instanceof Error && error.name === 'TimeoutError') pausedUntil.set(model.id, Date.now() + SLOW_PAUSE);
        if (error instanceof AiError && error.status === 401) {
          badKey = error;
          return finish(null);
        }
        // Only the status: the request itself is never written to the log.
        console.error('Gemini:', error instanceof AiError ? error.message : `${model.id} ${error instanceof Error ? error.name : 'failed'}`);
        errors.push(error instanceof AiError ? error.status : 504);
        start();
      });
    };
    start();
  });
  if (hit) return hit;
  if (badKey) throw badKey;
  if (errors.every((e) => e === 429)) {
    const waits = MODELS.map((m) => (pausedUntil.get(m.id) ?? 0) - Date.now()).filter((w) => w > 0);
    if (waits.length === MODELS.length) {
      const minutes = Math.max(1, Math.ceil(Math.min(...waits) / 60_000));
      if (minutes > 90) throw new AiError(`The free AI questions of today are used up. They come back in about ${Math.round(minutes / 60)} hours.`, 429);
      throw new AiError(`The free AI is busy. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, 429);
    }
  }
  throw new AiError('The AI did not answer. Google’s free models are busy. Try again in a minute.', 502);
}
