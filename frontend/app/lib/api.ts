import type {
  AuthUser,
  HouseRecommendationReport,
  OnboardingPayload,
  PdfCopilotChatMessage,
  PdfCopilotChatResponse,
  PdfCopilotForm,
  PdfCopilotProviderInfo,
  PdfCopilotSuggestion,
  PdfCopilotValidationIssue,
  RecommendedVisa,
  TimelinePlannerReport,
  VisaSuggestionReport,
} from "@/app/lib/types";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api";

type ApiError = {
  detail?: string;
};

async function parseError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as ApiError;
    return data.detail ?? "Request failed";
  } catch {
    return "Request failed";
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function register(payload: {
  email: string;
  full_name: string;
  password: string;
}) {
  return request<{ message: string; email: string }>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function login(payload: { email: string; password: string }) {
  return request<{ message: string; email: string }>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function logout() {
  return request<{ message: string }>("/auth/logout", {
    method: "POST",
  });
}

export async function me() {
  return request<AuthUser>("/auth/me", {
    method: "GET",
  });
}

export async function getOnboarding() {
  return request<OnboardingPayload>("/onboarding/", {
    method: "GET",
  });
}

export async function updateOnboarding(payload: OnboardingPayload) {
  return request<{ message: string }>("/onboarding/", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function generateVisaSuggestion() {
  return request<VisaSuggestionReport>("/visa-suggestion/generate", {
    method: "POST",
  });
}

export async function getLatestVisaSuggestion() {
  return request<VisaSuggestionReport>("/visa-suggestion/latest", {
    method: "GET",
  });
}

export async function selectVisaSuggestion(payload: {
  analysis_id?: string;
  visa: RecommendedVisa;
  notes?: string;
}) {
  return request<{ message: string; user_email: string; visa_type: string }>(
    "/visa-suggestion/select",
    {
      method: "POST",
      body: JSON.stringify({
        analysis_id: payload.analysis_id,
        visa_type: payload.visa.visa_type,
        country: payload.visa.country,
        eligibility_score: payload.visa.eligibility_score,
        priority: payload.visa.priority,
        notes: payload.notes ?? "",
      }),
    },
  );
}

export async function generateTimelinePlanner() {
  return request<TimelinePlannerReport>("/timeline-planner/generate", {
    method: "POST",
  });
}

export async function getLatestTimelinePlanner() {
  return request<TimelinePlannerReport>("/timeline-planner/latest", {
    method: "GET",
  });
}

export async function generateJobHuntingPresentation(resumeFile: File): Promise<{
  message: string;
  job_id: string;
  file_name: string;
  download_url: string;
  preview_pdf_url: string | null;
  conversion_message: string;
}> {
  const formData = new FormData();
  formData.append("resume", resumeFile);

  const response = await fetch(`${API_BASE_URL}/job-hunting/generate`, {
    method: "POST",
    credentials: "include",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }

  return (await response.json()) as {
    message: string;
    job_id: string;
    file_name: string;
    download_url: string;
    preview_pdf_url: string | null;
    conversion_message: string;
  };
}

export async function fetchJobHuntingPresentationFile(downloadUrl: string) {
  const response = await fetch(`${API_BASE_URL}${downloadUrl.replace("/api", "")}`, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }

  return await response.blob();
}

export async function fetchJobHuntingPreviewPdf(previewUrl: string) {
  const response = await fetch(`${API_BASE_URL}${previewUrl.replace("/api", "")}`, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }

  return await response.blob();
}

export async function generateHouseRecommendation(payload: {
  targeted_city: string;
  budget: string;
  number_of_people: number;
  has_children: boolean;
}) {
  return request<HouseRecommendationReport>("/house-recommendation/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getLatestHouseRecommendation() {
  return request<HouseRecommendationReport>("/house-recommendation/latest", {
    method: "GET",
  });
}

export async function generateConsultantVideo() {
  return request<{
    message: string;
    video_id: string;
    file_name: string;
    stream_url: string;
    download_url: string;
  }>("/consultant-video/generate", {
    method: "POST",
  });
}

export async function getLatestConsultantVideo() {
  return request<{
    video_id: string;
    file_name: string;
    stream_url: string;
    download_url: string;
  }>("/consultant-video/latest", {
    method: "GET",
  });
}

export async function fetchConsultantVideoFile(streamUrl: string) {
  const response = await fetch(`${API_BASE_URL}${streamUrl.replace("/api", "")}`, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }

  return await response.blob();
}

// =============================================================================
// PDF Copilot
// =============================================================================

const COPILOT = "/pdf-copilot";

export async function getCopilotProvider() {
  return request<PdfCopilotProviderInfo>(`${COPILOT}/provider`, { method: "GET" });
}

export async function listPdfForms() {
  return request<PdfCopilotForm[]>(`${COPILOT}/forms`, { method: "GET" });
}

export async function getPdfForm(formId: string) {
  return request<PdfCopilotForm>(`${COPILOT}/forms/${formId}`, { method: "GET" });
}

export async function uploadPdfForm(file: File): Promise<PdfCopilotForm> {
  const fd = new FormData();
  fd.append("file", file);
  const response = await fetch(`${API_BASE_URL}${COPILOT}/forms/upload`, {
    method: "POST",
    credentials: "include",
    body: fd,
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return (await response.json()) as PdfCopilotForm;
}

export async function updatePdfFormValues(
  formId: string,
  values: Record<string, unknown>,
) {
  return request<PdfCopilotForm>(`${COPILOT}/forms/${formId}/values`, {
    method: "PUT",
    body: JSON.stringify({ values }),
  });
}

export async function deletePdfForm(formId: string) {
  return request<{ ok: boolean }>(`${COPILOT}/forms/${formId}`, {
    method: "DELETE",
  });
}

export async function validatePdfForm(formId: string) {
  return request<{
    issues: PdfCopilotValidationIssue[];
    ok: boolean;
  }>(`${COPILOT}/forms/${formId}/validate`, { method: "GET" });
}

export async function fetchPdfFormBlobUrl(formId: string): Promise<string> {
  const response = await fetch(
    `${API_BASE_URL}${COPILOT}/forms/${formId}/file`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export async function fetchPdfFormBytes(formId: string): Promise<Uint8Array> {
  const response = await fetch(
    `${API_BASE_URL}${COPILOT}/forms/${formId}/file`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  const buf = await response.arrayBuffer();
  return new Uint8Array(buf);
}

export async function exportPdfForm(formId: string, fileName: string) {
  const response = await fetch(
    `${API_BASE_URL}${COPILOT}/forms/${formId}/export`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function suggestPdfField(formId: string, fieldName: string) {
  return request<PdfCopilotSuggestion>(`${COPILOT}/suggest`, {
    method: "POST",
    body: JSON.stringify({ form_id: formId, field_name: fieldName }),
  });
}

export async function chatWithCopilot(
  formId: string | null,
  messages: PdfCopilotChatMessage[],
) {
  return request<PdfCopilotChatResponse>(`${COPILOT}/chat`, {
    method: "POST",
    body: JSON.stringify({ form_id: formId, messages }),
  });
}
