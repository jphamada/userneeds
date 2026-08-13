"use client";

import React, { useState, useEffect } from "react";
import { FileText, Activity, AlertCircle, RefreshCw, LogOut, Lock, Sparkles, X, Loader2, Eye } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";

type Category = "Saber" | "Entender" | "Sentir" | "Hacer" | "Error" | "Desconocido";

interface Article {
  id: string;
  title: string;
  link: string;
  pubDate: string;
  category: Category;
  justificacion: string;
  confidence: number;
  content?: string;
  pageViews?: number;
}

const CATEGORY_LOCK: Record<string, React.ReactNode> = {
  Entender: <Lock className="w-3 h-3 text-white" />,
  Sentir:   <Lock className="w-3 h-3 text-white" />,
  Hacer:    <Lock className="w-3 h-3 text-yellow-400" />,
  Saber:    null,
  Error:    null,
  Desconocido: null,
};

const CATEGORY_STYLES: Record<string, { bg: string; text: string; bgSoft: string }> = {
  Saber:      { bg: "bg-[#3498db]", text: "text-white",     bgSoft: "bg-[#3498db]/10 text-[#3498db]" },
  Entender:   { bg: "bg-[#2ecc71]", text: "text-white",     bgSoft: "bg-[#2ecc71]/10 text-[#2ecc71]" },
  Sentir:     { bg: "bg-[#f1c40f]", text: "text-slate-900", bgSoft: "bg-[#f1c40f]/10 text-[#d4ac0d]" },
  Hacer:      { bg: "bg-[#e67e22]", text: "text-white",     bgSoft: "bg-[#e67e22]/10 text-[#e67e22]" },
  Error:      { bg: "bg-red-500",   text: "text-white",     bgSoft: "bg-red-100 text-red-600" },
  Desconocido:{ bg: "bg-slate-500", text: "text-white",     bgSoft: "bg-slate-100 text-slate-600" },
};

