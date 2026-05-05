"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  generateTimelinePlanner,
  getLatestTimelinePlanner,
  me,
} from "@/app/lib/api";
import type {
  AuthUser,
  TimelineMilestone,
  TimelinePlannerReport,
} from "@/app/lib/types";

export default function TimelinePlannerPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [loadingLatest, setLoadingLatest] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [report, setReport] = useState<TimelinePlannerReport | null>(null);

  const milestones = useMemo<TimelineMilestone[]>(() => {
    return report?.milestones ?? [];
  }, [report]);

  useEffect(() => {
    async function bootstrap() {
      setLoadingUser(true);
      setError("");
      try {
        const currentUser = await me();
        setUser(currentUser);
        await loadLatestTimeline();
      } catch {
        setUser(null);
      } finally {
        setLoadingUser(false);
      }
    }

    bootstrap();
  }, []);

  async function loadLatestTimeline() {
    setLoadingLatest(true);
    setError("");
    try {
      const latest = await getLatestTimelinePlanner();
      setReport(latest);
    } catch {
      // No previous timeline is expected for first-time users.
    } finally {
      setLoadingLatest(false);
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    setError("");
    setSuccess("");

    try {
      const generated = await generateTimelinePlanner();
      setReport(generated);
      setSuccess("Your advised timeline is ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate timeline");
    } finally {
      setGenerating(false);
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
          <h1 className="text-2xl font-semibold text-[#102a43]">Timeline Planner</h1>
          <p className="mt-2 text-sm text-[#486581]">
            Please sign in first to generate your stage-based immigration timeline.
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
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#1f6f78]">
                immigrai
              </p>
              <h1 className="mt-2 text-2xl font-semibold text-[#102a43]">
                Timeline Planner
              </h1>
              <p className="mt-2 text-sm text-[#486581]">
                Generate a stage-based action timeline from your selected visa and profile.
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
                href="/visa-suggestion"
                className="rounded-xl border border-[#bcccdc] px-4 py-2 text-sm font-medium text-[#334e68]"
              >
                Go to Visa Suggestion
              </Link>
              <Link
                href="/job-hunting"
                className="rounded-xl border border-[#bcccdc] px-4 py-2 text-sm font-medium text-[#334e68]"
              >
                Go to Job Hunting
              </Link>
              <Link
                href="/house-searching"
                className="rounded-xl border border-[#bcccdc] px-4 py-2 text-sm font-medium text-[#334e68]"
              >
                Go to House Searching
              </Link>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={generating}
                className="rounded-xl bg-[#1f6f78] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#185962] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {generating ? "Generating timeline..." : "Generate advised Timeline"}
              </button>
            </div>
          </div>

          <p className="mt-3 text-xs text-[#627d98]">Signed in as {user.email}</p>
          {loadingLatest ? (
            <p className="mt-2 text-sm text-[#486581]">Checking your latest timeline...</p>
          ) : null}
          {success ? <p className="mt-2 text-sm text-[#1f6f78]">{success}</p> : null}
          {error ? <p className="mt-2 text-sm text-[#9b1c1c]">{error}</p> : null}
        </section>

        {report ? (
          <>
            <section className="rounded-3xl border border-[#c5d4e3] bg-white p-6">
              <h2 className="text-lg font-semibold text-[#102a43]">Your Immigration Timeline</h2>
              <p className="mt-1 text-sm text-[#486581]">
                AI-generated plan for {report.visa_type ?? "selected visa"}
                {report.country ? ` to ${report.country}` : ""}
              </p>

              <div className="mt-4 grid gap-3 md:grid-cols-3">
                <SummaryCard title="Estimated Completion" value={report.estimated_completion ?? "TBC"} />
                <SummaryCard title="Total Milestones" value={String(milestones.length)} />
                <SummaryCard title="Status" value={report.status ?? "Active"} />
              </div>

              {report.notes ? (
                <p className="mt-4 rounded-xl bg-[#f4f7ff] px-4 py-3 text-sm text-[#334e68]">
                  {report.notes}
                </p>
              ) : null}
            </section>

            <section className="grid gap-4">
              {milestones.map((milestone, index) => (
                <article
                  key={milestone.id ?? `milestone-${index}`}
                  className="rounded-3xl border border-[#d9e2ec] bg-white p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-semibold text-[#102a43]">
                        {index + 1}. {milestone.title ?? "Milestone"}
                      </h3>
                      <p className="mt-1 text-sm text-[#486581]">{milestone.description ?? ""}</p>
                    </div>
                    <div className="text-right text-sm">
                      <p className="font-semibold text-[#243b53]">{milestone.status ?? "Pending"}</p>
                      <p className="text-[#627d98]">{milestone.priority ?? "Medium"} Priority</p>
                      <p className="text-[#627d98]">
                        {formatDate(milestone.start_date)} - {formatDate(milestone.end_date)}
                      </p>
                    </div>
                  </div>

                  {(milestone.required_documents ?? []).length > 0 ? (
                    <div className="mt-4">
                      <p className="text-sm font-semibold text-[#243b53]">Required Documents</p>
                      <ul className="mt-2 grid gap-1 text-sm text-[#334e68]">
                        {(milestone.required_documents ?? []).map((document, docIndex) => (
                          <li key={`doc-${index}-${docIndex}`}>- {document}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {(milestone.sub_steps ?? []).length > 0 ? (
                    <div className="mt-4">
                      <p className="text-sm font-semibold text-[#243b53]">Action Steps</p>
                      <div className="mt-2 grid gap-2">
                        {(milestone.sub_steps ?? []).map((step, stepIndex) => (
                          <div
                            key={step.id ?? `step-${index}-${stepIndex}`}
                            className="rounded-xl border border-[#e4e7ec] bg-[#f8fafc] p-3"
                          >
                            <p className="text-sm font-semibold text-[#243b53]">{step.title ?? "Step"}</p>
                            <p className="text-xs text-[#627d98]">{formatDate(step.date)}</p>
                            <p className="mt-1 text-sm text-[#486581]">{step.description ?? ""}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </article>
              ))}
            </section>
          </>
        ) : (
          <section className="rounded-3xl border border-dashed border-[#9fb3c8] bg-white/70 p-10 text-center">
            <p className="text-lg font-semibold text-[#243b53]">No timeline generated yet</p>
            <p className="mt-2 text-sm text-[#627d98]">
              Click Generate advised Timeline to create your stage-by-stage plan.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

function SummaryCard({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#d9e2ec] bg-[#fbfcff] p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#627d98]">{title}</p>
      <p className="mt-2 text-lg font-semibold text-[#243b53]">{value}</p>
    </div>
  );
}

function formatDate(value?: string) {
  if (!value) {
    return "TBC";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString();
}
