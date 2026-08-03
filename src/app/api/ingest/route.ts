import { NextResponse } from 'next/server';
// ── Gemini API (OpenAI Compatible) ──────────────────────────────────────────
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const AI_MODEL = 'gemini-2.5-flash';

// ── Caché del token de Marfeel (válido 48h, lo renovamos a las 47h) ─────────
let marfeelToken: string | null = null;
let marfeelTokenExpiry = 0;
let marfeelSiteId = 2383;

async function getMarfeelToken(): Promise<string> {
  if (marfeelToken && Date.now() < marfeelTokenExpiry) {
    return marfeelToken;
  }
  const res = await fetch('https://api.newsroom.bi/api/user/signin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.email_marfeel || process.env.EMAIL_MARFEEL,
      password: process.env.pass || process.env.MARFEEL_PASSWORD,
    }),
  });
  if (!res.ok) throw new Error('Fallo al autenticar en Marfeel');
  const data = await res.json();
  if (!data.token) throw new Error('Las credenciales de Marfeel son incorrectas.');
  marfeelToken = data.token;
  marfeelSiteId = data.siteId || 2383;
  marfeelTokenExpiry = Date.now() + 47 * 60 * 60 * 1000; // 47h
  return marfeelToken as string;
}

// ── Caché del resultado final (5 minutos) ────────────────────────────────────
interface CachedResult {
  data: object;
  expiresAt: number;
}
let resultCache: CachedResult | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 min

// ── Procesamiento en batches para no saturar la API de HF ────────────────────
async function processBatch<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchResults = await Promise.all(batch.map(fn));
    results.push(...batchResults);
  }
  return results;
}

// ── Prompt del sistema ────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `Tu tarea es analizar textos periodísticos. Clasifícalos según las 'User Needs' de smartocto.
Responde ÚNICAMENTE en formato JSON válido con la siguiente estructura:
{
  "categoria": "Saber" | "Entender" | "Sentir" | "Hacer",
  "justificacion": "Breve explicación de máximo 15 palabras",
  "confianza": <número flotante de 0.0 a 1.0 indicando tu nivel de certeza>
}

Definiciones de las categorías:
- Saber (Update me): Enfoque en hechos rápidos y actualidad.
- Entender (Educate me): Enfoque en contexto, análisis y el 'por qué' de las cosas.
- Sentir (Divert/Inspire me): Enfoque en historias humanas, emoción y entretenimiento.
- Hacer (Help me): Enfoque en utilidad, servicios, consejos operacionales y guías prácticas.`;

// ── Handler GET ───────────────────────────────────────────────────────────────
export async function GET() {
  try {
    // Devolver resultado cacheado si sigue vigente
    if (resultCache && Date.now() < resultCache.expiresAt) {
      return NextResponse.json(resultCache.data);
    }

    if (!GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'Falta configurar GEMINI_API_KEY en las variables de entorno.' },
        { status: 500 }
      );
    }

    // 1. Token de Marfeel (cacheado)
    const token = await getMarfeelToken();

    // 2. Obtener artículos desde Marfeel
    const marfeelPayload = {
      dates: { period: 'preset', preset: 'today' },
      filters: [
        { filter: 'publishDate', op: 'eq', value: ['today'] },
        { filter: 'contentByAge', op: 'neq', value: [0] },
        { filter: 'title', op: 'nlike', value: ['números de oro'] },
      ],
      groupBy: ['title', 'url', 'author'],
      metrics: ['cumulativeRFV'],
      order: { metric: 'cumulativeRFV', sort: 'DESC' },
      granularity: 'none',
      discardOld: false,
      from: 0,
      limit: 20,
    };

    const marfeelRes = await fetch(
      `https://api.newsroom.bi/api/dashboard/query?siteId=${marfeelSiteId}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(marfeelPayload),
      }
    );

    if (!marfeelRes.ok) {
      const errorText = await marfeelRes.text();
      console.error('Marfeel Error:', errorText);
      // Si es rate limit y tenemos caché vieja, la devolvemos igual
      if (resultCache) return NextResponse.json(resultCache.data);
      return NextResponse.json(
        { error: `Marfeel API Error (${marfeelRes.status}): ${errorText}` },
        { status: 500 }
      );
    }

    const marfeelData = await marfeelRes.json();

    let rows: any[] = [];
    if (Array.isArray(marfeelData) && marfeelData[0]?.actualData?.values) {
      rows = marfeelData[0].actualData.values;
    } else if (marfeelData?.rows) {
      rows = marfeelData.rows;
    }

    const itemsToProcess = rows.map((row: any) => {
      let title = 'Sin Título';
      let url = '';
      if (row.items && Array.isArray(row.items)) {
        const titleObj = row.items.find((i: any) => i.type === 'title');
        const urlObj = row.items.find((i: any) => i.type === 'url');
        if (titleObj) title = titleObj.value;
        if (urlObj) url = urlObj.value;
      } else {
        title = row.title || row[0] || 'Sin Título';
        url = row.url || row[1] || '';
      }
      return { title, link: url, id: url || title };
    });

    if (itemsToProcess.length === 0) {
      return NextResponse.json({ error: 'No se encontraron artículos en Marfeel' }, { status: 404 });
    }

    // 3. Clasificar con Gemini en batches de 5
    const analyzedItems = await processBatch(itemsToProcess, 5, async (item) => {
      const prompt = `Analiza la siguiente noticia y determina su categoría de necesidad de usuario.\n\nTítulo: ${item.title}`;
      try {
        const response = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${GEMINI_API_KEY}`
          },
          body: JSON.stringify({
            model: AI_MODEL,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: prompt },
            ],
            temperature: 0.1,
            max_tokens: 1000,
          })
        });

        if (!response.ok) {
          const errText = await response.text();
          throw new Error(`Gemini API error (${response.status}): ${errText}`);
        }

        const data = await response.json();
        let responseText = data.choices?.[0]?.message?.content || '{}';
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) responseText = jsonMatch[0];
        const analysis = JSON.parse(responseText);

        return {
          id: item.id,
          title: item.title,
          link: item.link,
          pubDate: new Date().toISOString(),
          category: analysis.categoria,
          justificacion: analysis.justificacion,
          confidence: analysis.confianza,
        };
      } catch (err) {
        console.error('Error in Gemini analysis:', err);
        return {
          id: item.id,
          title: item.title,
          link: item.link,
          pubDate: new Date().toISOString(),
          category: 'Error',
          justificacion: 'Fallo al analizar con Gemini',
          confidence: 0,
        };
      }
    });

    const responseData = {
      feedTitle: 'Marfeel Top Articles',
      feedDescription: 'Artículos obtenidos desde Marfeel Compass API',
      lastUpdated: new Date().toISOString(),
      items: analyzedItems,
    };

    // Guardar en caché
    resultCache = { data: responseData, expiresAt: Date.now() + CACHE_TTL_MS };

    return NextResponse.json(responseData);
  } catch (error: any) {
    console.error('API Error:', error);
    // Si tenemos caché vieja ante cualquier fallo, la devolvemos
    if (resultCache) return NextResponse.json(resultCache.data);
    return NextResponse.json({ error: error.message || 'Error interno del servidor' }, { status: 500 });
  }
}
