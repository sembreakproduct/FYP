"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  exportPdfForm,
  getPdfForm,
  updatePdfFormValues,
  validatePdfForm,
} from "@/app/lib/api";
import type {
  PdfCopilotField,
  PdfCopilotForm,
  PdfCopilotValidationIssue,
} from "@/app/lib/types";
import CopilotPanel from "../components/CopilotPanel";
import FieldEditor from "../components/FieldEditor";

// pdfjs-dist is browser-only; disable SSR for the preview.
const PdfPreview = dynamic(() => import("../components/PdfPreview"), {
  ssr: false,
  loading: () => (
    <div className="p-6 text-sm text-[#627d98]">Loading PDF viewer…</div>
  ),
});

export default function StudioPage() {
  const params = useParams<{ formId: string }>();
  const formId = params?.formId ?? "";

  const [form, setForm] = useState<PdfCopilotForm | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeField, setActiveField] = useState<PdfCopilotField | null>(null);
  const [issues, setIssues] = useState<PdfCopilotValidationIssue[]>([]);
  const [autoSuggest, setAutoSuggest] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!formId) return;
    getPdfForm(formId)
      .then((f) => {
        setForm(f);
        setValues(f.values || {});
      })
      .catch((e) =>
        setLoadError(e instanceof Error ? e.message : "Failed to load form"),
      );
  }, [formId]);

  // Debounced autosave
  useEffect(() => {
    if (!dirty || !formId) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(async () => {
      setSaving(true);
      try {
        const f = await updatePdfFormValues(formId, values);
        setForm(f);
        setDirty(false);
      } finally {
        setSaving(false);
      }
    }, 600);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [values, dirty, formId]);

  const fieldsByPage = useMemo(() => {
    const g: Record<number, PdfCopilotField[]> = {};
    (form?.fields_schema || []).forEach((f) => {
      (g[f.page] ||= []).push(f);
    });
    return g;
  }, [form]);

  function setValue(name: string, v: unknown) {
    setValues((prev) => ({ ...prev, [name]: v }));
    setDirty(true);
  }

  async function validate() {
    if (!formId) return;
    const r = await validatePdfForm(formId);
    setIssues(r.issues);
  }

  async function onExport() {
    if (!form) return;
    if (dirty) {
      await updatePdfFormValues(formId, values);
      setDirty(false);
    }
    try {
      await exportPdfForm(formId, `${form.name}-filled.pdf`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Export failed");
    }
  }

  function applyBulkSuggestions(sug: { field: string; value: unknown }[]) {
    setValues((prev) => {
      const next = { ...prev };
      for (const s of sug) next[s.field] = s.value;
      return next;
    });
    setDirty(true);
  }

  if (loadError) {
    return (
      <div className="p-8">
        <p className="text-red-700">Error: {loadError}</p>
        <Link
          href="/pdf-copilot"
          className="mt-2 inline-block text-sm text-[#1f6f78] underline"
        >
          Back to forms
        </Link>
      </div>
    );
  }
  if (!form) return <div className="p-8 text-[#627d98]">Loading form…</div>;

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warnCount = issues.filter((i) => i.severity === "warning").length;

  return (
    <div className="h-screen flex flex-col bg-[#f8f6f1]">
      {/* Toolbar */}
      <div className="h-12 border-b border-[#d9e2ec] bg-white flex items-center px-4 gap-3">
        <Link
          href="/pdf-copilot"
          className="text-sm text-[#627d98] hover:text-[#1f6f78]"
        >
          ← Back
        </Link>
        <div className="font-medium text-[#102a43] truncate">{form.name}</div>
        <span className="text-xs text-[#829ab1] truncate">
          {form.original_filename}
        </span>
        <div className="ml-auto flex items-center gap-3">
          <span className="text-xs text-[#627d98]">
            {saving ? "Saving…" : dirty ? "Unsaved" : "Saved ✓"}
          </span>
          <label className="text-xs flex items-center gap-1.5 text-[#627d98]">
            <input
              type="checkbox"
              checked={autoSuggest}
              onChange={(e) => setAutoSuggest(e.target.checked)}
            />
            Auto-suggest on focus
          </label>
          <button
            className="rounded-md border border-[#1f6f78] px-3 py-1.5 text-xs font-medium text-[#1f6f78] hover:bg-[#e6f2f3]"
            onClick={validate}
          >
            Validate
          </button>
          <button
            className="rounded-md bg-[#1f6f78] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#15535a]"
            onClick={onExport}
          >
            Export PDF
          </button>
        </div>
      </div>

      {/* Validation bar */}
      {issues.length > 0 && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs">
          <span className="font-medium text-amber-900">
            {errorCount} error{errorCount !== 1 ? "s" : ""}, {warnCount} warning
            {warnCount !== 1 ? "s" : ""}
          </span>
          <div className="mt-1 max-h-24 overflow-auto space-y-0.5">
            {issues.map((i, idx) => (
              <div
                key={idx}
                className={
                  i.severity === "error" ? "text-red-700" : "text-amber-700"
                }
              >
                • <span className="font-mono">{i.field}</span>: {i.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Three-panel layout */}
      <div className="flex-1 min-h-0 grid grid-cols-[1fr_400px_360px]">
        <div className="min-w-0 border-r border-[#d9e2ec]">
          <PdfPreview
            formId={formId}
            highlightField={
              activeField && activeField.rect
                ? { page: activeField.page, rect: activeField.rect }
                : null
            }
          />
        </div>

        <div className="min-w-0 overflow-auto bg-white border-r border-[#d9e2ec]">
          <div className="p-4">
            <h2 className="font-medium text-[#102a43] mb-1">Fields</h2>
            <p className="text-xs text-[#627d98] mb-3">
              {form.fields_schema.length} field(s) detected. Click any field to
              highlight it in the PDF.
            </p>
            {form.fields_schema.length === 0 && (
              <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 p-3 rounded">
                No AcroForm fields found in this PDF. It may be a flat scan
                without interactive fields.
              </div>
            )}
            {Object.keys(fieldsByPage)
              .map(Number)
              .sort((a, b) => a - b)
              .map((page) => (
                <div key={page} className="mb-4">
                  <div className="text-xs uppercase text-[#829ab1] tracking-wide py-1">
                    Page {page}
                  </div>
                  <div className="divide-y divide-[#e4e9ef]">
                    {fieldsByPage[page].map((f) => (
                      <FieldEditor
                        key={f.name}
                        formId={formId}
                        field={f}
                        value={values[f.name]}
                        onChange={(v) => setValue(f.name, v)}
                        onFocus={() => setActiveField(f)}
                        autoSuggest={autoSuggest}
                      />
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </div>

        <div className="min-w-0">
          <CopilotPanel
            formId={formId}
            onApplySuggestions={applyBulkSuggestions}
          />
        </div>
      </div>
    </div>
  );
}
