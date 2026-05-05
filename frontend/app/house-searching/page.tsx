"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  generateHouseRecommendation,
  getLatestHouseRecommendation,
  me,
} from "@/app/lib/api";
import type {
  AuthUser,
  HouseRecommendationReport,
  HouseSuggestion,
} from "@/app/lib/types";

export default function HouseSearchingPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [loadingLatest, setLoadingLatest] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [targetedCity, setTargetedCity] = useState("");
  const [budget, setBudget] = useState("");
  const [numberOfPeople, setNumberOfPeople] = useState("1");
  const [hasChildren, setHasChildren] = useState(false);
  const [report, setReport] = useState<HouseRecommendationReport | null>(null);

  const suggestions = useMemo<HouseSuggestion[]>(() => {
    return report?.house_suggestions ?? [];
  }, [report]);

  useEffect(() => {
    async function bootstrap() {
      setLoadingUser(true);
      setError("");
      try {
        const currentUser = await me();
        setUser(currentUser);
        await loadLatestHouseRecommendation();
      } catch {
        setUser(null);
      } finally {
        setLoadingUser(false);
      }
    }

    bootstrap();
  }, []);

  async function loadLatestHouseRecommendation() {
    setLoadingLatest(true);
    setError("");
    try {
      const latest = await getLatestHouseRecommendation();
      setReport(latest);
    } catch {
      // No previous report is expected for first-time users.
    } finally {
      setLoadingLatest(false);
    }
  }

  async function handleGenerate() {
    if (!targetedCity.trim()) {
      setError("Please input your targeted city.");
      return;
    }

    if (!budget.trim()) {
      setError("Please input your budget.");
      return;
    }

    const parsedPeople = Number(numberOfPeople);
    if (!Number.isFinite(parsedPeople) || parsedPeople <= 0) {
      setError("Please input a valid number of people (greater than 0).");
      return;
    }

    setGenerating(true);
    setError("");
    setSuccess("");

    try {
      const generated = await generateHouseRecommendation({
        targeted_city: targetedCity.trim(),
        budget: budget.trim(),
        number_of_people: parsedPeople,
        has_children: hasChildren,
      });
      setReport(generated);
      setSuccess("House recommendations are ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate house recommendations");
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
          <h1 className="text-2xl font-semibold text-[#102a43]">House Searching</h1>
          <p className="mt-2 text-sm text-[#486581]">
            Please sign in first to get house recommendations.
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
              <h1 className="mt-2 text-2xl font-semibold text-[#102a43]">House Searching</h1>
              <p className="mt-2 text-sm text-[#486581]">
                Enter your target city and monthly budget to get rental accommodation suggestions.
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
                href="/job-hunting"
                className="rounded-xl border border-[#bcccdc] px-4 py-2 text-sm font-medium text-[#334e68]"
              >
                Go to Job Hunting
              </Link>
            </div>
          </div>

          <p className="mt-3 text-xs text-[#627d98]">Signed in as {user.email}</p>
          {loadingLatest ? (
            <p className="mt-2 text-sm text-[#486581]">Checking your latest house recommendations...</p>
          ) : null}

          <div className="mt-5 grid gap-3 md:grid-cols-[1fr_1fr_180px_220px_auto] md:items-end">
            <label className="grid gap-1 text-sm">
              <span className="font-medium text-[#334e68]">Targeted City</span>
              <input
                type="text"
                placeholder="e.g. Manchester"
                value={targetedCity}
                onChange={(event) => setTargetedCity(event.target.value)}
                className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
              />
            </label>

            <label className="grid gap-1 text-sm">
              <span className="font-medium text-[#334e68]">Budget (monthly)</span>
              <input
                type="text"
                placeholder="e.g. £1200 pcm"
                value={budget}
                onChange={(event) => setBudget(event.target.value)}
                className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
              />
            </label>

            <label className="grid gap-1 text-sm">
              <span className="font-medium text-[#334e68]">Number of People</span>
              <input
                type="number"
                min={1}
                step={1}
                value={numberOfPeople}
                onChange={(event) => setNumberOfPeople(event.target.value)}
                className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
              />
            </label>

            <label className="grid gap-2 text-sm">
              <span className="font-medium text-[#334e68]">Children in Household</span>
              <select
                value={hasChildren ? "yes" : "no"}
                onChange={(event) => setHasChildren(event.target.value === "yes")}
                className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </label>

            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="rounded-xl bg-[#1f6f78] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#185962] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {generating ? "Finding houses... (up to 10 min)" : "Find my dream house"}
            </button>
          </div>

          {success ? <p className="mt-3 text-sm text-[#1f6f78]">{success}</p> : null}
          {error ? <p className="mt-3 text-sm text-[#9b1c1c]">{error}</p> : null}
        </section>

        {report ? (
          <section className="rounded-3xl border border-[#c5d4e3] bg-white p-6">
            <h2 className="text-xl font-semibold text-[#102a43]">Accommodation Suggestions</h2>
            <p className="mt-1 text-sm text-[#486581]">
              Generated at {formatDateTime(report.generated_at)}
            </p>
            {report.notes ? (
              <p className="mt-3 rounded-xl bg-[#f4f7ff] px-4 py-3 text-sm text-[#334e68]">{report.notes}</p>
            ) : null}

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {suggestions.map((house, index) => (
                <article
                  key={`${house.house_name ?? "house"}-${index}`}
                  className="rounded-2xl border border-[#d9e2ec] bg-[#fbfcff] p-4"
                >
                  <h3 className="text-lg font-semibold text-[#243b53]">
                    {house.house_name ?? "Suggested property"}
                  </h3>
                  <p className="mt-1 text-sm text-[#486581]">
                    {house.address ?? "Address unavailable"}
                    {house.MapLink ? (
                      <>
                        {" "}
                        <a
                          href={house.MapLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#1f6f78] underline decoration-[#1f6f78]/50 underline-offset-2 hover:text-[#185962]"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="h-4 w-4"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" />
                            <circle cx="12" cy="10" r="2.5" />
                          </svg>
                          <span>Street View</span>
                        </a>
                      </>
                    ) : null}
                  </p>
                  <p className="mt-2 text-sm font-semibold text-[#1f6f78]">Budget: {house.budget ?? "N/A"}</p>
                  <p className="mt-2 text-sm text-[#334e68]">
                    {house.reason_why_suitable ?? house.reason_why_affordability ?? "No reason provided"}
                  </p>

                  {house.youtube_url ? (
                    <div className="mt-3 overflow-hidden rounded-xl border border-[#d9e2ec]">
                      <iframe
                        src={toYoutubeEmbedUrl(house.youtube_url)}
                        title={`YouTube preview ${index + 1}`}
                        className="h-52 w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                      />
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        ) : (
          <section className="rounded-3xl border border-dashed border-[#9fb3c8] bg-white/70 p-10 text-center">
            <p className="text-lg font-semibold text-[#243b53]">No house recommendation generated yet</p>
            <p className="mt-2 text-sm text-[#627d98]">
              Enter city and budget, then click Find my dream house.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

function toYoutubeEmbedUrl(url: string) {
  try {
    const parsed = new URL(url);

    if (parsed.hostname.includes("youtu.be")) {
      const videoId = parsed.pathname.replace("/", "").trim();
      return videoId ? `https://www.youtube.com/embed/${videoId}` : url;
    }

    if (parsed.hostname.includes("youtube.com")) {
      const videoId = parsed.searchParams.get("v");
      return videoId ? `https://www.youtube.com/embed/${videoId}` : url;
    }

    return url;
  } catch {
    return url;
  }
}

function formatDateTime(value?: string) {
  if (!value) {
    return "TBC";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}
