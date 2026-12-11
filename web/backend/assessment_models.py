"""Contract for the no-blood-test heart & cholesterol risk assessment (POST /api/assess).

Every input here is something an ordinary person can find out on their own
(tape measure, bathroom scale, home/pharmacy BP machine, simple questions).
Lipid values are optional, for people who already have a lab report.
"""

from typing import Annotated, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

Sex = Literal["male", "female"]
Tone = Literal["good", "blue", "amber", "red"]
YesNoUnsure = Literal["yes", "no", "unsure"]
Tobacco = Literal["never", "former", "smoke", "chew", "both"]          # smoke = cigarettes/bidi/hookah
Activity = Literal["low", "some", "active"]                           # <30, 30-149, >=150 min/week moderate
Alcohol = Literal["none", "moderate", "heavy"]
Sleep = Literal["short", "normal", "long"]                            # <6 h, 6-9 h, >9 h
Stress = Literal["low", "moderate", "high"]
DietType = Literal["veg", "eggetarian", "nonveg"]
CookingFat = Literal["vegetable_oil", "mixed", "ghee_butter", "vanaspati"]
Frequency = Literal["rarely", "weekly", "daily"]                      # rarely = < once/week
FruitVeg = Literal["low", "medium", "high"]                           # 0-1, 2-4, 5+ servings/day

INPUT_LIMITS = {
    "age": (18, 100), "height_cm": (120, 220), "weight_kg": (25, 250), "waist_cm": (40, 200),
    "systolic": (70, 250), "diastolic": (40, 150),
    "total": (50, 1500), "hdl": (5, 300), "ldl": (10, 1000), "triglycerides": (20, 5000),
}


def _num(key: str, integer: bool = False):
    lo, hi = INPUT_LIMITS[key]
    return Annotated[int if integer else float, Field(strict=False, ge=lo, le=hi, allow_inf_nan=False)]


class LabValues(BaseModel):
    """Optional values from a lipid profile report, in mg/dL."""
    model_config = ConfigDict(extra="forbid")
    total: _num("total")
    hdl: _num("hdl")
    ldl: Optional[_num("ldl")] = None
    triglycerides: Optional[_num("triglycerides")] = None


class AssessmentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # About you
    age: _num("age", integer=True)
    sex: Sex
    height_cm: _num("height_cm")
    weight_kg: _num("weight_kg")
    waist_cm: Optional[_num("waist_cm")] = None
    # Health
    systolic: Optional[_num("systolic", integer=True)] = None      # None = "I don't know my BP"
    diastolic: Optional[_num("diastolic", integer=True)] = None
    bp_medicine: bool = False
    diabetes: YesNoUnsure = "no"
    family_history: YesNoUnsure = "no"                              # parent/sibling heart attack/stroke early (men <55, women <65)
    # Lifestyle
    tobacco: Tobacco = "never"
    activity: Activity = "some"
    alcohol: Alcohol = "none"
    sleep: Sleep = "normal"
    stress: Stress = "moderate"
    # Food habits
    diet_type: DietType = "veg"
    cooking_fat: CookingFat = "vegetable_oil"
    fried_food: Frequency = "weekly"
    sweets_sugary_drinks: Frequency = "weekly"
    salty_snacks_pickles: Frequency = "weekly"
    fruit_veg: FruitVeg = "medium"
    # Optional lab report
    lab: Optional[LabValues] = None

    @model_validator(mode="after")
    def _check(self):
        if (self.systolic is None) != (self.diastolic is None):
            raise ValueError("Enter both blood pressure numbers, or leave both empty.")
        if self.systolic is not None and self.diastolic is not None and self.diastolic >= self.systolic:
            raise ValueError("The lower BP number (diastolic) must be smaller than the upper number (systolic).")
        if self.lab and self.lab.hdl >= self.lab.total:
            raise ValueError("HDL cannot be higher than total cholesterol. Check your report.")
        return self


# ---------------------------------------------------------------- results

