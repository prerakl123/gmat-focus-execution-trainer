// Shared types for the GMAT Focus Execution Trainer.

export type Mode = "accuracy" | "race" | "overspeed";
export type Scope = "drill" | "section" | "mixed";
export type Section = "quant" | "verbal" | "data_insights";

export type Qtype =
  | "quant_problem_solving"
  | "verbal_critical_reasoning"
  | "verbal_reading_comprehension"
  | "di_data_sufficiency"
  | "di_multi_source_reasoning"
  | "di_two_part_analysis"
  | "di_table_analysis"
  | "di_graphics_interpretation";

export type Format =
  | "mcq_single"
  | "data_sufficiency"
  | "two_part_analysis"
  | "table_analysis"
  | "graphics_interpretation"
  | "multi_source_reasoning"
  | "reading_comprehension";

export type CauseTag = "careless" | "stuck" | "concept" | "timeout" | "clean";

export interface BundleRow {
  id: number;
  external_id: string;
  section: Section;
  bundle_type: string;
  content_json: string;
  reading_cap_s: number;
}

export interface QuestionRow {
  id: number;
  external_id: string;
  section: Section;
  qtype: Qtype;
  format: Format;
  difficulty: string | null;
  bundle_id: number | null;
  bundle_order: number | null;
  stem_json: string;
  options_json: string | null;
  correct_json: string;
  explanation: string | null;
  source: string | null;
}

export interface SessionRow {
  id: number;
  mode: Mode;
  scope: Scope;
  section: Section | null;
  qtype_filter: Qtype | null;
  section_order: string | null;
  started_at: string;
  ended_at: string | null;
  config_json: string | null;
}

export interface AttemptRow {
  id: number;
  session_id: number;
  question_id: number;
  bundle_id: number | null;
  mode: Mode;
  cap_s: number;
  reading_time_s: number | null;
  time_taken_s: number;
  capped: number;
  bailed: number;
  answer_json: string | null;
  is_correct: number | null;
  cause_tag: CauseTag | null;
  flagged: number;
  presented_at: string;
  answered_at: string | null;
}

export interface CapRow {
  qtype: Qtype;
  mode: "race" | "overspeed";
  cap_s: number;
}

export interface ResurfacingRow {
  question_id: number;
  last_seen_at: string | null;
  times_seen: number;
  times_wrong: number;
  priority: number;
}

// Section composition for full timed-section mode (GMAT Focus Edition, §2).
export const SECTION_COMPOSITION: Record<
  Section,
  { count: number; minutes: number; qtypes: Qtype[] }
> = {
  quant: { count: 21, minutes: 45, qtypes: ["quant_problem_solving"] },
  verbal: {
    count: 23,
    minutes: 45,
    qtypes: ["verbal_critical_reasoning", "verbal_reading_comprehension"],
  },
  data_insights: {
    count: 20,
    minutes: 45,
    qtypes: [
      "di_data_sufficiency",
      "di_multi_source_reasoning",
      "di_two_part_analysis",
      "di_table_analysis",
      "di_graphics_interpretation",
    ],
  },
};

export const ALL_QTYPES: Qtype[] = [
  "quant_problem_solving",
  "verbal_critical_reasoning",
  "verbal_reading_comprehension",
  "di_data_sufficiency",
  "di_multi_source_reasoning",
  "di_two_part_analysis",
  "di_table_analysis",
  "di_graphics_interpretation",
];

export const QTYPE_LABELS: Record<Qtype, string> = {
  quant_problem_solving: "Problem Solving",
  verbal_critical_reasoning: "Critical Reasoning",
  verbal_reading_comprehension: "Reading Comprehension",
  di_data_sufficiency: "Data Sufficiency",
  di_multi_source_reasoning: "Multi-Source Reasoning",
  di_two_part_analysis: "Two-Part Analysis",
  di_table_analysis: "Table Analysis",
  di_graphics_interpretation: "Graphics Interpretation",
};

export const MODE_LABELS: Record<Mode, string> = {
  accuracy: "Accuracy",
  race: "Race",
  overspeed: "Overspeed",
};
