export type IeltsScores = {
  listening?: number | null;
  reading?: number | null;
  writing?: number | null;
  speaking?: number | null;
  overall?: number | null;
  test_date?: string | null;
};

export type LanguageTest = {
  test_type?: string | null;
  ielts?: IeltsScores | null;
  toefl?: unknown;
};

export type OnboardingPayload = {
  name?: string;
  age?: number;
  nationality?: string;
  education?: string;
  occupation?: string;
  work_experience?: number;
  income?: string;
  wealth?: string;
  language_test?: LanguageTest;
  family_status?: string;
  immigration_goals?: string;
  timeline?: string;

  // Personal documents (for PDF Copilot)
  date_of_birth?: string;        // YYYY-MM-DD
  city_of_birth?: string;
  country_of_birth?: string;
  sex?: string;                  // "Male" | "Female" | "Non-binary"

  passport_number?: string;      // Optional
  passport_type?: string;        // e.g. "Hong Kong — BNO (British National Overseas)"
  passport_issue_date?: string;  // YYYY-MM-DD
  passport_expiry_date?: string; // YYYY-MM-DD
};

export type AuthUser = {
  email: string;
  full_name: string;
  onboarding?: OnboardingPayload | null;
};

export type RecommendedVisa = {
  visa_type?: string;
  country?: string;
  priority?: string;
  eligibility_score?: number;
  success_probability?: string;
  reasons?: string[];
};

export type NextStep = {
  step?: number;
  action?: string;
  priority?: string;
  deadline?: string;
  description?: string;
  resources?: Array<{ name?: string; url?: string }>;
  requirements?: string[];
};

export type TimelinePhase = {
  phase?: string;
  duration?: string;
  tasks?: Array<{
    task?: string;
    deadline?: string;
    status?: string;
    dependencies?: string[];
  }>;
};

export type VisaSuggestionReport = {
  analysis_id?: string;
  user_email?: string;
  generated_at?: string;
  recommended_visas?: RecommendedVisa[];
  eligibility_assessment?: {
    overall_score?: number;
    strengths?: string[];
    weaknesses?: string[];
    improvement_areas?: Array<{
      area?: string;
      current?: string;
      target?: string;
      impact?: string;
      effort?: string;
    }>;
  };
  immigration_timeline?: {
    total_duration?: string;
    phases?: TimelinePhase[];
  };
  next_steps?: NextStep[];
  path_to_citizenship?: {
    total_time?: string;
    stages?: Array<{
      stage?: string;
      duration?: string;
      requirements?: string | string[];
      process?: string[];
    }>;
  };
  alternative_paths?: Array<{
    path?: string;
    description?: string;
    duration?: string;
    advantages?: string[];
  }>;
};

export type TimelineSubStep = {
  id?: string;
  title?: string;
  date?: string;
  description?: string;
};

export type TimelineMilestone = {
  id?: string;
  title?: string;
  start_date?: string;
  end_date?: string;
  status?: string;
  description?: string;
  required_documents?: string[];
  priority?: string;
  sub_steps?: TimelineSubStep[];
};

export type TimelinePlannerReport = {
  user_email?: string;
  visa_type?: string;
  country?: string;
  timeline_id?: string;
  created_at?: string;
  last_updated?: string;
  version?: number;
  source?: string;
  status?: string;
  estimated_completion?: string;
  notes?: string;
  milestones?: TimelineMilestone[];
};

export type HouseSuggestion = {
  house_name?: string;
  address?: string;
  budget?: string;
  youtube_url?: string | null;
  MapLink?: string | null;
  reason_why_suitable?: string;
  reason_why_affordability?: string;
  youtube_search_query?: string;
};

export type HouseRecommendationReport = {
  analysis_id?: string;
  user_email?: string;
  generated_at?: string;
  analysis_type?: string;
  notes?: string;
  house_suggestions?: HouseSuggestion[];
};

// =============================================================================
// PDF Copilot
// =============================================================================

export type PdfCopilotField = {
  name: string;
  type: "text" | "checkbox" | "radio" | "select" | "signature" | "button" | string;
  page: number;
  rect?: number[] | null;
  options?: string[] | null;
  required?: boolean;
  default_value?: unknown;
  tooltip?: string | null;
  label?: string | null;
};

export type PdfCopilotForm = {
  id: string;
  name: string;
  original_filename: string;
  fields_schema: PdfCopilotField[];
  pages_text: string[];
  values: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type PdfCopilotSuggestion = {
  value: unknown;
  confidence: number;
  rationale: string;
  source_fields: string[];
};

export type PdfCopilotValidationIssue = {
  field: string;
  severity: "error" | "warning";
  message: string;
};

export type PdfCopilotChatMessage = {
  role: "user" | "assistant" | "system";
  content: string;
};

export type PdfCopilotChatResponse = {
  reply: string;
  suggestions: Array<{
    field: string;
    value: unknown;
    confidence: number;
    rationale?: string;
  }>;
};

export type PdfCopilotProviderInfo = {
  name: string;
  model?: string;
  thinking?: boolean;
};
