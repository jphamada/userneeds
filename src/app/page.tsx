"use client";

import { useState } from "react";
import { RefreshCw, FileText, Activity, AlertCircle } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";

type Category = "Saber" | "Entender" | "Sentir" | "Hacer" | "Error" | "Desconocido";

interface Article {
  id: string;
  title: string;
  description: string;
  link: string;
  pubDate: string;
  category: Category;
  justificacion: string;
  confidence: number;
}

const CATEGORY_STYLES: Record<string, { bg: string; text: string; bgSoft: string }> = {
  Saber: { bg: "bg-[#3498db]", text: "text-white", bgSoft: "bg-[#3498db]/10 text-[#3498db]" },
  Entender: { bg: "bg-[#2ecc71]", text: "text-white", bgSoft: "bg-[#2ecc71]/10 text-[#2ecc71]" },
  Sentir: { bg: "bg-[#f1c40f]", text: "text-slate-900", bgSoft: "bg-[#f1c40f]/10 text-[#d4ac0d]" },
  Hacer: { bg: "bg-[#e67e22]", text: "text-white", bgSoft: "bg-[#e67e22]/10 text-[#e67e22]" },
  Error: { bg: "bg-red-500", text: "text-white", bgSoft: "bg-red-100 text-red-600" },
  Desconocido: { bg: "bg-slate-500", text: "text-white", bgSoft: "bg-slate-100 text-slate-600" },
};

export default function Dashboard() {
  const [feedUrl, setFeedUrl] = useState("https://feeds.feedburner.com/LaGaceta-General?format=xml");
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedInfo, setFeedInfo] = useState<{ title?: string; description?: string } | null>(null);

  const fetchArticles = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!feedUrl) return;

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedUrl }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Error al procesar el feed");
      }

      setArticles(data.items);
      setFeedInfo({ title: data.feedTitle, description: data.feedDescription });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen p-6 md:p-12 font-sans max-w-6xl mx-auto">
      <header className="mb-10 pb-6 border-b border-slate-200">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 flex items-center gap-3">
          <Activity className="w-8 h-8 text-indigo-600" />
          User Needs Evaluator
        </h1>
        <p className="mt-2 text-slate-500">
          Clasificación automática de noticias utilizando el modelo de smartocto y Google Gemini 1.5 Flash.
        </p>

        <form onSubmit={fetchArticles} className="mt-8 flex gap-4 max-w-2xl">
          <input
            type="url"
            value={feedUrl}
            onChange={(e) => setFeedUrl(e.target.value)}
            placeholder="URL del feed RSS..."
            className="flex-1 rounded-lg border border-slate-300 py-2.5 px-4 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-shadow"
            required
          />
          <button
            type="submit"
            disabled={loading}
            className="bg-slate-900 hover:bg-slate-800 text-white px-6 py-2.5 rounded-lg flex items-center gap-2 font-medium transition-colors disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            {loading ? "Procesando..." : "Analizar Feed"}
          </button>
        </form>

        {error && (
          <div className="mt-4 p-4 bg-red-50 text-red-700 rounded-lg flex items-start gap-3 border border-red-100">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm">Error de procesamiento</p>
              <p className="text-sm mt-1">{error}</p>
            </div>
          </div>
        )}
      </header>

      <main>
        {loading ? (
          <div className="grid gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="animate-pulse bg-white p-6 rounded-xl border border-slate-100 shadow-sm flex flex-col md:flex-row gap-6">
                <div className="flex-1 space-y-4">
                  <div className="h-6 bg-slate-200 rounded w-3/4"></div>
                  <div className="h-4 bg-slate-200 rounded w-full"></div>
                  <div className="h-4 bg-slate-200 rounded w-5/6"></div>
                </div>
                <div className="w-full md:w-64 h-24 bg-slate-100 rounded-lg shrink-0"></div>
              </div>
            ))}
          </div>
        ) : articles.length > 0 ? (
          <div className="space-y-6">
            {feedInfo?.title && (
              <h2 className="text-xl font-semibold mb-6 flex items-center gap-2 text-slate-700">
                <FileText className="w-5 h-5" />
                Resultados de: {feedInfo.title}
              </h2>
            )}

            <div className="grid gap-6">
              {articles.map((article) => {
                const style = CATEGORY_STYLES[article.category] || CATEGORY_STYLES["Desconocido"];
                const pubDateStr = article.pubDate ? format(new Date(article.pubDate), "dd MMM yyyy, HH:mm", { locale: es }) : "Fecha desconocida";
                
                return (
                  <article key={article.id} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow group flex flex-col md:flex-row gap-8">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-3">
                        <span className={`px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-md ${style.bg} ${style.text}`}>
                          {article.category}
                        </span>
                        <span className="text-xs text-slate-400">
                          {pubDateStr}
                        </span>
                      </div>
                      
                      <h3 className="text-xl font-bold text-slate-900 mb-2 leading-snug group-hover:text-indigo-600 transition-colors">
                        <a href={article.link} target="_blank" rel="noopener noreferrer">
                          {article.title}
                        </a>
                      </h3>
                      
                      <p className="text-slate-600 text-sm leading-relaxed line-clamp-3">
                        {article.description || "Sin descripción disponible para este artículo."}
                      </p>
                    </div>

                    <div className={`shrink-0 w-full md:w-72 mt-4 md:mt-0 p-5 rounded-lg border border-slate-100 ${style.bgSoft} flex flex-col justify-center`}>
                      <p className="text-[10px] font-bold uppercase tracking-widest opacity-60 mb-2">Decisión de IA (Gemini 1.5)</p>
                      <p className="text-sm font-medium leading-snug mb-3">
                        "{article.justificacion}"
                      </p>
                      <div className="mt-auto flex items-center justify-between">
                        <span className="text-xs font-semibold opacity-75">Confianza</span>
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-1.5 bg-black/10 rounded-full overflow-hidden">
                            <div 
                              className={`h-full ${style.bg}`} 
                              style={{ width: `${Math.max(5, article.confidence * 100)}%` }} 
                            />
                          </div>
                          <span className="text-xs font-bold">{(article.confidence * 100).toFixed(0)}%</span>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="text-center py-20 bg-white rounded-xl border border-slate-200 border-dashed">
            <Activity className="w-12 h-12 text-slate-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-slate-900 mb-1">Ningún artículo analizado</h3>
            <p className="text-slate-500 max-w-sm mx-auto">
              Ingresa una URL de RSS válida y presiona "Analizar Feed" para categorizar las últimas noticias según los manuales de smartocto.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
