import { connection } from 'next/server';
import { errorResponse } from '@/lib/http';
import { keyOf } from '@/lib/ai/ask';
import { AiError, askGemini, geminiKey } from '@/lib/ai/gemini';
import { checkAnswer } from '@/lib/ai/guard';
import { SCHEMA, SYSTEM, numberFacts, questionFor } from '@/lib/ai/prompt';
import { readAsk } from '@/lib/ai/readAsk';
import { cached } from '@/lib/weather/budget';
import type { AiAnswer } from '@/types/ai';

/** Several free models may have to be tried. */
export const maxDuration = 60;

/** GET /api/ai → is Gemini connected? Never sends the key. */
export async function GET() {
  await connection();
  return Response.json({ connected: geminiKey() !== null });
}

/** POST /api/ai  body: AiAsk → one checked answer for all three filters. The same question is only asked once in six hours. */
export async function POST(request: Request) {
  const ask = readAsk(await request.json().catch(() => null));
  if (!ask) return errorResponse(400, 'Type the pickup and the delivery with their states first.');
  const key = keyOf(ask);
  try {
    const answer = await cached<AiAnswer>(`ai:${key}`, 360, async () => {
      const facts = numberFacts(ask);
      const { answer: checked, model } = await askGemini(SYSTEM, questionFor(ask, facts), SCHEMA, (raw) => checkAnswer(raw, ask, facts));
      return { key, at: new Date().toISOString(), model, ...checked };
    });
    return Response.json({ answer });
  } catch (error) {
    if (error instanceof AiError) return errorResponse(error.status === 401 ? 502 : error.status, error.message);
    console.error('AI failed:', error instanceof Error ? error.message : 'unknown error');
    return errorResponse(502, 'The AI did not answer. Try again in a minute.');
  }
}
