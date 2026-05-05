"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  getOnboarding,
  login,
  logout,
  me,
  register,
  updateOnboarding,
} from "@/app/lib/api";
import type { AuthUser, OnboardingPayload } from "@/app/lib/types";

type AuthMode = "register" | "login";

const initialOnboarding: OnboardingPayload = {
  name: "",
  age: undefined,
  nationality: "",
  education: "",
  occupation: "",
  work_experience: undefined,
  income: "",
  wealth: "",
  language_test: {
    test_type: "ielts",
    ielts: {
      listening: undefined,
      reading: undefined,
      writing: undefined,
      speaking: undefined,
      overall: undefined,
      test_date: null,
    },
    toefl: null,
  },
  family_status: "",
  immigration_goals: "",
  timeline: "",
  // Personal documents (PDF Copilot source)
  date_of_birth: "",
  city_of_birth: "",
  country_of_birth: "",
  sex: "",
  passport_number: "",
  passport_type: "",
  passport_issue_date: "",
  passport_expiry_date: "",
};

// Used by the Sex dropdown.
const SEX_OPTIONS = ["Male", "Female", "Non-binary"] as const;

// Passport is identified by the country/region that issued it. BNO is split
// out because its holders' nationality is distinct from the passport issuer.
const PASSPORT_TYPES = [
  "China (People's Republic of China)",
  "Hong Kong SAR (HKSAR)",
  "Hong Kong — BNO (British National Overseas)",
  "Macao SAR",
  "Taiwan",
  "United States",
  "United Kingdom",
  "Canada",
  "Australia",
  "New Zealand",
  "Singapore",
  "Malaysia",
  "Japan",
  "South Korea",
  "India",
  "Philippines",
  "Vietnam",
  "Indonesia",
  "Thailand",
  "Germany",
  "France",
  "Other",
] as const;

