"use client";

import Link from "next/link";
import { ChangeEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  deletePdfForm,
  getOnboarding,
  listPdfForms,
  me,
  uploadPdfForm,
} from "@/app/lib/api";
import type { OnboardingPayload, PdfCopilotForm } from "@/app/lib/types";

export default function PdfCopilotHome() {
  const router = useRouter();
  const [authChecking, setAuthChecking] = useState(true);
  const [authed, setAuthed] = useState(false);

  const [forms, setForms] = useState<PdfCopilotForm[]>([]);
  const [loadingForms, setLoadingForms] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [onboarding, setOnboarding] = useState<OnboardingPayload | null>(null);

  // Custom delete confirmation (avoids browser confirm() which some
  // embedded previews / browsers block silently).
  const [pendingDelete, setPendingDelete] = useState<PdfCopilotForm | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        await me();
        setAuthed(true);
        await Promise.all([reloadForms(), reloadOnboarding()]);
      } catch {
        setAuthed(false);
      } finally {
        setAuthChecking(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function reloadForms() {
    setLoadingForms(true);
    try {
      setForms(await listPdfForms());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load forms");
    } finally {
      setLoadingForms(false);
    }
  }

  async function reloadOnboarding() {
    try {
      const ob = await getOnboarding();
      setOnboarding(ob && Object.keys(ob).length > 0 ? ob : null);
    } catch {
      setOnboarding(null);
    }
  }

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErr(null);
    try {
      const f = await uploadPdfForm(file);
      await reloadForms();
      router.push(`/pdf-copilot/${f.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setErr(null);
    try {
      await deletePdfForm(pendingDelete.id);
      setPendingDelete(null);
      await reloadForms();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  if (authChecking) {
    return <div className="p-8 text-[#627d98]">Checking session…</div>;
  }
  if (!authed) {
    return (
      <div className="p-8">
        <p className="text-[#334e68]">
          You need to be signed in to use PDF Copilot.{" "}
          <Link href="/" className="text-[#1f6f78] underline">
            Go to sign-in
          </Link>
          .
        </p>
      </div>
    );
  }

  // Summary of what the copilot can see right now (first few onboarding fields)
  const profileBits: Array<{ label: string; value: string }> = [];
  if (onboarding) {
    const add = (label: string, v: unknown) => {
      if (v === undefined || v === null || v === "") return;
      profileBits.push({ label, value: String(v) });
    };
    add("Name", onboarding.name);
    add("DOB", onboarding.date_of_birth);
    add("Sex", onboarding.sex);
    add("Nationality", onboarding.nationality);
    add("Place of birth", [onboarding.city_of_birth, onboarding.country_of_birth]
      .filter(Boolean).join(", ") || undefined);
    add("Occupation", onboarding.occupation);
    add("Passport #", onboarding.passport_number);
    add("Passport issuer", onboarding.passport_type);
    add("Passport issued", onboarding.passport_issue_date);
    add("Passport expires", onboarding.passport_expiry_date);
  }

  return (
    <div className="min-h-screen bg-[#f8f6f1] px-6 py-10 md:px-10">
      <div className="mx-auto max-w-6xl space-y-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.25em] text-[#1f6f78]">
              immigrai · pdf copilot
            </div>
            <h1 className="mt-2 text-3xl font-semibold text-[#102a43]">
              Fill official immigration PDFs with AI assistance
            </h1>
            <p className="mt-2 text-sm text-[#486581]">
              Upload any fillable PDF form. The copilot parses its fields,
              suggests values from your onboarding profile, and exports the
              filled PDF.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-lg border border-[#bcccdc] bg-white px-3 py-2 text-sm text-[#334e68] hover:border-[#1f6f78] hover:text-[#1f6f78]"
            >
              ← Back to dashboard
            </Link>
            <label className="rounded-lg bg-[#1f6f78] px-4 py-2 text-sm font-medium text-white hover:bg-[#15535a] cursor-pointer">
              {uploading ? "Uploading…" : "+ Upload PDF"}
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={onPick}
                disabled={uploading}
              />
            </label>
          </div>
        </div>

        {err && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {err}
          </div>
        )}

        {/* Onboarding data banner */}
        <section className="rounded-2xl border border-[#d9e2ec] bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold text-[#102a43]">
                What the copilot knows about you
              </h2>
              <p className="mt-1 text-xs text-[#627d98]">
                The AI uses the data from your main profile (filled during
                onboarding). To add or change anything, go update it there —
                everything syncs automatically.
              </p>

              {profileBits.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {profileBits.map((b) => (
                    <span
                      key={b.label}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#e6f2f3] px-3 py-1 text-xs text-[#0e4a50]"
                    >
                      <span className="font-medium">{b.label}:</span>
                      <span className="font-mono">{b.value}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-amber-700">
                  ⚠️ Your onboarding profile looks empty. Fill it in first so
                  the copilot has something to work with.
                </p>
              )}
            </div>
            <Link
              href="/"
              className="shrink-0 rounded-lg border border-[#1f6f78] px-3 py-2 text-sm font-medium text-[#1f6f78] hover:bg-[#e6f2f3]"
            >
              {profileBits.length > 0 ? "Edit profile" : "Fill profile"}
            </Link>
          </div>
        </section>

        {/* Forms list */}
        <section>
          <h2 className="mb-3 text-lg font-semibold text-[#102a43]">
            My forms
          </h2>

          {loadingForms ? (
            <div className="text-sm text-[#627d98]">Loading forms…</div>
          ) : forms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#bcccdc] bg-white p-10 text-center">
              <div className="mb-2 text-4xl">📄</div>
              <p className="text-[#486581]">
                No forms yet. Upload a PDF with fillable AcroForm fields to get
                started.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {forms.map((f) => (
                <div
                  key={f.id}
                  className="rounded-2xl border border-[#d9e2ec] bg-white p-4 shadow-sm transition hover:shadow-md"
                >
                  <Link href={`/pdf-copilot/${f.id}`} className="block">
                    <div className="truncate font-medium text-[#102a43]">
                      {f.name}
                    </div>
                    <div className="mt-1 truncate text-xs text-[#627d98]">
                      {f.original_filename}
                    </div>
                    <div className="mt-2 text-xs text-[#829ab1]">
                      {f.fields_schema.length} field(s) · updated{" "}
                      {new Date(f.updated_at).toLocaleString()}
                    </div>
                  </Link>
                  <div className="mt-3 flex gap-2">
                    <Link
                      href={`/pdf-copilot/${f.id}`}
                      className="rounded-md border border-[#1f6f78] px-2.5 py-1 text-xs font-medium text-[#1f6f78] hover:bg-[#e6f2f3]"
                    >
                      Open
                    </Link>
                    <button
                      type="button"
                      className="rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 hover:border-red-500 cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        setPendingDelete(f);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Delete confirmation modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          onClick={() => !deleting && setPendingDelete(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-[#102a43]">
              Delete this form?
            </h3>
            <p className="mt-2 text-sm text-[#486581]">
              You're about to delete{" "}
              <span className="font-medium text-[#102a43]">
                {pendingDelete.name}
              </span>
              {" "}({pendingDelete.original_filename}). This will remove the
              uploaded PDF and all your filled values. This action cannot be
              undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="rounded-lg border border-[#bcccdc] bg-white px-4 py-2 text-sm font-medium text-[#334e68] hover:bg-[#f0f4f8] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleting ? "Deleting…" : "Yes, delete it"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
