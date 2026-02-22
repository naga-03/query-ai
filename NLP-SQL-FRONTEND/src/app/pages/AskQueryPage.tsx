import { useState, useEffect, useMemo } from "react";
import { GradientButton } from "../components/GradientButton";
import { Send, AlertCircle, BarChart3 } from "lucide-react";
import { QueryInsightsDrawer } from "../components/QueryInsightsDrawer";
import { QueryHistoryTimeline } from "../components/QueryHistoryTimeline";
import { SmartSuggestions } from "../components/SmartSuggestions";
import { ExportButtons } from "../components/ExportButtons";
import { AILearningIndicator } from "../components/AILearningIndicator";
import { api } from "../services/api";
import { useNavigate } from "react-router";

function inferChartSuggestion(data: any[]): { xColumn: string; yColumn: string; chartType: "bar" | "line" | "pie" } | null {
  if (!data?.length) return null;
  const keys = Object.keys(data[0] || {});
  if (keys.length < 2) return null;
  const [xCol, yCol] = keys;
  const sample = data.slice(0, 5).map((r) => r[yCol]);
  const looksNumeric = sample.every((v) => v === null || v === undefined || typeof v === "number" || (typeof v === "string" && /^-?\d*\.?\d+$/.test(String(v).trim())));
  if (!looksNumeric) return null;
  return { xColumn: xCol, yColumn: yCol, chartType: "bar" as const };
}

