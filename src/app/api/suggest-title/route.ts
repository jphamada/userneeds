import { NextResponse } from 'next/server';
import { HfInference } from '@huggingface/inference';

// Initialize Hugging Face Inference
const hf = new HfInference(process.env.HUGGINGFACE_API_KEY || process.env.HF_TOKEN || '');
const AI_MODEL = 'meta-llama/Meta-Llama-3-8B-Instruct';

export async function POST(req: Request) {
  try {
    const { title, category } = await req.json();

    if (!title || !category) {
      return NextResponse.json({ error: 'Faltan parámetros: "title" y "category" son requeridos.' }, { status: 400 });
    }

    if (!process.env.HUGGINGFACE_API_KEY && !process.env.HF_TOKEN) {
      return NextResponse.json(
        { error: 'Falta configurar HUGGINGFACE_API_KEY en las variables de entorno.' },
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

    const userPrompt = `Reescribe el siguiente título original de manera creativa y atractiva para la categoría de necesidad de usuario "${category}":
Título original: "${title}"`;

    const response = await hf.chatCompletion({
      model: AI_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.7, // Generación más creativa para títulos
      max_tokens: 120,
    });

    let suggestion = response.choices[0].message.content || '';
    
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