function ArticleCard({ article }: { article: Article }) {
  const [activeCategory, setActiveCategory] = useState<Category | null>(null);
  const [suggestions, setSuggestions] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const style = CATEGORY_STYLES[article.category] || CATEGORY_STYLES["Desconocido"];

  const allCategories: Category[] = ["Saber", "Entender", "Sentir", "Hacer"];
  const isValidCategory = allCategories.includes(article.category);
  const otherCategories = isValidCategory
    ? allCategories.filter((c) => c !== article.category)
    : [];

  const fetchSuggestion = async (targetCat: Category, forceNew = false) => {
    // If we already have suggestions and aren't forcing a new one, just switch the active view
    if (!forceNew && suggestions[targetCat] && suggestions[targetCat].length > 0) {
      setActiveCategory(targetCat);
      return;
    }

    setLoading(true);
    setError(null);
    setActiveCategory(targetCat);

    try {
      const res = await fetch("/api/suggest-title", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: article.title,
          content: article.content,
          category: targetCat
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al obtener la propuesta");

      setSuggestions((prev) => ({
        ...prev,
        [targetCat]: [...(prev[targetCat] || []), data.suggestion],
      }));
    } catch (err: any) {
      setError(err.message || "Error al conectar con el servidor");
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setActiveCategory(null);
    setError(null);
  };

  const currentSuggestionsList = activeCategory ? suggestions[activeCategory] || [] : [];
  const currentSuggestion = currentSuggestionsList[currentSuggestionsList.length - 1];

  return (
    <article className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow group flex flex-col md:flex-row gap-8">
      <div className="flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 mb-3">
            <span className={`px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-md ${style.bg} ${style.text} inline-flex items-center gap-1.5`}>
              {article.category}
              {CATEGORY_LOCK[article.category]}
            </span>
            {article.pageViews !== undefined && (
              <span className="px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-100 text-slate-600 inline-flex items-center gap-1.5 border border-slate-200/60">
                <Eye className="w-3.5 h-3.5 text-slate-500" />
                <span>{article.pageViews.toLocaleString('es-AR')} visitas</span>
              </span>
            )}
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-2 leading-snug group-hover:text-indigo-600 transition-colors">
            <a href={article.link} target="_blank" rel="noopener noreferrer">
              {article.title}
            </a>
          </h2>

          {/* Suggestion Box */}
          {activeCategory && (
            <div
              className={`my-4 p-4 rounded-lg border transition-all duration-300 ${
                CATEGORY_STYLES[activeCategory]?.bgSoft || "bg-slate-50 border-slate-200"
              } border-dashed`}
            >
              <div className="flex items-center justify-between gap-4 mb-2">
                <span className="text-[10px] font-bold uppercase tracking-widest opacity-80 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 animate-pulse text-indigo-500" />
                  Propuesta para {activeCategory.toUpperCase()}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => fetchSuggestion(activeCategory, true)}
                    disabled={loading}
                    type="button"
                    title="Pedir otra sugerencia"
                    className="p-1 rounded hover:bg-black/5 disabled:opacity-40 transition text-slate-600 hover:text-slate-900"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                  </button>
                  <button
                    onClick={handleClose}
                    type="button"
                    title="Cerrar"
                    className="p-1 rounded hover:bg-black/5 transition text-slate-600 hover:text-slate-900"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="py-2 flex items-center gap-2 text-sm opacity-75 italic animate-pulse text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                  Generando propuesta creativa...
                </div>
              ) : error ? (
                <div className="text-xs text-red-600 bg-red-50/50 p-2 rounded border border-red-100/50">
                  {error}
                </div>
              ) : currentSuggestion ? (
                <div>
                  <p className="text-base font-bold leading-snug tracking-tight text-slate-800">
                    "{currentSuggestion}"
                  </p>
                  
                  {/* Previous Suggestions */}
                  {currentSuggestionsList.length > 1 && (
                    <div className="mt-3 pt-2.5 border-t border-black/5 flex flex-col gap-1">
                      <span className="text-[9px] font-bold uppercase tracking-widest opacity-50">Sugerencias anteriores:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {currentSuggestionsList.slice(0, -1).map((sug, idx) => (
                          <button
                            key={idx}
                            onClick={() => {
                              setSuggestions((prev) => {
                                const list = [...(prev[activeCategory] || [])];
                                const targetIdx = list.indexOf(sug);
                                if (targetIdx > -1) {
                                  list.splice(targetIdx, 1);
                                  list.push(sug);
                                }
                                return { ...prev, [activeCategory]: list };
                              });
                            }}
                            type="button"
                            title={sug}
                            className="px-2.5 py-1 text-[10px] rounded-md bg-black/5 hover:bg-black/10 text-slate-700 hover:text-slate-900 truncate max-w-[150px] transition text-left"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-sm opacity-65 italic text-slate-600">No se pudo generar propuesta.</div>
              )}
            </div>
          )}
        </div>

        {/* Suggestion Buttons */}
        {isValidCategory && (
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mr-1">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              Obtener propuestas en:
            </span>
            {otherCategories.map((cat) => {
              const catStyle = CATEGORY_STYLES[cat] || CATEGORY_STYLES["Desconocido"];
              const isActive = activeCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => fetchSuggestion(cat)}
                  type="button"
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 flex items-center gap-1 border ${
                    isActive
                      ? `${catStyle.bg} ${catStyle.text} border-transparent shadow-sm scale-95`
                      : `bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300 hover:scale-105 active:scale-95`
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className={`shrink-0 w-full md:w-72 mt-4 md:mt-0 p-5 rounded-lg border border-slate-100 ${style.bgSoft} flex flex-col justify-center`}>
        <p className="text-[10px] font-bold uppercase tracking-widest opacity-60 mb-2">Decisión IA (Gemini)</p>
        <p className="text-sm font-medium leading-snug mb-3">"{article.justificacion}"</p>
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
}

function MetricsPanel({ articles }: { articles: Article[] }) {
  const categories: Category[] = ["Saber", "Entender", "Sentir", "Hacer"];

  const stats = categories.reduce((acc, cat) => {
    acc[cat] = { pvs: 0, count: 0 };
    return acc;
  }, {} as Record<Category, { pvs: number; count: number }>);

  let totalPV = 0;
  articles.forEach((art) => {
    if (categories.includes(art.category)) {
      const pvs = art.pageViews || 0;
      stats[art.category].pvs += pvs;
      stats[art.category].count += 1;
      totalPV += pvs;
    }
  });

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
      {categories.map((cat) => {
        const data = stats[cat];
        const pct = totalPV > 0 ? (data.pvs / totalPV) * 100 : 0;

        let borderClass = "";
        let progressBg = "";

        if (cat === "Saber") {
          borderClass = "border-t-4 border-[#3498db]";
          progressBg = "bg-[#3498db]";
        } else if (cat === "Entender") {
          borderClass = "border-t-4 border-[#2ecc71]";
          progressBg = "bg-[#2ecc71]";
        } else if (cat === "Sentir") {
          borderClass = "border-t-4 border-[#f1c40f]";
          progressBg = "bg-[#f1c40f]";
        } else if (cat === "Hacer") {
          borderClass = "border-t-4 border-[#e67e22]";
          progressBg = "bg-[#e67e22]";
        }

        return (
          <div
            key={cat}
            className={`bg-white p-5 rounded-xl border border-slate-200/80 shadow-sm ${borderClass} hover:shadow-md transition-all duration-200`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{cat}</span>
              <span className="text-[10px] font-medium text-slate-400">
                {data.count} {data.count === 1 ? "artículo" : "artículos"}
              </span>
            </div>
            
            <div className="flex items-baseline gap-1.5 my-2">
              <span className="text-3xl font-extrabold tracking-tight text-slate-800">
                {pct.toFixed(1)}%
              </span>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                tráfico
              </span>
            </div>

            {/* Micro progress bar */}
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-3">
              <div
                className={`h-full ${progressBg} transition-all duration-500`}
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 opacity-70" />
                <span className="font-semibold">{data.pvs.toLocaleString("es-AR")}</span>
              </span>
              <span className="opacity-75">vistas</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Dashboard() {
  const [articles, setArticles]   = useState<Article[]>([]);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  // ── Auth ──────────────────────────────────────────────────────────────────
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null); // null = checking
  const [username, setUsername]   = useState("");
  const [password, setPassword]   = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  // Verificar si ya hay sesión activa preguntando al servidor
  useEffect(() => {
    fetch("/api/auth", { method: "GET" })
      .then((r) => {
        // Si no devuelve 401 (unauthorized), asumimos que ya hay sesión
        if (r.status === 401) {
          setIsAuthenticated(false);
        } else {
          setIsAuthenticated(true);
        }
      })
      .catch(() => setIsAuthenticated(false));
  }, []);

  useEffect(() => {
    if (isAuthenticated) fetchArticles(false);
  }, [isAuthenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError("");
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (data.ok) {
        setIsAuthenticated(true);
      } else {
        setLoginError(data.error || "Credenciales incorrectas");
      }
    } catch {
      setLoginError("Error al conectar con el servidor");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth", { method: "DELETE" });
    setIsAuthenticated(false);
    setArticles([]);
  };

  // ── Fetch artículos ───────────────────────────────────────────────────────
  const fetchArticles = async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const url = refresh ? "/api/ingest?refresh=true" : "/api/ingest";
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al procesar los datos");
      setArticles(data.items);
      if (data.lastUpdated) setLastUpdated(data.lastUpdated);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── Estados de carga inicial ──────────────────────────────────────────────
  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Activity className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }

  // ── Login ─────────────────────────────────────────────────────────────────
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 font-sans p-4">
        <form onSubmit={handleLogin} className="bg-white p-8 rounded-xl border border-slate-200 shadow-lg w-full max-w-md">
          <div className="flex justify-center mb-6">
            <Activity className="w-12 h-12 text-indigo-600" />
          </div>
          <h1 className="text-2xl font-bold text-center text-slate-900 mb-1">User Needs Evaluator</h1>
          <p className="text-center text-slate-500 text-sm mb-6">Acceso restringido</p>

          {loginError && (
            <div className="mb-4 p-3 bg-red-50 text-red-700 text-sm rounded-lg border border-red-100 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {loginError}
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Usuario</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition"
                placeholder="admin"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Contraseña</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition"
                placeholder="••••••••"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-medium rounded-lg transition-colors mt-2 flex items-center justify-center gap-2"
            >
              {loginLoading && <Activity className="w-4 h-4 animate-spin" />}
              {loginLoading ? "Ingresando..." : "Ingresar"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ── Dashboard ─────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen p-6 md:p-12 font-sans max-w-6xl mx-auto">
      <header className="mb-10 pb-6 border-b border-slate-200">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 flex items-center gap-3">
              <Activity className="w-8 h-8 text-indigo-600" />
              User Needs Evaluator
            </h1>
            <p className="mt-2 text-slate-500">
              Clasificación automática desde Marfeel Compass + Gemini.
            </p>
            {lastUpdated && (
              <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100/80 shadow-sm">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-600"></span>
                </span>
                Última actualización: {format(new Date(lastUpdated), "dd MMM yyyy, HH:mm", { locale: es })}
              </div>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => fetchArticles(true)}
              disabled={loading}
              title="Actualizar Análisis"
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-4 py-2.5 rounded-lg shadow-sm disabled:opacity-40 transition text-sm active:scale-[0.98]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span>Actualizar Análisis</span>
            </button>
            <button
              onClick={handleLogout}
              title="Cerrar sesión"
              className="p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-400 hover:text-red-500 transition"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>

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
        {articles.length > 0 && (
          <div className={loading ? "opacity-60 pointer-events-none transition-opacity" : ""}>
            <MetricsPanel articles={articles} />
          </div>
        )}
        {loading ? (
          <div className="grid gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="animate-pulse bg-white p-6 rounded-xl border border-slate-100 shadow-sm flex flex-col md:flex-row gap-6">
                <div className="flex-1 space-y-4">
                  <div className="h-6 bg-slate-200 rounded w-3/4" />
                  <div className="h-4 bg-slate-200 rounded w-full" />
                  <div className="h-4 bg-slate-200 rounded w-5/6" />
                </div>
                <div className="w-full md:w-64 h-24 bg-slate-100 rounded-lg shrink-0" />
              </div>
            ))}
          </div>
        ) : articles.length > 0 ? (
          <div className="grid gap-6">
            {articles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
        ) : (
          <div className="text-center py-16 bg-white rounded-xl border border-slate-200 border-dashed max-w-md mx-auto p-6 shadow-sm">
            <Sparkles className="w-10 h-10 text-indigo-500 mx-auto mb-3 animate-pulse" />
            <h3 className="text-lg font-bold text-slate-900 mb-1">¡Bienvenido al Evaluador!</h3>
            <p className="text-slate-500 text-sm mb-5">No hay un análisis guardado en el servidor. Inicia el procesamiento de hoy.</p>
            <button
              onClick={() => fetchArticles(true)}
              disabled={loading}
              className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-4 py-2.5 rounded-lg shadow-sm transition text-sm active:scale-[0.98]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span>Realizar Primer Análisis</span>
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
