"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  fetchJobHuntingPresentationFile,
  fetchJobHuntingPreviewPdf,
  generateJobHuntingPresentation,
  me,
} from "@/app/lib/api";
import type { AuthUser } from "@/app/lib/types";

export default function JobHuntingPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [pptBlobUrl, setPptBlobUrl] = useState<string | null>(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [pptFileName, setPptFileName] = useState("job_hunting_presentation.pptx");

  const fileSizeText = useMemo(() => {
    if (!resumeFile) {
      return "";
    }
    const mb = resumeFile.size / (1024 * 1024);
    return `${mb.toFixed(2)} MB`;
  }, [resumeFile]);

  useEffect(() => {
    async function bootstrap() {
      setLoadingUser(true);
      setError("");
      try {
        const currentUser = await me();
        setUser(currentUser);
      } catch {
        setUser(null);
      } finally {
        setLoadingUser(false);
      }
    }

    bootstrap();
  }, []);

  useEffect(() => {
    return () => {
      if (pptBlobUrl) {
        URL.revokeObjectURL(pptBlobUrl);
      }
      if (previewPdfUrl) {
        URL.revokeObjectURL(previewPdfUrl);
      }
    };
  }, [pptBlobUrl, previewPdfUrl]);

  async function handleGenerate() {
    if (!resumeFile) {
      setError("Please upload a PDF resume first.");
      return;
    }

    if (!resumeFile.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF resume files are supported.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      const result = await generateJobHuntingPresentation(resumeFile);

      if (pptBlobUrl) {
        URL.revokeObjectURL(pptBlobUrl);
      }
      if (previewPdfUrl) {
        URL.revokeObjectURL(previewPdfUrl);
      }

      const pptBlob = await fetchJobHuntingPresentationFile(result.download_url);
      const nextPptUrl = URL.createObjectURL(pptBlob);
      setPptBlobUrl(nextPptUrl);
      setPptFileName(result.file_name || "job_hunting_presentation.pptx");

      if (result.preview_pdf_url) {
        const pdfBlob = await fetchJobHuntingPreviewPdf(result.preview_pdf_url);
        const nextPdfUrl = URL.createObjectURL(pdfBlob);
        setPreviewPdfUrl(nextPdfUrl);
      } else {
        setPreviewPdfUrl(null);
      }

      setSuccess(
        `${result.message}. ${result.conversion_message}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate presentation");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingUser) {
    return (
      <main className="mx-auto min-h-screen w-full max-w-7xl px-6 py-10 md:px-10">
        <p className="text-[#334e68]">Loading your profile...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto min-h-screen w-full max-w-7xl px-6 py-10 md:px-10">
        <div className="rounded-2xl border border-[#bcccdc] bg-white p-6">
          <h1 className="text-2xl font-semibold text-[#102a43]">Destination Job Hunting</h1>
          <p className="mt-2 text-sm text-[#486581]">
            Please sign in first to generate a job hunting presentation from your resume.
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-xl bg-[#1f6f78] px-4 py-2 text-sm font-medium text-white"
          >
            Go to Sign In
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#f8f6f1] px-6 py-10 md:px-10">
      <div className="pointer-events-none absolute left-4 top-10 h-[220px] w-[220px] rounded-full bg-[#1f6f78]/15 blur-3xl" />
      <div className="pointer-events-none absolute right-0 top-20 h-[300px] w-[300px] rounded-full bg-[#eb7d3b]/15 blur-3xl" />

      <main className="relative mx-auto flex w-full max-w-7xl flex-col gap-6">
        <section className="rounded-3xl border border-[#c5d4e3] bg-white p-6 shadow-[0_20px_70px_-35px_rgba(16,42,67,0.5)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#1f6f78]">immigrai</p>
              <h1 className="mt-2 text-2xl font-semibold text-[#102a43]">Destination Job Hunting</h1>
              <p className="mt-2 text-sm text-[#486581]">
                Upload your resume in PDF format. We will generate a job suggestion PowerPoint for your destination country.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href="/"
                className="rounded-xl border border-[#bcccdc] px-4 py-2 text-sm font-medium text-[#334e68]"
              >
                Back to Profile
              </Link>
              <Link
                href="/timeline-planner"
                className="rounded-xl border border-[#bcccdc] px-4 py-2 text-sm font-medium text-[#334e68]"
              >
                Go to Timeline Planner
              </Link>
              <Link
                href="/house-searching"
                className="rounded-xl border border-[#bcccdc] px-4 py-2 text-sm font-medium text-[#334e68]"
              >
                Go to House Searching
              </Link>
            </div>
          </div>

          <p className="mt-3 text-xs text-[#627d98]">Signed in as {user.email}</p>

          <div className="mt-5 grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-[#334e68]">Resume (PDF only)</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setResumeFile(file);
                  setError("");
                }}
                className="rounded-xl border border-[#bcccdc] px-3 py-2 text-sm text-[#334e68]"
              />
              {resumeFile ? (
                <span className="text-xs text-[#627d98]">
                  Selected: {resumeFile.name} ({fileSizeText})
                </span>
              ) : null}
            </label>

            <button
              type="button"
              onClick={handleGenerate}
              disabled={submitting}
              className="rounded-xl bg-[#1f6f78] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#185962] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Generating presentation... (up to 15 min)" : "Generate Job Hunting Presentation"}
            </button>
          </div>

          {success ? <p className="mt-3 text-sm text-[#1f6f78]">{success}</p> : null}
          {error ? <p className="mt-3 text-sm text-[#9b1c1c]">{error}</p> : null}
        </section>

        {pptBlobUrl ? (
          <section className="rounded-3xl border border-[#c5d4e3] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-[#102a43]">Generated Presentation</h2>
              <a
                href={pptBlobUrl}
                download={pptFileName}
                className="rounded-xl bg-[#eb7d3b] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#d66a2d]"
              >
                Download .pptx
              </a>
            </div>

            <p className="mt-2 text-sm text-[#627d98]">{pptFileName}</p>

            <div className="mt-4 rounded-2xl border border-[#d9e2ec] bg-[#f8fafc] p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-[#627d98]">Preview</p>
              {previewPdfUrl ? (
                <iframe
                  src={previewPdfUrl}
                  title="Generated Job Hunting Presentation Preview"
                  className="h-[520px] w-full rounded-xl border border-[#e4e7ec]"
                />
              ) : (
                <div className="rounded-xl border border-[#e4e7ec] bg-white p-4 text-sm text-[#627d98]">
                  Preview PDF is not available yet on this environment. Download the .pptx file above.
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="rounded-3xl border border-dashed border-[#9fb3c8] bg-white/70 p-10 text-center">
            <p className="text-lg font-semibold text-[#243b53]">No presentation generated yet</p>
            <p className="mt-2 text-sm text-[#627d98]">
              Upload your PDF resume and generate your job-hunting PowerPoint.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
