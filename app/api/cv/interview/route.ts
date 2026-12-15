import { NextResponse } from 'next/server';
import { aiUserId, guardAiRequest, CV_TURN_DAILY_LIMIT } from '../../../../src/ai/guard';
import { aiClient, generateTextWithFallback, isTransientGeminiError } from '../../../../src/ai/callGemini';
import { buildInterviewPrompt, type InterviewTurn } from '../../../../src/ai/cv/prompts';
import { computeGaps, MAX_EXPERIENCES, mergeProfileDetailed, sanitizeProfile } from '../../../../src/ai/cv/profile';
import { asArray, asRaw, type Raw } from '../../../../src/utils/raw';
import { errMsg } from '../../../../src/utils/errors';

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

const DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const MAX_DOC_BASE64 = 4_000_000; // ~3 MB de archivo; Vercel acepta cuerpos de hasta ~4.5 MB

// Un turno de la entrevista del CV: recibe el perfil acumulado y la conversación reciente,
// extrae lo nuevo que dijo el usuario (o de su CV subido) y responde con la siguiente pregunta.
const EXPERIENCE_TIME_GIVE_UP_TURNS = 6;

// Qué falta y si ya se puede generar el CV lo decide el código (computeGaps), no el modelo.
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const headers = corsHeaders(origin);

  try {
    const blocked = await guardAiRequest(request, headers, { bucket: 'cv_turn', limit: CV_TURN_DAILY_LIMIT });
    if (blocked) return blocked;

    const body = await request.json();
    const profile = sanitizeProfile(body.profile);
    const turns: InterviewTurn[] = asArray(body.turns)
      .map(asRaw)
      .flatMap((t): InterviewTurn[] =>
        (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' ? [{ role: t.role, text: t.text.slice(0, 3000) }] : []
      )
      .slice(-14);
    const pastedCv: string = typeof body.pastedCv === 'string' ? body.pastedCv.trim() : '';
    const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const job =
      body.job && typeof body.job === 'object'
        ? { title: clip(body.job.title, 120), employer_name: clip(body.job.employer_name, 120), job_duties: clip(body.job.job_duties, 1500) }
        : null;
    const doc = body.document;

    let documentPart: { inlineData: { mimeType: string; data: string } } | null = null;
    if (doc) {
      const data = typeof doc.base64 === 'string' ? doc.base64.replace(/^data:[^;]+;base64,/, '') : '';
      if (!DOC_TYPES.includes(doc.mediaType) || !data) {
        return NextResponse.json({ error: 'Sube tu archivo como PDF o como foto (JPG, PNG o WebP). Los de Word se leen en tu navegador.' }, { status: 400, headers });
      }
      if (data.length > MAX_DOC_BASE64) {
        return NextResponse.json({ error: 'El archivo pesa más de 3 MB. Sube uno más liviano.' }, { status: 413, headers });
      }
      documentPart = { inlineData: { mimeType: doc.mediaType, data } };
    }

    const ai = aiClient();
    if (!ai) {
      console.error('ERROR: no hay ANTHROPIC_API_KEY ni GEMINI_API_KEY');
      return NextResponse.json({ error: 'El asistente no está disponible ahora. Intenta más tarde.' }, { status: 500, headers });
    }

    const prompt = buildInterviewPrompt({
      profile,
      gaps: computeGaps(profile),
      turns,
      pastedCv,
      hasDocument: !!documentPart,
      isFirstTurn: turns.length === 0 && !pastedCv && !documentPart,
      midChatAttachment: turns.length > 0 && (!!pastedCv || !!documentPart),
      job,
    });

    const text = await generateTextWithFallback(ai, {
      model: 'gemini-3.6-flash',
      contents: [{ role: 'user', parts: [{ text: prompt }, ...(documentPart ? [documentPart] : [])] }],
      config: { responseMimeType: 'application/json' },
    }, { feature: 'cv_entrevista', userId: aiUserId(request) });

    let parsed: Raw;
    try {
      parsed = asRaw(JSON.parse(text || '{}'));
    } catch {
      console.error('Entrevista CV: el modelo no devolvió JSON válido:', text.slice(0, 200));
      return NextResponse.json({ errorCode: 'GENERIC', error: 'No se pudo procesar tu respuesta. Intenta de nuevo.' }, { status: 502, headers });
    }

    const updates = asRaw(parsed.profile_updates);
    // El modelo avisa qué datos de la lista ya quedaron contestados o rechazados; solo se aceptan claves de datos opcionales
    const OPTIONAL_KEYS = ['route', 'phone', 'teams', 'experience_time', 'city', 'tools', 'autonomy', 'availability', 'passport'];
    const closedNow = asArray(parsed.closed_gap_keys).filter((k): k is string => typeof k === 'string' && OPTIONAL_KEYS.includes(k));
    const userTurns = turns.filter((t) => t.role === 'user').length;
    // El tiempo de la experiencia se pregunta una vez. Si tras varias respuestas la persona no lo recuerda, deja de bloquear el CV
    // (sale sin fechas en esa experiencia) aunque el modelo olvide marcarlo como cerrado.
    const staleTime = userTurns >= EXPERIENCE_TIME_GIVE_UP_TURNS ? ['experience_time'] : [];
    const { profile: merged, overflow } = mergeProfileDetailed(profile, {
      ...updates,
      remove_experience_ids: parsed.remove_experience_ids,
      replace_lists: parsed.replace_lists,
      route: parsed.route || updates.route,
      closed: [...asArray(updates.closed), ...closedNow, ...staleTime],
    });
    const gaps = computeGaps(merged);
    // El botón de generar el CV solo se activa cuando el asistente ya cerró la entrevista: sin datos críticos faltantes,
    // al menos una respuesta de la persona, y (el asistente dice que terminó, no quedan preguntas importantes o ya van 8 respuestas)
    const noCritical = !gaps.some((g) => g.level === 'critical');
    const noImportant = !gaps.some((g) => g.level === 'important');
    const ready = noCritical && userTurns >= 1 && (parsed.done === true || noImportant || userTurns >= 8);
    let reply = typeof parsed.reply_es === 'string' ? parsed.reply_es.trim().slice(0, 1200) : '';
    // Una experiencia nueva no entró por el tope: lo dice el código (el modelo creería que sí la guardó)
    if (overflow.length) {
      const list = merged.experiences.map((e, i) => `${i + 1}. ${[e.title, e.company].filter(Boolean).join(' en ')}${e.dates ? ` (${e.dates})` : ''}`).join('\n');
      reply =
        `Aún no agregué ${overflow.map((o) => `"${o}"`).join(' y ')}: tu CV ya tiene ${MAX_EXPERIENCES} experiencias, ` +
        `que es lo recomendado para que no pase de 2 hojas. Estas son las que tengo:\n${list}\n\n` +
        `¿Cuál quieres sacar para poner la nueva? Si prefieres dejarlas como están, dime "dejarlas".`;
    }

    return NextResponse.json(
      {
        reply_es: reply || 'Cuéntame un poco más sobre tu experiencia.',
        profile: merged,
        gaps,
        ready,
      },
      { status: 200, headers }
    );
  } catch (err) {
    console.error('Error en la entrevista del CV:', err);
    if (isTransientGeminiError(errMsg(err) || '')) {
      return NextResponse.json(
        { errorCode: 'RATE_LIMIT', error: 'Hemos recibido mucho tráfico en este momento. Intenta de nuevo en unos minutos.' },
        { status: 429, headers }
      );
    }
    return NextResponse.json({ errorCode: 'GENERIC', error: 'No se pudo procesar tu respuesta. Intenta de nuevo.' }, { status: 500, headers });
  }
}
