import { NextResponse } from 'next/server';
import { aiUserId, guardAiRequest } from '../../../src/ai/guard';
import { aiClient, generateTextWithFallback, isTransientGeminiError } from '../../../src/ai/callGemini';
import {
  INTERVIEW_TURN_DAILY_LIMIT,
  TOTAL_QUESTIONS,
  buildHelpPrompt,
  buildNextPrompt,
  buildReportPrompt,
  clip,
  summarizeScores,
  type CandidateInfo,
  type JobInfo,
  type Module,
  type Turn,
} from '../../../src/ai/interviewSim';
import { errMsg } from '../../../src/utils/errors';
import { asArray, asRaw } from '../../../src/utils/raw';

function corsHeaders(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get('origin');
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}

const MODEL = 'gemini-3.6-flash';

// Simulador de entrevistas H-2B. Modos:
//   next    -> siguiente pregunta de una entrevista adaptativa (sin feedback durante la práctica)
//   help    -> ayuda puntual cuando la persona pausa la práctica
//   report  -> informe final con puntuación calculada por el código
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const headers = corsHeaders(origin);

  try {
    const body = await request.json();
    const mode: string = typeof body.mode === 'string' ? body.mode : '';
    // Una entrevista completa son unas 12 llamadas: tiene su propio tope y no gasta la cuota general
    const blocked = await guardAiRequest(request, headers, { bucket: 'interview_turn', limit: INTERVIEW_TURN_DAILY_LIMIT });
    if (blocked) return blocked;
    if (mode !== 'next' && mode !== 'help' && mode !== 'report') {
      return NextResponse.json({ error: 'Modo no reconocido. Actualiza la página.' }, { status: 400, headers });
    }

    const ai = aiClient();
    if (!ai) {
      console.error('ERROR: no hay ANTHROPIC_API_KEY ni GEMINI_API_KEY');
      return NextResponse.json({ error: 'El asistente no está disponible ahora. Intenta más tarde.' }, { status: 500, headers });
    }

    const ask = async (prompt: string) => {
      const text = await generateTextWithFallback(ai, {
        model: MODEL,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { responseMimeType: 'application/json' },
      }, { feature: 'simulador', userId: aiUserId(request) });
      return JSON.parse(text || '{}');
    };

    const simModule: Module = body.module === 'consular' ? 'consular' : 'employer';
    const c = body.candidate && typeof body.candidate === 'object' ? body.candidate : {};
    const candidate: CandidateInfo = {
      role: clip(c.role, 120),
      industry: clip(c.industry, 120),
      englishLevel: clip(c.englishLevel, 60),
      cvText: clip(c.cvText, 3500),
    };
    const j = body.job && typeof body.job === 'object' ? body.job : null;
    const job: JobInfo | null = j && clip(j.title, 120) ? { title: clip(j.title, 120), company: clip(j.company, 120), duties: clip(j.duties, 1800) } : null;
    const turns: Turn[] = asArray(body.turns)
      .map((item) => {
        const t = asRaw(item);
        return { q: clip(t.q, 400), a: clip(t.a, 1200) };
      })
      .filter((t: Turn) => t.q)
      .slice(0, 16);

    if (mode === 'next') {
      const parsed = await ask(buildNextPrompt({ module: simModule, candidate, turns, job }));
      const questionEn = clip(parsed.question_en, 500);
      if (!questionEn) return NextResponse.json({ errorCode: 'GENERIC', error: 'No se pudo preparar la siguiente pregunta. Intenta de nuevo.' }, { status: 502, headers });
      return NextResponse.json(
        {
          question_en: questionEn,
          question_es: clip(parsed.question_es, 500),
          level: [1, 2, 3].includes(Number(parsed.level)) ? Number(parsed.level) : 1,
          is_follow_up: parsed.is_follow_up === true,
          ask_english: parsed.ask_english === true,
          total: TOTAL_QUESTIONS,
        },
        { status: 200, headers }
      );
    }

    if (mode === 'help') {
      const questionEn = clip(body.questionEn, 500);
      if (!questionEn) return NextResponse.json({ error: 'Falta la pregunta.' }, { status: 400, headers });
      const parsed = await ask(buildHelpPrompt({ module: simModule, candidate, questionEn, job }));
      return NextResponse.json(
        {
          meaning_es: clip(parsed.meaning_es, 600),
          structure_es: Array.isArray(parsed.structure_es) ? parsed.structure_es.map((s: unknown) => clip(s, 240)).filter(Boolean).slice(0, 4) : [],
          vocabulary: Array.isArray(parsed.vocabulary) ? parsed.vocabulary.map((s: unknown) => clip(s, 160)).filter(Boolean).slice(0, 6) : [],
        },
        { status: 200, headers }
      );
    }

    // report
    if (turns.length < 1 || turns.every((t) => !t.a)) {
      return NextResponse.json({ error: 'Responde al menos una pregunta para recibir el informe.' }, { status: 400, headers });
    }
    const hasDocs = candidate.cvText.length >= 30;
    const parsed = await ask(buildReportPrompt({ module: simModule, candidate, turns, hasDocs, job }));
    const list = (v: unknown, n: number, len = 400) => (Array.isArray(v) ? v.map((s) => clip(s, len)).filter(Boolean).slice(0, n) : []);
    const report = {
      module: simModule,
      level_reached: [1, 2, 3].includes(Number(parsed.level_reached)) ? Number(parsed.level_reached) : 1,
      score: summarizeScores(parsed.scores, hasDocs),
      strengths_es: list(parsed.strengths_es, 4),
      improve: asArray(parsed.improve).slice(0, 5).map(asRaw).map((i) => ({
        question_en: clip(i.question_en, 500),
        question_es: clip(i.question_es, 500),
        original: clip(i.original, 1200),
        mejorar_es: clip(i.mejorar_es, 600),
        improved_en: clip(i.improved_en, 1200),
        improved_es: clip(i.improved_es, 1200),
        consejo_es: clip(i.consejo_es, 400),
      })),
      english_errors_es: list(parsed.english_errors_es, 5),
      not_understood_es: list(parsed.not_understood_es, 6),
      inconsistencias_es: hasDocs ? list(parsed.inconsistencias_es, 5) : [],
      priorities_es: list(parsed.priorities_es, 3),
      plan_es: list(parsed.plan_es, 5),
      practice_questions: asArray(parsed.practice_questions)
        .slice(0, 5)
        .map(asRaw)
        .map((q) => ({ en: clip(q.en, 400), es: clip(q.es, 400) }))
        .filter((q: { en: string }) => q.en),
      encaje_tiene_es: job ? list(parsed.encaje_tiene_es, 6) : [],
      encaje_falta_es: job ? list(parsed.encaje_falta_es, 6) : [],
      job_title: job?.title || '',
      closing_es: clip(parsed.closing_es, 700),
      has_docs: hasDocs,
    };
    return NextResponse.json(report, { status: 200, headers });
  } catch (err) {
    console.error('Error en simulador de entrevista con Gemini:', err);
    const msg = errMsg(err) || '';

    if (isTransientGeminiError(msg)) {
      return NextResponse.json(
        { errorCode: 'RATE_LIMIT', error: 'Hemos recibido mucho tráfico en este momento. Intenta de nuevo en unos minutos.' },
        { status: 429, headers }
      );
    }
    return NextResponse.json({ errorCode: 'GENERIC', error: 'No se pudo procesar la entrevista. Intenta de nuevo.' }, { status: 500, headers });
  }
}
