import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

// ── Rutas y persistencia en disco de caché ────────────────────────────────────
const CACHE_DIR = path.join(process.cwd(), 'data');
const CACHE_FILE = path.join(CACHE_DIR, 'last-analysis.json');

function getSavedAnalysis(): any | null {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const dataStr = fs.readFileSync(CACHE_FILE, 'utf-8');
      return JSON.parse(dataStr);
    }
  } catch (err) {
    console.error('Error reading cache file:', err);
  }
  return null;
}

function saveAnalysis(data: any): void {
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
    fs.writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error saving cache file:', err);
  }
}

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

// (processBatch removido para realizar clasificación por lote en una única llamada)

// ── Prompt del sistema ────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `Tu tarea es analizar una lista de artículos periodísticos y clasificar cada uno de ellos según las 'User Needs' de smartocto.
Recibirás un arreglo JSON de objetos con "id", "title" y opcionalmente "content" (que contiene el contenido o los primeros párrafos de la nota).
Debes basar tu clasificación principalmente en el contenido ("content") del artículo cuando esté disponible, ya que el título por sí solo puede ser insuficiente o engañoso. Usa el título ("title") como contexto de soporte.
Debes responder ÚNICAMENTE con un objeto JSON que contenga un arreglo en la propiedad "articulos" con la siguiente estructura:
{
  "articulos": [
    {
      "id": "<id del artículo>",
      "categoria": "Saber" | "Entender" | "Sentir" | "Hacer",
      "justificacion": "Breve explicación de máximo 15 palabras",
      "confianza": <número flotante de 0.0 a 1.0>
    },
    ...
  ]
}

