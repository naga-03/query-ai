import { useState, useEffect } from "react";
import { Sparkles } from "lucide-react";
import { api } from "../services/api";

interface SmartSuggestionsProps {
  onSelect: (suggestion: string) => void;
}

const FALLBACK_SUGGESTIONS = [
  "Show revenue by month",
  "Top 5 products by sales",
  "Compare last 2 years",
  "Users with no orders",
  "Average order value",
];

export function SmartSuggestions({ onSelect }: SmartSuggestionsProps) {
  const [suggestions, setSuggestions] = useState<string[]>(FALLBACK_SUGGESTIONS);

  useEffect(() => {
    const generateSuggestions = async () => {
      const tenantId = localStorage.getItem("tenant_id");
      if (!tenantId) return;

      try {
        const { suggestions: llmSuggestions } = await api.getSuggestions(tenantId);
        if (llmSuggestions?.length > 0) {
          setSuggestions(llmSuggestions);
          return;
        }
      } catch (err) {
        console.error("LLM suggestions failed, using schema-based fallback", err);
      }

      try {
        const response = await api.getSchema(tenantId);
        const schemaObj = response?.schema ?? response;
        if (!schemaObj || Array.isArray(schemaObj)) return;
        const tableNames = Object.keys(schemaObj);
        if (tableNames.length === 0) return;

        const dynamicSuggestions: string[] = [];
        const tables = tableNames.slice(0, 5);

        for (const tableName of tables) {
          dynamicSuggestions.push(`Show all records from ${tableName}`);
        }
        dynamicSuggestions.push(`Count total rows in ${tables[0]}`);
        if (tables.length > 1) {
          dynamicSuggestions.push(`Show first 10 rows from ${tables[1]}`);
        }
        // Add column-aware suggestions for common patterns (e.g. city, name)
        for (const tableName of tables.slice(0, 2)) {
          const table = schemaObj[tableName];
          const cols = table?.columns?.map((c: { name: string }) => c.name) ?? [];
          if (cols.some((c: string) => /city|location|place/i.test(c))) {
            dynamicSuggestions.push(`Which records in ${tableName} are in Chicago?`);
          }
          if (cols.some((c: string) => /name|title/i.test(c)) && cols.length > 1) {
            dynamicSuggestions.push(`List all names from ${tableName}`);
          }
        }

        setSuggestions([...new Set(dynamicSuggestions)].slice(0, 6));
      } catch (err) {
        console.error("Failed to generate smart suggestions", err);
      }
    };

    generateSuggestions();
  }, []);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-[#4F46E5]" />
        <label className="text-xs font-medium text-[#64748B] uppercase tracking-wide">
          Suggested Queries
        </label>
      </div>
      <div className="flex flex-wrap gap-2 pb-2">
        {suggestions.map((suggestion, index) => (
          <button
            key={index}
            onClick={() => onSelect(suggestion)}
            className="flex-shrink-0 h-9 px-4 bg-white border border-gray-200 rounded-full text-sm text-[#0F172A] font-medium hover:bg-gradient-to-r hover:from-[#4F46E5]/10 hover:to-[#9333EA]/10 hover:border-[#4F46E5]/30 transition-all whitespace-nowrap"
          >
            {suggestion}
          </button>
        ))}
      </div>
    </div>
  );
}
