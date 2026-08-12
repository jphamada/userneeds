import { NextResponse } from 'next/server';
// Initialize Gemini API (OpenAI Compatible)
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const AI_MODEL = 'gemini-2.5-flash';

export async function POST(req: Request) {
  try {
    const { title, content, category } = await req.json();

    if (!title || !category) {
      return NextResponse.json({ error: 'Faltan parámetros: "title" y "category" son requeridos.' }, { status: 400 });
    }

    if (!GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'Falta configurar GEMINI_API_KEY en las variables de entorno.' },
        { status: 500 }
      );
    }

    // Custom system prompt optimized for rewriting titles matching specific user needs
    const SYSTEM_PROMPT = `Tu tarea es reescribir un título periodístico para que se ajuste a una necesidad de usuario ('User Need') específica de smartocto.
Genera un único título nuevo. No incluyes explicaciones, introducciones, saludos, comentarios, comillas alrededor del título, ni texto adicional. Devuelve únicamente el título reescrito en español.

Definiciones de las categorías para guiar tu estilo de redacción:
- Saber (Update me): Enfoque en hechos rápidos, actualidad, datos concretos. Títulos directos, informativos, concisos y claros.
- Entender (Educate me): Enfoque en contexto, análisis, explicación, el 'por qué' de las cosas, perspectiva global o explicativa.
- Sentir (Divert/Inspire me): Enfoque en historias humanas, emoción, entretenimiento, inspiración, curiosidad, tono más cercano o narrativo.
- Hacer (Help me): Enfoque en utilidad, servicios, consejos prácticos, guías, recomendaciones accionables (cómo hacer algo, consejos para, etc.).`;

    let userPrompt = '';
    if (content) {
      userPrompt = `Basándote en el siguiente contenido del artículo y su título original, reescribe el título original de manera creativa y atractiva para la categoría de necesidad de usuario "${category}".
El nuevo título debe basarse en la información y hechos reales descritos en el contenido de la nota para capturar la esencia de esa necesidad del usuario.

Título original: "${title}"
Contenido del artículo: "${content}"`;
    } else {
      userPrompt = `Reescribe el siguiente título original de manera creativa y atractiva para la categoría de necesidad de usuario "${category}":
Título original: "${title}"`;
    }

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
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.7,
        max_tokens: 1000,
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${errText}`);
    }

    const data = await response.json();
    let suggestion = data.choices?.[0]?.message?.content || '';
    
    // Limpieza de caracteres residuales, comillas dobles, comillas simples, etc.
    suggestion = suggestion.trim();
    suggestion = suggestion.replace(/^["'«“]|["'»”]$/g, ''); // Limpiar comillas al principio y al final
    suggestion = suggestion.trim();

    return NextResponse.json({ suggestion });
  } catch (error: any) {
    console.error('API Suggest Title Error:', error);
    return NextResponse.json({ error: error.message || 'Error interno al generar la sugerencia' }, { status: 500 });
  }
}
