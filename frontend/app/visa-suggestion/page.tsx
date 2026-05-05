"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  fetchConsultantVideoFile,
  generateConsultantVideo,
  getLatestConsultantVideo,
  generateVisaSuggestion,
  getLatestVisaSuggestion,
  me,
  selectVisaSuggestion,
} from "@/app/lib/api";
import type {
  AuthUser,
  NextStep,
  RecommendedVisa,
  TimelinePhase,
  VisaSuggestionReport,
} from "@/app/lib/types";

export default function VisaSuggestionPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [loadingLatest, setLoadingLatest] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [report, setReport] = useState<VisaSuggestionReport | null>(null);
  const [selectedVisaIndex, setSelectedVisaIndex] = useState(0);
  const [savingSelectionIndex, setSavingSelectionIndex] = useState<number | null>(null);
  const [savedVisaType, setSavedVisaType] = useState<string | null>(null);
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFileName, setVideoFileName] = useState("consultant_video.mp4");

  const selectedVisa = useMemo<RecommendedVisa | undefined>(() => {
    return report?.recommended_visas?.[selectedVisaIndex];
  }, [report, selectedVisaIndex]);

  const sortedNextSteps = useMemo<NextStep[]>(() => {
    return [...(report?.next_steps ?? [])].sort(
      (a, b) => (a.step ?? 999) - (b.step ?? 999),
    );
  }, [report]);

  const timelinePhases = useMemo<TimelinePhase[]>(() => {
    return report?.immigration_timeline?.phases ?? [];
  }, [report]);

  useEffect(() => {
    async function bootstrap() {
      setLoadingUser(true);
      setError("");
      try {
        const currentUser = await me();
        setUser(currentUser);
        await loadLatestReport();
        await loadLatestConsultantVideo();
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
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  async function loadLatestReport() {
    setLoadingLatest(true);
    setError("");
    try {
      const latest = await getLatestVisaSuggestion();
      setReport(latest);
      setSelectedVisaIndex(0);
    } catch {
      // No previous report is expected for new users.
    } finally {
      setLoadingLatest(false);
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    setError("");
    setSuccess("");

    try {
      const generated = await generateVisaSuggestion();
      setReport(generated);
      setSelectedVisaIndex(0);
      setSavedVisaType(null);
      setSuccess("Your recommended visa pathways are ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate report");
    } finally {
      setGenerating(false);
    }
  }

  async function loadLatestConsultantVideo() {
    try {
      const latest = await getLatestConsultantVideo();
      const videoBlob = await fetchConsultantVideoFile(latest.stream_url);
      const nextVideoUrl = URL.createObjectURL(videoBlob);
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
      setVideoUrl(nextVideoUrl);
      setVideoFileName(latest.file_name || "consultant_video.mp4");
    } catch {
      // It is expected that many users have not generated a consultant video yet.
    }
  }

  async function handleGenerateConsultantVideo() {
    setGeneratingVideo(true);
    setError("");
    setSuccess("");

    try {
      const generated = await generateConsultantVideo();
      const videoBlob = await fetchConsultantVideoFile(generated.stream_url);
      const nextVideoUrl = URL.createObjectURL(videoBlob);
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
      setVideoUrl(nextVideoUrl);
      setVideoFileName(generated.file_name || "consultant_video.mp4");
      setSuccess("Consultant video is ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate consultant video");
    } finally {
      setGeneratingVideo(false);
    }
  }

  async function handleSelectVisa(visa: RecommendedVisa, index: number) {
    if (!visa.visa_type) {
      setError("Cannot select visa because visa_type is missing.");
      return;
    }

    setSavingSelectionIndex(index);
    setError("");
    setSuccess("");
    try {
      await selectVisaSuggestion({
        analysis_id: report?.analysis_id,
        visa,
      });
      setSavedVisaType(visa.visa_type);
      setSuccess(`Selected visa saved: ${visa.visa_type}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save selected visa");
    } finally {
      setSavingSelectionIndex(null);
    }
  }

  if (loadingUser) {
    return (
      <main className="mx-auto min-h-screen w-full max-w-6xl px-6 py-10 md:px-10">
        <p className="text-[#334e68]">Loading your profile...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto min-h-screen w-full max-w-6xl px-6 py-10 md:px-10">
        <div className="rounded-2xl border border-[#bcccdc] bg-white p-6">
          <h1 className="text-2xl font-semibold text-[#102a43]">Visa Suggestion</h1>
          <p className="mt-2 text-sm text-[#486581]">
            Please sign in first to generate recommendations from your profile.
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
                Recommended Visa Pathways
              </h1>
              <p className="mt-2 text-sm text-[#486581]">
                We use your profile and n8n AI workflow to generate a full immigration strategy report.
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
                {generating
                  ? "Generating report... (around 1 minute)"
                  : "Generate recommended visa pathway for me"}
              </button>
            </div>
          </div>

          <p className="mt-3 text-xs text-[#627d98]">Signed in as {user.email}</p>
          {loadingLatest ? (
            <p className="mt-2 text-sm text-[#486581]">Checking your latest report...</p>
          ) : null}
          {success ? <p className="mt-2 text-sm text-[#1f6f78]">{success}</p> : null}
          {error ? <p className="mt-2 text-sm text-[#9b1c1c]">{error}</p> : null}
        </section>

        {report ? (
          <>
            <section className="rounded-3xl border border-[#c5d4e3] bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#72cc98] bg-[#f1fbf5] p-4">
                <div>
                  <p className="text-sm font-semibold text-[#2f6d4b]">Currently Selected</p>
                  <p className="text-sm text-[#2f6d4b]">
                    {selectedVisa?.visa_type ?? "Top recommended pathway"}
                    {selectedVisa?.country ? ` - ${selectedVisa.country}` : ""}
                  </p>
                </div>
                <p className="text-sm font-semibold text-[#2f6d4b]">
                  {selectedVisa?.eligibility_score ?? report.eligibility_assessment?.overall_score ?? 0}% Eligibility
                </p>
              </div>

              <div className="mt-4 grid gap-3">
                {(report.recommended_visas ?? []).map((visa, index) => (
                  <div
                    key={`${visa.visa_type ?? "visa"}-${index}`}
                    onClick={() => setSelectedVisaIndex(index)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      index === selectedVisaIndex
                        ? "border-[#628af8] bg-[#f4f7ff]"
                        : "border-[#d9e2ec] bg-[#fbfcff] hover:border-[#9fb3c8]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-lg font-semibold text-[#243b53]">
                          {visa.visa_type ?? "Unknown visa"}
                        </p>
                        <p className="text-sm text-[#486581]">{visa.country ?? "Unknown country"}</p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <p className="text-right text-sm font-semibold text-[#243b53]">
                          {visa.eligibility_score ?? 0}%
                        </p>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleSelectVisa(visa, index);
                          }}
                          disabled={savingSelectionIndex === index}
                          className="rounded-lg bg-[#1f6f78] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#185962] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {savingSelectionIndex === index ? "Saving..." : "Select this visa"}
                        </button>
                        {savedVisaType && savedVisaType === visa.visa_type ? (
                          <p className="text-xs font-medium text-[#1f6f78]">Selected</p>
                        ) : null}
                      </div>
                    </div>
                    <ul className="mt-3 grid gap-1 text-sm text-[#334e68]">
                      {(visa.reasons ?? []).slice(0, 3).map((reason, reasonIndex) => (
                        <li key={`${index}-${reasonIndex}`}>- {reason}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div className="mt-5 rounded-2xl border border-[#d9e2ec] bg-[#f8fafc] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-[#243b53]">Consultant Video Generator</h3>
                    <p className="text-sm text-[#486581]">
                      Generate a professional visa consulting video based on this report.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateConsultantVideo}
                    disabled={generatingVideo}
                    className="rounded-xl bg-[#eb7d3b] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#d66a2d] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {generatingVideo ? "Generating video... (up to 20 min)" : "Get consultant video"}
                  </button>
                </div>

                {generatingVideo ? (
                  <p className="mt-3 rounded-xl border border-[#f7d9bf] bg-[#fff4ea] px-3 py-2 text-sm text-[#9c4a1a]">
                    Your consultant video is being generated now. Please wait on this page until the workflow returns the video.
                  </p>
                ) : null}

                {videoUrl ? (
                  <div className="mt-4 rounded-xl border border-[#d9e2ec] bg-white p-3">
                    <div className="mb-3 flex items-center justify-end">
                      <a
                        href={videoUrl}
                        download={videoFileName}
                        className="rounded-lg bg-[#1f6f78] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#185962]"
                      >
                        Download video
                      </a>
                    </div>
                    <video controls className="w-full rounded-lg border border-[#e4e7ec]" src={videoUrl} />
                  </div>
                ) : null}
              </div>
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-3xl border border-[#c5d4e3] bg-white p-6">
                <h2 className="text-xl font-semibold text-[#102a43]">Eligibility Assessment</h2>
                <p className="mt-1 text-sm text-[#486581]">Your immigration profile strength</p>
                <p className="mt-3 text-4xl font-bold text-[#5f3dc4]">
                  {report.eligibility_assessment?.overall_score ?? 0}%
                </p>
                <p className="text-sm text-[#627d98]">Overall score</p>

                <h3 className="mt-5 text-sm font-semibold text-[#243b53]">Strengths</h3>
                <ul className="mt-2 grid gap-1 text-sm text-[#334e68]">
                  {(report.eligibility_assessment?.strengths ?? []).map((item, idx) => (
                    <li key={`s-${idx}`}>- {item}</li>
                  ))}
                </ul>

                <h3 className="mt-5 text-sm font-semibold text-[#243b53]">Areas to Improve</h3>
                <ul className="mt-2 grid gap-1 text-sm text-[#334e68]">
                  {(report.eligibility_assessment?.improvement_areas ?? []).map((item, idx) => (
                    <li key={`i-${idx}`}>
                      - {item.area ?? "Improvement"}: {item.target ?? "No target provided"}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-3xl border border-[#c5d4e3] bg-white p-6">
                <h2 className="text-xl font-semibold text-[#102a43]">Next Steps</h2>
                <p className="mt-1 text-sm text-[#486581]">Your action plan to move forward</p>
                <div className="mt-4 grid gap-3">
                  {sortedNextSteps.map((step, idx) => (
                    <div
                      key={`step-${idx}`}
                      className="rounded-2xl border border-[#e4e7ec] bg-[#f8fafc] p-3"
                    >
                      <p className="text-sm font-semibold text-[#243b53]">
                        {step.step ?? idx + 1}. {step.action ?? "Action"}
                      </p>
                      <p className="text-xs text-[#627d98]">Deadline: {step.deadline ?? "TBC"}</p>
                      <p className="mt-1 text-sm text-[#486581]">{step.description ?? ""}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section className="rounded-3xl border border-[#c5d4e3] bg-white p-6">
              <h2 className="text-xl font-semibold text-[#102a43]">Immigration Timeline</h2>
              <p className="mt-1 text-sm text-[#486581]">
                Estimated duration: {report.immigration_timeline?.total_duration ?? "TBC"}
              </p>
              <div className="mt-5 grid gap-5">
                {timelinePhases.map((phase, phaseIndex) => (
                  <div key={`phase-${phaseIndex}`} className="rounded-2xl border border-[#e4e7ec] p-4">
                    <p className="text-base font-semibold text-[#243b53]">
                      {phaseIndex + 1}. {phase.phase ?? "Phase"}
                    </p>
                    <p className="text-xs text-[#627d98]">Duration: {phase.duration ?? "TBC"}</p>
                    <ul className="mt-2 grid gap-1 text-sm text-[#334e68]">
                      {(phase.tasks ?? []).map((task, taskIndex) => (
                        <li key={`task-${phaseIndex}-${taskIndex}`}>
                          - {task.task ?? "Task"} ({task.deadline ?? "No deadline"})
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-3xl border border-[#c5d4e3] bg-white p-6">
                <h2 className="text-xl font-semibold text-[#102a43]">Consolidated Strategy</h2>
                <p className="mt-1 text-sm text-[#486581]">
                  Citizenship path: {report.path_to_citizenship?.total_time ?? "TBC"}
                </p>
                <ul className="mt-3 grid gap-2 text-sm text-[#334e68]">
                  {(report.path_to_citizenship?.stages ?? []).map((stage, idx) => (
                    <li key={`stage-${idx}`}>
                      - {stage.stage ?? "Stage"}: {stage.duration ?? "TBC"}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-3xl border border-[#c5d4e3] bg-white p-6">
                <h2 className="text-xl font-semibold text-[#102a43]">Alternative Paths</h2>
                <ul className="mt-3 grid gap-2 text-sm text-[#334e68]">
                  {(report.alternative_paths ?? []).map((path, idx) => (
                    <li key={`alt-${idx}`}>
                      <p className="font-semibold text-[#243b53]">{path.path ?? "Alternative path"}</p>
                      <p>{path.description ?? ""}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </>
        ) : (
          <section className="rounded-3xl border border-dashed border-[#9fb3c8] bg-white/70 p-10 text-center">
            <p className="text-lg font-semibold text-[#243b53]">No report generated yet</p>
            <p className="mt-2 text-sm text-[#627d98]">
              Click the generate button above to trigger the visa suggestion workflow.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
