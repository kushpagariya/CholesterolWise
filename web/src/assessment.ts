// Shared contract for POST /api/assess. Mirrors backend/assessment_models.py exactly.
// All medical calculations live on the server (backend/risk.py, backend/diet.py).

export type Sex = 'male' | 'female';
export type Tone = 'good' | 'blue' | 'amber' | 'red';
export type YesNoUnsure = 'yes' | 'no' | 'unsure';
export type Tobacco = 'never' | 'former' | 'smoke' | 'chew' | 'both';
export type Activity = 'low' | 'some' | 'active';
export type Alcohol = 'none' | 'moderate' | 'heavy';
export type Sleep = 'short' | 'normal' | 'long';
export type Stress = 'low' | 'moderate' | 'high';
export type DietType = 'veg' | 'eggetarian' | 'nonveg';
export type CookingFat = 'vegetable_oil' | 'mixed' | 'ghee_butter' | 'vanaspati';
export type Frequency = 'rarely' | 'weekly' | 'daily';
export type FruitVeg = 'low' | 'medium' | 'high';

export type LabValues = { total: number; hdl: number; ldl?: number | null; triglycerides?: number | null };

export type AssessmentInput = {
  age: number; sex: Sex; height_cm: number; weight_kg: number; waist_cm?: number | null;
  systolic?: number | null; diastolic?: number | null; bp_medicine: boolean;
  diabetes: YesNoUnsure; family_history: YesNoUnsure;
  tobacco: Tobacco; activity: Activity; alcohol: Alcohol; sleep: Sleep; stress: Stress;
  diet_type: DietType; cooking_fat: CookingFat; fried_food: Frequency; sweets_sugary_drinks: Frequency;
  salty_snacks_pickles: Frequency; fruit_veg: FruitVeg;
  lab?: LabValues | null;
};

/** Field limits (inclusive). Must match INPUT_LIMITS in backend/assessment_models.py. */
export const INPUT_LIMITS = {
  age: [18, 100], height_cm: [120, 220], weight_kg: [25, 250], waist_cm: [40, 200],
  systolic: [70, 250], diastolic: [40, 150],
  total: [50, 1500], hdl: [5, 300], ldl: [10, 1000], triglycerides: [20, 5000],
} as const;

export type RiskEstimate = {
  percent: number | null; low: number; high: number;
  category: 'low' | 'moderate' | 'high'; tone: Tone; label: string;
  model: 'framingham_bmi' | 'framingham_lipid'; model_name: string; age_used: number; note?: string | null;
};
export type HeartAge = { value: number | null; low: number; high: number; actual_age: number; difference: number; message: string };
export type Measure = { key: 'bmi' | 'waist' | 'waist_height' | 'bp'; label: string; value: string | null; category: string; tone: Tone; detail: string; target: string };
export type Factor = { key: string; label: string; status: 'good' | 'watch' | 'risk' | 'unknown'; tone: Tone; detail: string; modifiable: boolean; weight: number };
export type WhatIf = { key: string; label: string; risk_percent: number; reduction: number };
export type TestAdvice = { urgency: 'routine' | 'soon' | 'priority'; tone: Tone; title: string; message: string; reasons: string[]; tests: string[] };
export type LabResult = { key: 'total' | 'hdl' | 'ldl' | 'triglycerides' | 'non_hdl'; label: string; value: number; category: string; tone: Tone; detail: string };
export type FoodItem = { name: string; why: string; how: string };
export type Swap = { instead_of: string; try_this: string; why: string };
export type MealPlanDay = { early_morning: string; breakfast: string; mid_morning: string; lunch: string; evening_snack: string; dinner: string };
export type DietPlan = { headline: string; focus: string[]; eat_more: FoodItem[]; limit: FoodItem[]; swaps: Swap[]; daily_targets: string[]; sample_day: MealPlanDay; diet_type: DietType };
export type Action = { priority: number; title: string; detail: string; category: 'medical' | 'tobacco' | 'activity' | 'diet' | 'weight' | 'lifestyle' | 'monitoring' };

export type AssessmentResult = {
  input: AssessmentInput; risk: RiskEstimate; heart_age: HeartAge; summary: string;
  measures: Measure[]; factors: Factor[]; what_if: WhatIf[]; test_advice: TestAdvice;
  lab_results: LabResult[]; diet_plan: DietPlan; actions: Action[];
  disclaimer: string; sources: string[]; engine_version: string;
};

/** Illustrative sample person (not a patient). */
export const sampleInput: AssessmentInput = {
  age: 48, sex: 'male', height_cm: 170, weight_kg: 78, waist_cm: 96,
  systolic: 138, diastolic: 88, bp_medicine: false, diabetes: 'no', family_history: 'yes',
  tobacco: 'smoke', activity: 'low', alcohol: 'moderate', sleep: 'short', stress: 'high',
  diet_type: 'veg', cooking_fat: 'ghee_butter', fried_food: 'daily', sweets_sugary_drinks: 'weekly',
  salty_snacks_pickles: 'daily', fruit_veg: 'low', lab: null,
};

export class AssessmentError extends Error {
  constructor(message: string, public fieldErrors: Record<string, string> = {}) { super(message); this.name = 'AssessmentError'; }
}

export async function assess(input: AssessmentInput, signal?: AbortSignal): Promise<AssessmentResult> {
  const base = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  // Render's free service can take over 50 seconds to wake after inactivity.
  const timeout = window.setTimeout(() => controller.abort(), 90000);
  try {
    const response = await fetch(`${base}/api/assess`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input), signal: controller.signal, cache: 'no-store', credentials: 'omit',
    });
    let data: unknown;
    try { data = await response.json(); }
    catch { throw new AssessmentError('The server returned an unexpected response. Please try again.'); }
    if (!response.ok) {
      const err = data as { message?: unknown; field_errors?: unknown } | null;
      const fields: Record<string, string> = {};
      if (err?.field_errors && typeof err.field_errors === 'object') {
        for (const [k, v] of Object.entries(err.field_errors as Record<string, unknown>)) if (typeof v === 'string') fields[k] = v;
      }
      throw new AssessmentError(response.status === 422 && typeof err?.message === 'string' ? err.message : 'The assessment service is unavailable. Please try again shortly.', fields);
    }
    const result = data as AssessmentResult;
    if (!result || typeof result !== 'object' || !result.risk || !result.heart_age || !Array.isArray(result.factors) || !result.diet_plan) {
      throw new AssessmentError('The server returned incomplete results. Please try again.');
    }
    return result;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof AssessmentError) throw error;
    throw new AssessmentError(controller.signal.aborted ? 'The assessment took too long. Please try again.' : 'Unable to reach the server. Please check your connection and try again.');
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}