export default function Home() {
  const [authMode, setAuthMode] = useState<AuthMode>("register");
  const [authLoading, setAuthLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [user, setUser] = useState<AuthUser | null>(null);

  const [authForm, setAuthForm] = useState({
    email: "",
    full_name: "",
    password: "",
  });

  const [onboardingForm, setOnboardingForm] =
    useState<OnboardingPayload>(initialOnboarding);

  const statusText = useMemo(() => {
    if (profileLoading) {
      return "Checking your session...";
    }
    if (saving) {
      return "Saving your profile...";
    }
    return "";
  }, [profileLoading, saving]);

  useEffect(() => {
    loadCurrentUser();
  }, []);

  async function loadCurrentUser() {
    setProfileLoading(true);
    setError("");
    try {
      const currentUser = await me();
      setUser(currentUser);

      const existingOnboarding = await getOnboarding();
      if (Object.keys(existingOnboarding ?? {}).length > 0) {
        setOnboardingForm({
          ...initialOnboarding,
          ...existingOnboarding,
          language_test: {
            ...initialOnboarding.language_test,
            ...existingOnboarding.language_test,
            ielts: {
              ...initialOnboarding.language_test?.ielts,
              ...existingOnboarding.language_test?.ielts,
            },
          },
        });
      }
    } catch {
      setUser(null);
    } finally {
      setProfileLoading(false);
    }
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthLoading(true);
    setError("");
    setSuccess("");

    try {
      if (authMode === "register") {
        await register({
          email: authForm.email,
          full_name: authForm.full_name,
          password: authForm.password,
        });
        setSuccess("Account created successfully. Continue onboarding below.");
      } else {
        await login({
          email: authForm.email,
          password: authForm.password,
        });
        setSuccess("Welcome back.");
      }
      await loadCurrentUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    setError("");
    setSuccess("");
    try {
      await logout();
      setUser(null);
      setOnboardingForm(initialOnboarding);
      setSuccess("You are logged out.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Logout failed");
    }
  }

  async function handleOnboardingSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      await updateOnboarding(onboardingForm);
      setSuccess("Your immigration profile is saved.");
      await loadCurrentUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#f8f6f1] px-6 py-10 md:px-10">
      <div className="pointer-events-none absolute left-0 top-0 h-[280px] w-[280px] rounded-full bg-[#1f6f78]/15 blur-3xl" />
      <div className="pointer-events-none absolute -right-10 top-20 h-[360px] w-[360px] rounded-full bg-[#eb7d3b]/20 blur-3xl" />

      <main className="relative mx-auto grid w-full max-w-6xl gap-8 md:grid-cols-5">
        <section className="rounded-3xl border border-[#1f6f78]/20 bg-white/85 p-6 shadow-[0_20px_80px_-35px_rgba(31,111,120,0.6)] backdrop-blur md:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#1f6f78]">
            immigrai
          </p>
          <h1 className="mt-4 text-3xl font-semibold leading-tight text-[#102a43]">
            Build your immigration plan with consultant-ready profile data.
          </h1>
          <p className="mt-4 text-sm leading-7 text-[#334e68]">
            Register with email and password, then complete your profile. Your
            data is stored in MongoDB under the immigrai users collection for
            advisor matching and pathway recommendations.
          </p>

          <div className="mt-8 rounded-2xl bg-[#102a43] p-4 text-[#f0f4f8]">
            <p className="text-xs uppercase tracking-[0.2em] text-[#9fb3c8]">
              Session
            </p>
            <p className="mt-2 text-sm">
              {user
                ? `Signed in as ${user.email}`
                : "No active session. Sign in to start or continue."}
            </p>
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="mt-4 rounded-xl bg-[#eb7d3b] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#d66a2d]"
              >
                Logout
              </button>
            ) : null}
          </div>
        </section>

        <section className="space-y-6 md:col-span-3">
          {!user ? (
            <form
              onSubmit={handleAuthSubmit}
              className="rounded-3xl border border-[#bcccdc] bg-white p-6 shadow-[0_20px_70px_-35px_rgba(16,42,67,0.5)]"
            >
              <div className="flex gap-2 rounded-xl bg-[#f0f4f8] p-1">
                <button
                  type="button"
                  onClick={() => setAuthMode("register")}
                  className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
                    authMode === "register"
                      ? "bg-white text-[#102a43]"
                      : "text-[#627d98]"
                  }`}
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode("login")}
                  className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
                    authMode === "login"
                      ? "bg-white text-[#102a43]"
                      : "text-[#627d98]"
                  }`}
                >
                  Login
                </button>
              </div>

              <div className="mt-5 grid gap-4">
                <label className="grid gap-1 text-sm">
                  <span className="font-medium text-[#334e68]">Email</span>
                  <input
                    required
                    type="email"
                    value={authForm.email}
                    onChange={(event) =>
                      setAuthForm((prev) => ({
                        ...prev,
                        email: event.target.value,
                      }))
                    }
                    className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
                  />
                </label>

                {authMode === "register" ? (
                  <label className="grid gap-1 text-sm">
                    <span className="font-medium text-[#334e68]">Full Name</span>
                    <input
                      required
                      type="text"
                      value={authForm.full_name}
                      onChange={(event) =>
                        setAuthForm((prev) => ({
                          ...prev,
                          full_name: event.target.value,
                        }))
                      }
                      className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
                    />
                  </label>
                ) : null}

                <label className="grid gap-1 text-sm">
                  <span className="font-medium text-[#334e68]">Password</span>
                  <input
                    required
                    type="password"
                    value={authForm.password}
                    onChange={(event) =>
                      setAuthForm((prev) => ({
                        ...prev,
                        password: event.target.value,
                      }))
                    }
                    className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
                  />
                </label>
              </div>

              <button
                disabled={authLoading}
                className="mt-6 rounded-xl bg-[#1f6f78] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#185962] disabled:cursor-not-allowed disabled:opacity-60"
                type="submit"
              >
                {authLoading
                  ? "Please wait..."
                  : authMode === "register"
                    ? "Create Account"
                    : "Sign In"}
              </button>
            </form>
          ) : null}

          {user ? (
            <form
              onSubmit={handleOnboardingSubmit}
              className="rounded-3xl border border-[#bcccdc] bg-white p-6 shadow-[0_20px_70px_-35px_rgba(16,42,67,0.5)]"
            >
              <h2 className="text-xl font-semibold text-[#102a43]">
                Basic Immigration Profile
              </h2>
              <p className="mt-1 text-sm text-[#627d98]">
                This information helps consultants evaluate suitable pathways.
              </p>

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <Field
                  label="Preferred Name"
                  value={onboardingForm.name ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({ ...prev, name: value }))
                  }
                />
                <Field
                  label="Age"
                  inputMode="numeric"
                  value={toStringValue(onboardingForm.age)}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({
                      ...prev,
                      age: toNumberOrUndefined(value),
                    }))
                  }
                />
                <Field
                  label="Nationality"
                  value={onboardingForm.nationality ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({
                      ...prev,
                      nationality: value,
                    }))
                  }
                />
                <Field
                  label="Education"
                  value={onboardingForm.education ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({ ...prev, education: value }))
                  }
                />
                <Field
                  label="Occupation"
                  value={onboardingForm.occupation ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({
                      ...prev,
                      occupation: value,
                    }))
                  }
                />
                <Field
                  label="Work Experience (years)"
                  inputMode="numeric"
                  value={toStringValue(onboardingForm.work_experience)}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({
                      ...prev,
                      work_experience: toNumberOrUndefined(value),
                    }))
                  }
                />
                <Field
                  label="Monthly Income Band"
                  value={onboardingForm.income ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({ ...prev, income: value }))
                  }
                />
                <Field
                  label="Available Wealth Band"
                  value={onboardingForm.wealth ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({ ...prev, wealth: value }))
                  }
                />
                <Field
                  label="Family Status"
                  value={onboardingForm.family_status ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({
                      ...prev,
                      family_status: value,
                    }))
                  }
                />
                <Field
                  label="Timeline"
                  value={onboardingForm.timeline ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({ ...prev, timeline: value }))
                  }
                />
              </div>

              <div className="mt-6 border-t border-[#d9e2ec] pt-5">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[#627d98]">
                  Personal Documents
                </h3>
                <p className="mt-1 text-xs text-[#829ab1]">
                  Used by the PDF Copilot to pre-fill official immigration
                  forms. Passport number is optional; the rest are required.
                </p>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  <span className="font-medium text-[#334e68]">
                    Date of Birth <span className="text-red-500">*</span>
                  </span>
                  <input
                    required
                    type="date"
                    value={onboardingForm.date_of_birth ?? ""}
                    onChange={(event) =>
                      setOnboardingForm((prev) => ({
                        ...prev,
                        date_of_birth: event.target.value,
                      }))
                    }
                    className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
                  />
                </label>

                <label className="grid gap-1 text-sm">
                  <span className="font-medium text-[#334e68]">
                    Sex <span className="text-red-500">*</span>
                  </span>
                  <select
                    required
                    value={onboardingForm.sex ?? ""}
                    onChange={(event) =>
                      setOnboardingForm((prev) => ({
                        ...prev,
                        sex: event.target.value,
                      }))
                    }
                    className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
                  >
                    <option value="">— Select —</option>
                    {SEX_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <Field
                  label="City of Birth *"
                  value={onboardingForm.city_of_birth ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({
                      ...prev,
                      city_of_birth: value,
                    }))
                  }
                />
                <Field
                  label="Country of Birth *"
                  value={onboardingForm.country_of_birth ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({
                      ...prev,
                      country_of_birth: value,
                    }))
                  }
                />

                <Field
                  label="Passport Number (optional)"
                  value={onboardingForm.passport_number ?? ""}
                  onChange={(value) =>
                    setOnboardingForm((prev) => ({
                      ...prev,
                      passport_number: value,
                    }))
                  }
                />

                <label className="grid gap-1 text-sm">
                  <span className="font-medium text-[#334e68]">
                    Passport Issuer (country/region) <span className="text-red-500">*</span>
                  </span>
                  <select
                    required
                    value={onboardingForm.passport_type ?? ""}
                    onChange={(event) =>
                      setOnboardingForm((prev) => ({
                        ...prev,
                        passport_type: event.target.value,
                      }))
                    }
                    className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
                  >
                    <option value="">— Select —</option>
                    {PASSPORT_TYPES.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1 text-sm">
                  <span className="font-medium text-[#334e68]">
                    Passport Issue Date <span className="text-red-500">*</span>
                  </span>
                  <input
                    required
                    type="date"
                    value={onboardingForm.passport_issue_date ?? ""}
                    onChange={(event) =>
                      setOnboardingForm((prev) => ({
                        ...prev,
                        passport_issue_date: event.target.value,
                      }))
                    }
                    className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
                  />
                </label>

                <label className="grid gap-1 text-sm">
                  <span className="font-medium text-[#334e68]">
                    Passport Expiry Date <span className="text-red-500">*</span>
                  </span>
                  <input
                    required
                    type="date"
                    value={onboardingForm.passport_expiry_date ?? ""}
                    onChange={(event) =>
                      setOnboardingForm((prev) => ({
                        ...prev,
                        passport_expiry_date: event.target.value,
                      }))
                    }
                    className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
                  />
                </label>
              </div>

              <div className="mt-6 border-t border-[#d9e2ec] pt-5">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[#627d98]">
                  Language Test (IELTS)
                </h3>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Field
                  label="IELTS Listening"
                  inputMode="decimal"
                  value={toStringValue(
                    onboardingForm.language_test?.ielts?.listening,
                  )}
                  onChange={(value) =>
                    updateIeltsValue("listening", toNumberOrUndefined(value))
                  }
                />
                <Field
                  label="IELTS Reading"
                  inputMode="decimal"
                  value={toStringValue(onboardingForm.language_test?.ielts?.reading)}
                  onChange={(value) =>
                    updateIeltsValue("reading", toNumberOrUndefined(value))
                  }
                />
                <Field
                  label="IELTS Writing"
                  inputMode="decimal"
                  value={toStringValue(onboardingForm.language_test?.ielts?.writing)}
                  onChange={(value) =>
                    updateIeltsValue("writing", toNumberOrUndefined(value))
                  }
                />
                <Field
                  label="IELTS Speaking"
                  inputMode="decimal"
                  value={toStringValue(onboardingForm.language_test?.ielts?.speaking)}
                  onChange={(value) =>
                    updateIeltsValue("speaking", toNumberOrUndefined(value))
                  }
                />
              </div>

              <label className="mt-5 grid gap-1 text-sm">
                <span className="font-medium text-[#334e68]">Immigration Goals</span>
                <textarea
                  rows={4}
                  value={onboardingForm.immigration_goals ?? ""}
                  onChange={(event) =>
                    setOnboardingForm((prev) => ({
                      ...prev,
                      immigration_goals: event.target.value,
                    }))
                  }
                  className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
                />
              </label>

              <button
                disabled={saving}
                className="mt-6 rounded-xl bg-[#eb7d3b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#d66a2d] disabled:cursor-not-allowed disabled:opacity-60"
                type="submit"
              >
                {saving ? "Saving..." : "Save Profile"}
              </button>

              <div className="mt-4 border-t border-[#d9e2ec] pt-4">
                <p className="text-sm text-[#486581]">
                  Ready to receive a full pathway report based on your profile?
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link
                    href="/visa-suggestion"
                    className="inline-block rounded-xl bg-[#1f6f78] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#185962]"
                  >
                    Go to Visa Suggestion
                  </Link>
                  <Link
                    href="/timeline-planner"
                    className="inline-block rounded-xl border border-[#1f6f78] px-4 py-2 text-sm font-semibold text-[#1f6f78] transition hover:bg-[#e6f2f3]"
                  >
                    Go to Timeline Planner
                  </Link>
                  <Link
                    href="/job-hunting"
                    className="inline-block rounded-xl border border-[#eb7d3b] px-4 py-2 text-sm font-semibold text-[#b8551f] transition hover:bg-[#fff2e9]"
                  >
                    Go to Job Hunting
                  </Link>
                  <Link
                    href="/house-searching"
                    className="inline-block rounded-xl border border-[#4b7f38] px-4 py-2 text-sm font-semibold text-[#2f5a22] transition hover:bg-[#eef8ea]"
                  >
                    Go to House Searching
                  </Link>
                  <Link
                    href="/pdf-copilot"
                    className="inline-block rounded-xl border border-[#6d28d9] px-4 py-2 text-sm font-semibold text-[#5b1fa8] transition hover:bg-[#f3eefe]"
                  >
                    Go to PDF Copilot
                  </Link>
                </div>
              </div>
            </form>
          ) : null}

          <div className="min-h-8 text-sm">
            {statusText ? <p className="text-[#486581]">{statusText}</p> : null}
            {error ? <p className="text-[#9b1c1c]">{error}</p> : null}
            {success ? <p className="text-[#1f6f78]">{success}</p> : null}
          </div>

          {!user ? (
            <button
              type="button"
              onClick={loadCurrentUser}
              className="text-sm font-medium text-[#1f6f78] underline underline-offset-2"
            >
              Already logged in from a previous session? Refresh profile.
            </button>
          ) : null}
        </section>
      </main>
    </div>
  );

  function updateIeltsValue(
    field: "listening" | "reading" | "writing" | "speaking",
    value: number | undefined,
  ) {
    setOnboardingForm((prev) => ({
      ...prev,
      language_test: {
        ...prev.language_test,
        test_type: "ielts",
        toefl: null,
        ielts: {
          ...prev.language_test?.ielts,
          [field]: value,
        },
      },
    }));
  }
}

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: "text" | "numeric" | "decimal";
};

function Field({ label, value, onChange, inputMode = "text" }: FieldProps) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-medium text-[#334e68]">{label}</span>
      <input
        value={value}
        inputMode={inputMode}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-xl border border-[#bcccdc] px-3 py-2 outline-none ring-[#1f6f78] focus:ring"
      />
    </label>
  );
}

function toNumberOrUndefined(value: string): number | undefined {
  if (!value.trim()) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function toStringValue(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value);
}
