"use client";

import { useState } from "react";
import { suggestPdfField } from "@/app/lib/api";
import type {
  PdfCopilotField,
  PdfCopilotSuggestion,
} from "@/app/lib/types";

type Props = {
  formId: string;
  field: PdfCopilotField;
  value: unknown;
  onChange: (v: unknown) => void;
  onFocus: () => void;
  autoSuggest: boolean;
};

export default function FieldEditor({
  formId,
  field,
  value,
  onChange,
  onFocus,
  autoSuggest,
}: Props) {
  const [sug, setSug] = useState<PdfCopilotSuggestion | null>(null);
  const [loadingSug, setLoadingSug] = useState(false);
  const [showSug, setShowSug] = useState(false);

  async function fetchSuggestion() {
    setLoadingSug(true);
    try {
      const s = await suggestPdfField(formId, field.name);
      setSug(s);
      setShowSug(true);
    } catch {
      /* ignore */
    } finally {
      setLoadingSug(false);
    }
  }

  function handleFocus() {
    onFocus();
    if (autoSuggest && !sug) fetchSuggestion();
  }

  function accept() {
    if (sug?.value !== undefined && sug?.value !== null) {
      onChange(sug.value);
      setShowSug(false);
    }
  }

  const baseInputCls =
    "w-full rounded-lg border border-[#bcccdc] px-2.5 py-1.5 text-sm outline-none ring-[#1f6f78] focus:ring";

  const control = (() => {
    if (field.type === "checkbox") {
      return (
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-[#bcccdc] text-[#1f6f78] focus:ring-[#1f6f78]"
          checked={value === true || value === "/Yes" || value === "Yes"}
          onChange={(e) => onChange(e.target.checked)}
          onFocus={handleFocus}
        />
      );
    }
    if (field.type === "radio" && field.options) {
      return (
        <div className="flex flex-wrap gap-3">
          {field.options.map((opt) => (
            <label
              key={opt}
              className="inline-flex items-center gap-1.5 text-sm text-[#334e68]"
            >
              <input
                type="radio"
                name={field.name}
                value={opt}
                checked={value === opt}
                onChange={() => onChange(opt)}
                onFocus={handleFocus}
              />
              {opt}
            </label>
          ))}
        </div>
      );
    }
    if (field.type === "select" && field.options) {
      return (
        <select
          className={baseInputCls}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
          onFocus={handleFocus}
        >
          <option value="">—</option>
          {field.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }
    return (
      <input
        className={baseInputCls}
        value={(value as string) ?? ""}
        onChange={(e) => onChange(e.target.value)}
        onFocus={handleFocus}
      />
    );
  })();

  return (
    <div className="py-2">
      <div className="flex items-center gap-2 mb-1">
        <label
          className="text-sm font-medium text-[#334e68] flex-1 min-w-0"
          title={`${field.name}${field.label ? ` · ${field.label}` : ""}`}
        >
          <span className="truncate block">
            {field.label || field.name}
            {field.required && <span className="text-red-500 ml-1">*</span>}
          </span>
          {field.label && field.label !== field.name && (
            <span className="text-[10px] text-[#829ab1] font-mono truncate block">
              {field.name}
            </span>
          )}
        </label>
        <span className="text-[10px] uppercase tracking-wide text-[#829ab1] shrink-0">
          {field.type}
        </span>
        <button
          type="button"
          className="text-xs text-[#1f6f78] hover:text-[#15535a] shrink-0"
          onClick={fetchSuggestion}
          disabled={loadingSug}
          title="Ask copilot for a suggestion"
        >
          {loadingSug ? "…" : "💡"}
        </button>
      </div>
      {field.tooltip && (
        <div className="text-xs text-[#627d98] mb-1">{field.tooltip}</div>
      )}
      {control}

      {showSug && sug && (
        <div className="mt-2 text-xs rounded-md border border-[#1f6f78]/30 bg-[#e6f2f3] p-2">
          <div className="flex items-start gap-2">
            <span className="text-[#1f6f78] font-medium shrink-0">Copilot</span>
            <div className="flex-1">
              <div className="text-[#334e68]">{sug.rationale}</div>
              {sug.value !== null && sug.value !== undefined && sug.value !== "" && (
                <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                  <span className="font-mono bg-white rounded px-1.5 py-0.5 border border-[#bcccdc] break-all">
                    {String(sug.value)}
                  </span>
                  <span className="text-[#829ab1]">
                    ({Math.round(sug.confidence * 100)}% confident)
                  </span>
                  <button
                    type="button"
                    className="rounded-md bg-[#1f6f78] px-2 py-0.5 text-xs font-medium text-white hover:bg-[#15535a]"
                    onClick={accept}
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    className="px-2 py-0.5 text-xs text-[#627d98] hover:text-[#334e68]"
                    onClick={() => setShowSug(false)}
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