export default function AskQueryPage() {
  const navigate = useNavigate();
  const [question, setQuestion] = useState("");
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    sql: string;
    cached: boolean;
    data: any[];
    executionTime: string;
    confidence: number;
    explanation?: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<
    Array<{ id: number; question: string; timestamp: string; cached: boolean }>
  >([]);

  useEffect(() => {
    const storedTenantId = localStorage.getItem("tenant_id");
    if (!storedTenantId) {
      navigate("/");
      return;
    }
    setTenantId(storedTenantId);

    // Load persisted history from backend
    const loadHistory = async () => {
      try {
        // Load local history first for instant UX
        const savedHistory = localStorage.getItem(`query_history_${storedTenantId}`);
        if (savedHistory) {
          setHistory(JSON.parse(savedHistory));
        }

        // Load saved last result
        const savedResult = localStorage.getItem(`last_query_result_${storedTenantId}`);
        if (savedResult) {
          setResult(JSON.parse(savedResult));
        }

        const historyData = await api.getTenantHistory(storedTenantId);
        const mappedHistory = historyData.map((item: any, idx: number) => ({
          id: item.id || idx,
          question: item.query,
          timestamp: new Date(item.timestamp).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          cached: false,
        }));

        setHistory(mappedHistory);
        localStorage.setItem(`query_history_${storedTenantId}`, JSON.stringify(mappedHistory));
      } catch (err) {
        console.error("Failed to load history", err);
      }
    };
    loadHistory();
  }, [navigate]);

  // Save result to localStorage whenever it changes
  useEffect(() => {
    if (result && tenantId) {
      localStorage.setItem(`last_query_result_${tenantId}`, JSON.stringify(result));
    }
  }, [result, tenantId]);

  const suggestedChart = useMemo(
    () => (result?.data ? inferChartSuggestion(result.data) : null),
    [result?.data]
  );

  const handleVisualize = () => {
    if (!suggestedChart) return;
    const params = new URLSearchParams({
      x: suggestedChart.xColumn,
      y: suggestedChart.yColumn,
      type: suggestedChart.chartType,
    });
    navigate(`/app/insights?${params.toString()}`);
  };

  const handleSubmit = async (e: any) => {
    e.preventDefault();
    if (!question.trim() || !tenantId) return;

    setLoading(true);
    setError(null);

    try {
      const response = await api.askQuestion({
        tenant_id: tenantId,
        question: question.trim(),
      });

      const newResult = {
        sql: response.sql || "",
        cached: response.cache_hit,
        executionTime: response.execution_time,
        confidence:
          response.confidence ??
          (response.cache_hit
            ? 98
            : response.answer && response.answer.length > 0
              ? 85
              : response.error
                ? 30
                : 70),
        data: response.answer,
        explanation: response.explanation ?? null,
      };

      setResult(newResult);
      setHistory((prev: any[]) => {
        const updatedHistory = [
          {
            id: Date.now(),
            question,
            timestamp: "Just now",
            cached: response.cache_hit,
          },
          ...prev.filter(h => h.question !== question).slice(0, 9),
        ];
        localStorage.setItem(`query_history_${tenantId}`, JSON.stringify(updatedHistory));
        return updatedHistory;
      });

      if (response.error) {
        setError(response.error);
      }
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleSuggestionSelect = (suggestion: string) => {
    setQuestion(suggestion);
  };

  const handleRerun = (historyQuestion: string) => {
    setQuestion(historyQuestion);
  };

  return (
    <div className="h-screen flex flex-col bg-gradient-to-br from-[#0B1020] via-[#0F172A] to-[#1E293B]">
      <div className="p-8 border-b border-white/10">
        <h1 className="text-3xl font-semibold text-white mb-2">Ask a Query</h1>
        <p className="text-white/60">
          Ask questions in natural language and get instant SQL results
        </p>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left - Question */}
        <div className="w-[480px] p-8 border-r border-white/10 flex flex-col">
          <form onSubmit={handleSubmit} className="mb-6">
            <div className="mb-4">
              <label className="block text-sm font-semibold text-white mb-3">
                Your Question
              </label>
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                className="w-full h-32 p-4 bg-white/5 border border-white/10 rounded-2xl text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/50 resize-none"
                placeholder="e.g., Show me all users who signed up in the last 30 days"
              />
            </div>
            <GradientButton
              type="submit"
              className="w-full"
              disabled={loading || !question.trim()}
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2">
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Generating SQL...
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  <Send className="w-4 h-4" />
                  Generate SQL
                </div>
              )}
            </GradientButton>
          </form>

          {/* Error Message */}
          {error && (
            <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-start gap-3 text-red-400 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold mb-1">Query Failed</p>
                <p className="opacity-80">{error}</p>
              </div>
            </div>
          )}

          {/* Smart Suggestions */}
          <div className="mb-6">
            <SmartSuggestions onSelect={handleSuggestionSelect} />
          </div>

          {/* Query History */}
          <div className="flex-1 overflow-auto">
            <QueryHistoryTimeline history={history} onRerun={handleRerun} />
          </div>
        </div>

        {/* Middle - Results */}
        <div className="flex-1 p-8 flex flex-col overflow-hidden">
          {result && (
            <>
              <div className="mb-4">
                <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                  <label className="block text-sm font-semibold text-white">
                    Results ({result.data.length} rows)
                  </label>
                  <div className="flex items-center gap-2">
                    {suggestedChart && (
                      <button
                        type="button"
                        onClick={handleVisualize}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium bg-[#4F46E5]/20 text-[#818CF8] border border-[#4F46E5]/30 hover:bg-[#4F46E5]/30 transition-colors"
                      >
                        <BarChart3 className="w-4 h-4" />
                        Visualize
                      </button>
                    )}
                    <ExportButtons sql={result.sql} data={result.data} />
                  </div>
                </div>
              </div>

              <div className="flex-1 bg-white/5 backdrop-blur-[24px] border border-white/10 rounded-2xl overflow-hidden mb-4">
                <div className="overflow-auto h-full">
                  <table className="w-full">
                    <thead className="bg-white/5 sticky top-0">
                      <tr>
                        {Object.keys(result.data[0] || {}).map((key) => (
                          <th
                            key={key}
                            className="px-4 py-3 text-left text-xs font-semibold text-white/60 uppercase tracking-wider"
                          >
                            {key}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {result.data.map((row, idx) => (
                        <tr
                          key={idx}
                          className="hover:bg-white/5 transition-colors"
                        >
                          {Object.values(row).map((value, i) => (
                            <td
                              key={i}
                              className="px-4 py-3 text-sm text-white/90"
                            >
                              {String(value)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* AI Learning Indicator */}
              {result.cached && (
                <div>
                  <AILearningIndicator />
                </div>
              )}
            </>
          )}

          {!result && (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <div className="w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Send className="w-8 h-8 text-white/40" />
                </div>
                <p className="text-white/60 text-sm">
                  Submit a question to see results
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right - Query Insights Drawer */}
        {result && (
          <div className="w-[360px] p-8 border-l border-white/10 overflow-auto">
            <QueryInsightsDrawer
              sql={result.sql}
              executionTime={result.executionTime}
              cached={result.cached}
              rowsReturned={result.data.length}
              confidence={result.confidence}
              explanation={result.explanation}
            />
          </div>
        )}
      </div>
    </div>
  );
}