class RiskEstimate(BaseModel):
    percent: Optional[float]          # 10-year risk %, 1 decimal. None only when BP unknown (see range)
    low: float                        # equals percent when BP is known; otherwise risk at SBP 120 (125 if on BP medicine)
    high: float                       # equals percent when BP is known; otherwise risk at SBP 150
    category: Literal["low", "moderate", "high"]   # <10, 10-<20, >=20 (percent; if a range, the midpoint's category)
    tone: Tone
    label: str                        # e.g. "Moderate risk"
    model: Literal["framingham_bmi", "framingham_lipid"]
    model_name: str                   # human readable
    age_used: int                     # age clamped to model range 30-74
    note: Optional[str] = None        # e.g. why a range is shown, or age outside model range


class HeartAge(BaseModel):
    value: Optional[int]              # None when BP unknown
    low: int
    high: int
    actual_age: int
    difference: int                   # heart age (or midpoint) - actual age
    message: str


class Measure(BaseModel):
    key: Literal["bmi", "waist", "waist_height", "bp"]
    label: str                        # "Body mass index"
    value: Optional[str]              # display string e.g. "27.4", "92 cm", "138/88"; None if not provided
    category: str                     # "Overweight (Asian cut-off)", "Not measured"
    tone: Tone
    detail: str
    target: str                       # healthy target in plain words


class Factor(BaseModel):
    key: str                          # tobacco, bp, bmi, waist, diabetes, family_history, activity, diet, alcohol, sleep, stress, cholesterol
    label: str
    status: Literal["good", "watch", "risk", "unknown"]
    tone: Tone
    detail: str                       # 1-2 plain sentences about this person
    modifiable: bool
    weight: int                       # 0-100 relative importance for sorting/visual bar


class WhatIf(BaseModel):
    key: str                          # quit_smoking, bp_to_120, bmi_to_23, all
    label: str                        # "If you quit smoking"
    risk_percent: float               # new 10-yr risk (uses midpoint assumption if BP unknown)
    reduction: float                  # absolute percentage points lower than current


class TestAdvice(BaseModel):
    urgency: Literal["routine", "soon", "priority"]
    tone: Tone
    title: str                        # "Get a lipid profile within 3 months"
    message: str
    reasons: list[str]
    tests: list[str]                  # e.g. ["Lipid profile (fasting not always needed)", "Fasting blood sugar / HbA1c"]


class LabResult(BaseModel):
    key: Literal["total", "hdl", "ldl", "triglycerides", "non_hdl"]
    label: str
    value: float
    category: str
    tone: Tone
    detail: str


class FoodItem(BaseModel):
    name: str
    why: str
    how: str                          # portion / how to include


class Swap(BaseModel):
    instead_of: str
    try_this: str
    why: str


class MealPlanDay(BaseModel):
    early_morning: str
    breakfast: str
    mid_morning: str
    lunch: str
    evening_snack: str
    dinner: str


class DietPlan(BaseModel):
    headline: str
    focus: list[str]                  # 2-4 personalised focus points based on answers
    eat_more: list[FoodItem]
    limit: list[FoodItem]
    swaps: list[Swap]
    daily_targets: list[str]          # "Oil: 3-4 teaspoons (15-20 g) a day", "Salt: < 1 teaspoon (5 g)"
    sample_day: MealPlanDay
    diet_type: DietType


class Action(BaseModel):
    priority: int                     # 1 = most important
    title: str
    detail: str
    category: Literal["medical", "tobacco", "activity", "diet", "weight", "lifestyle", "monitoring"]


class AssessmentResult(BaseModel):
    input: AssessmentInput
    risk: RiskEstimate
    heart_age: HeartAge
    summary: str                      # 2-3 sentence plain-language summary of the whole result
    measures: list[Measure]
    factors: list[Factor]             # sorted: risk first, then watch, then good
    what_if: list[WhatIf]             # only scenarios that apply (empty list if nothing to improve)
    test_advice: TestAdvice
    lab_results: list[LabResult]      # empty when no lab values
    diet_plan: DietPlan
    actions: list[Action]             # 3-6 prioritised next steps
    disclaimer: str
    sources: list[str]
    engine_version: str
