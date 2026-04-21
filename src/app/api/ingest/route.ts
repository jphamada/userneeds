import { NextResponse } from 'next/server';
import Parser from 'rss-parser';
import { HfInference } from '@huggingface/inference';

// Instanciar Hugging Face
const hf = new HfInference(process.env.HUGGINGFACE_API_KEY || process.env.HF_TOKEN || '');
const AI_MODEL = "meta-llama/Meta-Llama-3-8B-Instruct";

// Instanciar RSS Parser
const parser = new Parser();

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { feedUrl, maxItems = 10 } = body;

    if (!feedUrl) {
      return NextResponse.json({ error: 'feedUrl es requerido' }, { status: 400 });
    }

    if (!process.env.HUGGINGFACE_API_KEY && !process.env.HF_TOKEN) {
      return NextResponse.json({ error: 'Falta configurar HUGGINGFACE_API_KEY en las variables de entorno.' }, { status: 500 });
    }

    // 1. Obtener y parsear el RSS Feed
    const feed = await parser.parseURL(feedUrl);
    
    // 2. Filtrar solo las notas del día de hoy (fecha actual del servidor)
    const today = new Date();
    const todaysItems = feed.items.filter(item => {
      if (!item.pubDate) return false;
      const pubDate = new Date(item.pubDate);
      return (
        pubDate.getDate() === today.getDate() &&
        pubDate.getMonth() === today.getMonth() &&
        pubDate.getFullYear() === today.getFullYear()
      );
    });

    // Tomar artículos del día (hasta un límite de seguridad de 30 para no colapsar la API)
    const itemsToProcess = todaysItems.slice(0, 30);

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

    // 2. Procesar cada nota periodística usando Promise.all
    const analyzedItems = await Promise.all(itemsToProcess.map(async (item) => {
      const prompt = `Analiza la siguiente noticia y determina su categoría de necesidad de usuario.\n\nTítulo: ${item.title}\nDescripción: ${item.contentSnippet || item.content || 'Sin descripción adicional.'}`;

      try {
        const response = await hf.chatCompletion({
          model: AI_MODEL,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: prompt }
          ],
          temperature: 0.1,
          max_tokens: 500,
        });

        let responseText = response.choices[0].message.content || "{}";
        
        // Sometimes Llama 3 adds extra text, extract json from markdown if needed
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            responseText = jsonMatch[0];
        }

        const analysis = JSON.parse(responseText);

        return {
          id: item.guid || item.link || Math.random().toString(),
          title: item.title,
          description: item.contentSnippet || item.content || '',
          link: item.link,
          pubDate: item.pubDate,
          category: analysis.categoria,
          justificacion: analysis.justificacion,
          confidence: analysis.confianza
        };
      } catch (error) {
        console.error(`Error procesando noticia: ${item.title}`, error);
        return {
          id: item.guid || item.link || Math.random().toString(),
          title: item.title,
          description: item.contentSnippet || item.content || '',
          link: item.link,
          pubDate: item.pubDate,
          category: 'Error',
          justificacion: 'Fallo al analizar con Hugging Face Llama 3',
          confidence: 0
        };
      }
    }));

    return NextResponse.json({
      feedTitle: feed.title,
      feedDescription: feed.description,
      items: analyzedItems,
    });
    
  } catch (error: any) {
    console.error('API Error:', error);
    return NextResponse.json({ error: error.message || 'Error interno del servidor' }, { status: 500 });
  }
}