Definiciones de las categorías:
- Saber (Update me): Enfoque en hechos rápidos y actualidad.
- Entender (Educate me): Enfoque en contexto, análisis y el 'por qué' de las cosas.
- Sentir (Divert/Inspire me): Enfoque en historias humanas, emoción y entretenimiento.
- Hacer (Help me): Enfoque en utilidad, servicios, consejos operacionales y guías prácticas.`;

// ── Helpers para Parseo de RSS y Limpieza de HTML ─────────────────────────────
interface RssItem {
  link: string;
  content: string;
}

function parseRss(xml: string): RssItem[] {
  const items: RssItem[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const itemContent = match[1];
    
    const linkMatch = itemContent.match(/<link>([\s\S]*?)<\/link>/);
    let link = linkMatch ? linkMatch[1].trim() : '';
    if (link.startsWith('<![CDATA[')) {
      link = link.substring(9, link.length - 3).trim();
    }
    
    const contentMatch = itemContent.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/);
    let content = contentMatch ? contentMatch[1].trim() : '';
    if (content.startsWith('<![CDATA[')) {
      content = content.substring(9, content.length - 3).trim();
    }
    
    if (link) {
      items.push({ link, content });
    }
  }
  return items;
}

function cleanHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '') // Eliminar scripts
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')   // Eliminar estilos
    .replace(/<[^>]*>/g, ' ')                                           // Eliminar todas las etiquetas HTML
    .replace(/\s+/g, ' ')                                               // Normalizar espacios en blanco
    .trim();
}

function getCleanUrlKey(url: string): string {
  if (!url) return '';
  return url
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .split('?')[0]
    .replace(/\/$/, '');
}

// ── Handler GET ───────────────────────────────────────────────────────────────
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const refresh = searchParams.get('refresh') === 'true';

    // Si NO se pide actualizar, intentar servir desde caché (memoria o disco)
    if (!refresh) {
      // 1. Intentar caché en memoria
      if (resultCache && Date.now() < resultCache.expiresAt) {
        return NextResponse.json(resultCache.data);
      }
      
      // 2. Intentar caché en disco
      const savedData = getSavedAnalysis();
      if (savedData) {
        // Cargar en memoria para optimizar accesos rápidos posteriores
        resultCache = { data: savedData, expiresAt: Date.now() + CACHE_TTL_MS };
        return NextResponse.json(savedData);
      }

      // Si no hay datos guardados, respondemos de inmediato indicando que no hay análisis previo.
      // De esta forma el usuario no se congela por 24 segundos en el primer inicio de sesión.
      return NextResponse.json({
        feedTitle: 'Marfeel Top Articles',
        feedDescription: 'Artículos obtenidos desde Marfeel Compass API',
        lastUpdated: null,
        items: []
      });
    }


    if (!GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'Falta configurar GEMINI_API_KEY en las variables de entorno.' },
        { status: 500 }
      );
    }

    // 1. Token de Marfeel (cacheado)
    const token = await getMarfeelToken();

    // 2. Obtener artículos desde Marfeel y RSS de La Gaceta en paralelo
    const marfeelPayload = {
      dates: { period: 'preset', preset: 'today' },
      filters: [
        { filter: 'publishDate', op: 'eq', value: ['today'] },
        { filter: 'contentByAge', op: 'neq', value: [0] },
        { filter: 'title', op: 'nlike', value: ['números de oro'] },
      ],
      groupBy: ['title', 'url', 'author'],
      metrics: ['cumulativeRFV', 'pageViewsTotal'],
      order: { metric: 'cumulativeRFV', sort: 'DESC' },
      granularity: 'none',
      discardOld: false,
      from: 0,
      limit: 20,
    };

    const [marfeelRes, rssRes] = await Promise.all([
      fetch(
        `https://api.newsroom.bi/api/dashboard/query?siteId=${marfeelSiteId}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(marfeelPayload),
        }
      ),
      fetch('https://www.lagaceta.com.ar/rss/ultimas_noticias/urrwoy7ojl15rk9fm08zal7uu5fjemi').catch(err => {
        console.error('Error fetching RSS:', err);
        return null;
      })
    ]);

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

    let rssItems: RssItem[] = [];
    if (rssRes && rssRes.ok) {
      try {
        const xmlText = await rssRes.text();
        rssItems = parseRss(xmlText);
      } catch (rssErr) {
        console.error('Error parsing RSS XML:', rssErr);
      }
    }

    // Indexar contenido del RSS por URL limpia para búsquedas rápidas
    const rssMap = new Map<string, string>();
    rssItems.forEach(item => {
      const key = getCleanUrlKey(item.link);
      if (key) {
        rssMap.set(key, item.content);
      }
    });

    let rows: any[] = [];
    const pageViewsMap = new Map<string, number>();

    if (Array.isArray(marfeelData)) {
      // Buscar datos de cumulativeRFV para los artículos a procesar (por defecto la primera métrica)
      const rfvMetricData = marfeelData.find((m: any) => m?.metric === 'cumulativeRFV') || marfeelData[0];
      if (rfvMetricData?.actualData?.values) {
        rows = rfvMetricData.actualData.values;
      }

      // Buscar y mapear datos de pageViewsTotal
      const pvMetricData = marfeelData.find((m: any) => m?.metric === 'pageViewsTotal');
      if (pvMetricData?.actualData?.values) {
        pvMetricData.actualData.values.forEach((v: any) => {
          if (v.key) {
            pageViewsMap.set(v.key, v.total || 0);
          }
        });
      }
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

      // Intentar buscar el contenido en el feed RSS
      let rawContent = '';
      const cleanUrl = getCleanUrlKey(url);
      if (cleanUrl && rssMap.has(cleanUrl)) {
        rawContent = rssMap.get(cleanUrl) || '';
      }

      // Limpiar y limitar a 1500 caracteres (aprox. 3-4 párrafos) para optimizar tokens
      let cleanContent = '';
      if (rawContent) {
        cleanContent = cleanHtml(rawContent).substring(0, 1500);
      }

      const pageViews = row.key ? (pageViewsMap.get(row.key) || 0) : 0;

      return {
        title,
        link: url,
        id: url || title,
        content: cleanContent || undefined,
        pageViews
      };
    });

    if (itemsToProcess.length === 0) {
      return NextResponse.json({ error: 'No se encontraron artículos en Marfeel' }, { status: 404 });
    }

    // 3. Clasificar con Gemini en un único lote para evitar límites de 15 RPM de la API Key gratuita
    let analyzedItems: any[] = [];
    try {
      const prompt = `Clasifica los siguientes artículos:\n${JSON.stringify(itemsToProcess.map(i => ({ id: i.id, title: i.title, content: i.content })))}`;
      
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
          response_format: { type: "json_object" }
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
      const classifications = JSON.parse(responseText);

      // Extraer el arreglo del JSON de respuesta (soportando objeto o arreglo raíz)
      let classificationsArray: any[] = [];
      if (Array.isArray(classifications)) {
        classificationsArray = classifications;
      } else if (classifications && typeof classifications === 'object') {
        if (Array.isArray(classifications.articulos)) {
          classificationsArray = classifications.articulos;
        } else {
          const possibleArray = Object.values(classifications).find(val => Array.isArray(val));
          if (possibleArray) classificationsArray = possibleArray;
        }
      }

      const classificationMap = new Map();
      classificationsArray.forEach((c: any) => {
        if (c && c.id) {
          classificationMap.set(c.id, c);
        }
      });

      analyzedItems = itemsToProcess.map((item) => {
        const analysis = classificationMap.get(item.id) || {};
        return {
          id: item.id,
          title: item.title,
          link: item.link,
          pubDate: new Date().toISOString(),
          category: analysis.categoria || 'Error',
          justificacion: analysis.justificacion || 'Fallo al clasificar en lote',
          confidence: analysis.confianza !== undefined ? analysis.confianza : 0,
          content: item.content,
          pageViews: item.pageViews
        };
      });
    } catch (err) {
      console.error('Error in batch Gemini analysis:', err);
      // Fallback a marcar todos con error si la llamada entera falló
      analyzedItems = itemsToProcess.map((item) => ({
        id: item.id,
        title: item.title,
        link: item.link,
        pubDate: new Date().toISOString(),
        category: 'Error',
        justificacion: 'Fallo al clasificar con Gemini (Lote)',
        confidence: 0,
        content: item.content,
        pageViews: item.pageViews
      }));
    }

    const responseData = {
      feedTitle: 'Marfeel Top Articles',
      feedDescription: 'Artículos obtenidos desde Marfeel Compass API',
      lastUpdated: new Date().toISOString(),
      items: analyzedItems,
    };

    // Guardar en caché en memoria y disco
    resultCache = { data: responseData, expiresAt: Date.now() + CACHE_TTL_MS };
    saveAnalysis(responseData);

    return NextResponse.json(responseData);
  } catch (error: any) {
    console.error('API Error:', error);
    // Si tenemos caché vieja ante cualquier fallo, la devolvemos
    if (resultCache) return NextResponse.json(resultCache.data);
    return NextResponse.json({ error: error.message || 'Error interno del servidor' }, { status: 500 });
  }
}
