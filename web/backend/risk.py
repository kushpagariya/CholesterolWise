"""Core risk engine: Framingham 10-year CVD risk (D'Agostino et al., Circulation 2008),
heart age, Asian/Indian body measures, risk factors, what-if scenarios and advice.

All functions are pure (no I/O). Invariants:
* framingham_risk() returns an unclamped fraction (0-1) and does NOT clamp age; assess()
  clamps age to the validated 30-74 range for the displayed risk, while heart age uses the
  real age (ln(age) extrapolation, as in the CDC 2015 heart-age analysis, capped 20-100).
* Displayed percentages are clamped to [0.1, 95] and rounded to 1 decimal.
"""

from __future__ import annotations

import math
from typing import Optional

from .assessment_models import (
    Action, AssessmentInput, AssessmentResult, Factor, HeartAge, LabResult, Measure,
    RiskEstimate, TestAdvice, WhatIf,
)

ENGINE_VERSION = "2.0.0"

DISCLAIMER = (
    "This is an educational estimate based on the Framingham risk score, not a diagnosis. "
    "It was developed in a mostly white US population and may underestimate risk in South Asians. "
    "Only a blood test can measure your cholesterol. Talk to a doctor about your results."
)
SOURCES = [
    "https://www.framinghamheartstudy.org/fhs-risk-functions/cardiovascular-disease-10-year-risk/",
    "https://www.cdc.gov/mmwr/preview/mmwrhtml/mm6434a6.htm",
    "https://pubmed.ncbi.nlm.nih.gov/19582986/",
    "https://professional.heart.org/en/science-news/2017-hypertension-clinical-guidelines/top-things-to-know",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC4223160",
    "https://www.acc.org/About-ACC/Press-Releases/2026/03/13/18/01/ACCAHA-Issue-Updated-Guideline-For-Managing-Lipids-Cholesterol",
    "https://medlineplus.gov/lab-tests/cholesterol-levels/",
]

# ------------------------------------------------------------------ coefficients
_BMI_MODEL = {
    "male": dict(age=3.11296, x=0.79277, sbp_u=1.85508, sbp_t=1.92672, smoker=0.70953, diabetes=0.53160, s0=0.88431, mean=23.9388),
    "female": dict(age=2.72107, x=0.51125, sbp_u=2.81291, sbp_t=2.88267, smoker=0.61868, diabetes=0.77763, s0=0.94833, mean=26.0145),
}
_LAB_MODEL = {
    "male": dict(age=3.06117, x=1.12370, hdl=-0.93263, sbp_u=1.93303, sbp_t=1.99881, smoker=0.65451, diabetes=0.57367, s0=0.88936, mean=23.9802),
    "female": dict(age=2.32888, x=1.20904, hdl=-0.70833, sbp_u=2.76157, sbp_t=2.82263, smoker=0.52873, diabetes=0.69154, s0=0.95012, mean=26.1931),
}
_REF_BMI, _REF_TOTAL, _REF_HDL, _REF_SBP = 22.5, 170.0, 50.0, 120.0


def framingham_risk(sex, age, sbp, bp_treated, smoker, diabetes, *, bmi=None, total=None, hdl=None) -> float:
    """10-year CVD risk as a fraction (0-1). Lab model if total and hdl are given, else BMI model."""
    lab = total is not None and hdl is not None
    if not lab and bmi is None:
        raise ValueError("Need either BMI or both total cholesterol and HDL.")
    c = (_LAB_MODEL if lab else _BMI_MODEL)[sex]
    s = c["age"] * math.log(age) + (c["sbp_t"] if bp_treated else c["sbp_u"]) * math.log(sbp)
    if lab:
        s += c["x"] * math.log(total) + c["hdl"] * math.log(hdl)
    else:
        s += c["x"] * math.log(bmi)
    s += c["smoker"] * (1 if smoker else 0) + c["diabetes"] * (1 if diabetes else 0)
    return 1.0 - c["s0"] ** math.exp(s - c["mean"])


def _ref_risk(sex: str, age: float, lab: bool) -> float:
    if lab:
        return framingham_risk(sex, age, _REF_SBP, False, False, False, total=_REF_TOTAL, hdl=_REF_HDL)
    return framingham_risk(sex, age, _REF_SBP, False, False, False, bmi=_REF_BMI)


def heart_age(sex, risk, *, lab: bool) -> int:
    """Age at which an ideal-profile reference person has the given risk (fraction); capped 20-100."""
    if risk <= _ref_risk(sex, 20, lab):
        return 20
    if risk >= _ref_risk(sex, 100, lab):
        return 100
    lo, hi = 20.0, 100.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if _ref_risk(sex, mid, lab) < risk:
            lo = mid
        else:
            hi = mid
    return max(20, min(100, round((lo + hi) / 2)))


# ------------------------------------------------------------------ helpers
_TONE = {"risk": "red", "watch": "amber", "good": "good", "unknown": "blue"}


def _pct(fraction: float) -> float:
    return round(min(95.0, max(0.1, fraction * 100)), 1)


def _bmi_value(inp: AssessmentInput) -> float:
    return round(inp.weight_kg / (inp.height_cm / 100) ** 2, 1)


def _bmi_cat(bmi: float):
    if bmi < 18.5:
        return "Underweight", "blue"
    if bmi < 23:
        return "Normal weight (Asian cut-off)", "good"
    if bmi < 25:
        return "Overweight (Asian cut-off)", "amber"
    return "Obese (Asian cut-off)", "red"


def _waist_cat(waist: float, sex: str):
    limit = 90 if sex == "male" else 80
    if waist >= limit:
        return "High (above South Asian cut-off)", "red"
    if waist >= limit - 5:
        return "Close to the limit", "amber"
    return "Healthy", "good"


def _whtr_cat(r: float):
    if r < 0.5:
        return "Healthy", "good"
    if r < 0.6:
        return "Above healthy", "amber"
    return "High", "red"


def _bp_cat(sys_: Optional[int], dia: Optional[int]):
    if sys_ is None or dia is None:
        return "Not measured", "blue"
    if sys_ >= 180 or dia >= 120:
        return "Very high — see a doctor today", "red"
    if sys_ >= 140 or dia >= 90:
        return "High blood pressure (stage 2)", "red"
    if sys_ >= 130 or dia >= 80:
        return "High blood pressure (stage 1)", "amber"
    if sys_ >= 120:
        return "Elevated", "amber"
    return "Normal", "good"


def _crisis(inp) -> bool:
    return inp.systolic is not None and (inp.systolic >= 180 or inp.diastolic >= 120)


def _is_smoker(inp) -> bool:
    return inp.tobacco in ("smoke", "both")


def _calc(inp: AssessmentInput, *, sbp: float, treated: bool, smoker: bool, bmi: float, age: float) -> float:
    kw = dict(total=inp.lab.total, hdl=inp.lab.hdl) if inp.lab else dict(bmi=bmi)
    return framingham_risk(inp.sex, age, sbp, treated, smoker, inp.diabetes == "yes", **kw)


def _category(p: float):
    if p < 10:
        return "low", "good", "Low risk"
    if p < 20:
        return "moderate", "amber", "Moderate risk"
    return "high", "red", "High risk"


# ------------------------------------------------------------------ lab results
def _lab_results(inp: AssessmentInput) -> list[LabResult]:
    lab = inp.lab
    if lab is None:
        return []
    out: list[LabResult] = []
    t = lab.total
    cat, tone = (("Desirable", "good") if t < 200 else ("Borderline high", "amber") if t < 240 else ("High", "red"))
    out.append(LabResult(key="total", label="Total cholesterol", value=t, category=cat, tone=tone,
                         detail="Below 200 mg/dL is desirable; read it together with LDL and HDL."))
    low = 50 if inp.sex == "female" else 40
    h = lab.hdl
    cat, tone = (("Low", "amber") if h < low else ("Generally favourable", "good") if h >= 60 else ("Intermediate", "blue"))
    out.append(LabResult(key="hdl", label="HDL (good) cholesterol", value=h, category=cat, tone=tone,
                         detail=f"Below {low} mg/dL is low for your sex; 60 or more is favourable."))
    if lab.ldl is not None:
        v = lab.ldl
        cat, tone = (("Optimal", "good") if v < 100 else ("Near optimal", "blue") if v < 130 else
                     ("Borderline high", "amber") if v < 160 else ("High", "red") if v < 190 else ("Very high", "red"))
        out.append(LabResult(key="ldl", label="LDL (bad) cholesterol", value=v, category=cat, tone=tone,
                             detail="LDL below 100 mg/dL is optimal; 190 or above is very high and needs a doctor's review."))
    if lab.triglycerides is not None:
        v = lab.triglycerides
        cat, tone = (("Normal", "good") if v < 150 else ("Borderline high", "amber") if v < 200 else
                     ("High", "red") if v < 500 else ("Very high", "red"))
        out.append(LabResult(key="triglycerides", label="Triglycerides", value=v, category=cat, tone=tone,
                             detail="Below 150 mg/dL is normal. Sweets, refined carbs and alcohol raise it."))
    n = round(t - h, 1)
    cat, tone = (("Desirable", "good") if n < 130 else ("Above desirable", "blue") if n < 160 else
                 ("Borderline high", "amber") if n < 190 else ("High", "red"))
    out.append(LabResult(key="non_hdl", label="Non-HDL cholesterol", value=n, category=cat, tone=tone,
                         detail="Total minus HDL: all the cholesterol that can clog arteries. Below 130 mg/dL is desirable."))
    return out


# ------------------------------------------------------------------ measures
def _measures(inp: AssessmentInput, bmi: float) -> list[Measure]:
    out: list[Measure] = []
    cat, tone = _bmi_cat(bmi)
    out.append(Measure(key="bmi", label="Body mass index", value=f"{bmi:.1f}", category=cat, tone=tone,
                       detail=f"Your BMI is {bmi:.1f}. Indians face higher health risks at lower BMI than Western cut-offs suggest.",
                       target="18.5–22.9 for Indians"))
    if inp.waist_cm is not None:
        cat, tone = _waist_cat(inp.waist_cm, inp.sex)
        limit = 90 if inp.sex == "male" else 80
        out.append(Measure(key="waist", label="Waist size", value=f"{inp.waist_cm:g} cm", category=cat, tone=tone,
                           detail=f"Your waist is {inp.waist_cm:g} cm. For South Asian {'men' if inp.sex == 'male' else 'women'}, {limit} cm or more raises heart risk.",
                           target=f"Under {limit} cm"))
        r = round(inp.waist_cm / inp.height_cm, 2)
        cat, tone = _whtr_cat(r)
        out.append(Measure(key="waist_height", label="Waist-to-height ratio", value=f"{r:.2f}", category=cat, tone=tone,
                           detail=f"Your waist is {r:.2f} times your height. Under 0.5 is healthy; 0.6 or more is high.",
                           target="Keep your waist under half your height"))
    else:
        out.append(Measure(key="waist", label="Waist size", value=None, category="Not measured", tone="blue",
                           detail="Measure with a tape around your belly, level with the navel, after breathing out normally. Waist size shows belly fat, which matters for the heart.",
                           target=f"Under {90 if inp.sex == 'male' else 80} cm"))
    cat, tone = _bp_cat(inp.systolic, inp.diastolic)
    if inp.systolic is not None:
        extra = " You take BP medicine, so keep taking it and ask your doctor about your target." if inp.bp_medicine else ""
        out.append(Measure(key="bp", label="Blood pressure", value=f"{inp.systolic}/{inp.diastolic} mmHg", category=cat, tone=tone,
                           detail=(f"Your reading is {inp.systolic}/{inp.diastolic} mmHg. Very high — get it checked by a doctor today, urgently if you have symptoms."
                                   if _crisis(inp) else
                                   f"Your reading is {inp.systolic}/{inp.diastolic} mmHg. Indian guidelines call 140/90 or above high blood pressure.{extra}"),
                           target="Below 120/80 mmHg (at least below 140/90)"))
    else:
        out.append(Measure(key="bp", label="Blood pressure", value=None, category=cat, tone=tone,
                           detail="You don't know your blood pressure. Many pharmacies and clinics measure it free or for a small fee.",
                           target="Below 120/80 mmHg (at least below 140/90)"))
    return out


# ------------------------------------------------------------------ factors
def _diet_score(inp: AssessmentInput) -> int:
    s = {"vanaspati": 3, "ghee_butter": 2}.get(inp.cooking_fat, 0)
    s += 2 if inp.fried_food == "daily" else 0
    s += 2 if inp.sweets_sugary_drinks == "daily" else 0
    s += 2 if inp.salty_snacks_pickles == "daily" else 0
    s += 2 if inp.fruit_veg == "low" else 0
    return s


def _factors(inp: AssessmentInput, bmi: float) -> list[Factor]:
    F: list[Factor] = []

    def add(key, label, status, detail, modifiable, weight):
        # good/unknown factors carry no bar (weight 0) and are not flagged as "to change"
        F.append(Factor(key=key, label=label, status=status, tone=_TONE[status], detail=detail,
                        modifiable=modifiable and status != "good",
                        weight=weight if status in ("risk", "watch") else 0))

    t = inp.tobacco
    if t in ("smoke", "both"):
        add("tobacco", "Tobacco", "risk", "You smoke. Smoking is one of the biggest things you can change to protect your heart." + (" Chewing tobacco adds to the harm." if t == "both" else ""), True, 90)
    elif t == "chew":
        add("tobacco", "Tobacco", "risk", "You chew tobacco. Chewing tobacco also harms the heart, and it causes mouth cancer.", True, 70)
    elif t == "former":
        add("tobacco", "Tobacco", "watch", "You have quit tobacco. Well done. Stay away from it; your heart risk keeps falling over the years.", True, 20)
    else:
        add("tobacco", "Tobacco", "good", "You don't use tobacco. This is one of the best things for your heart.", True, 10)

    cat, _ = _bp_cat(inp.systolic, inp.diastolic)
    if inp.systolic is None:
        add("bp", "Blood pressure", "unknown", "You don't know your blood pressure. Get it checked; high BP often has no symptoms.", True, 40)
    else:
        reading = f"{inp.systolic}/{inp.diastolic}"
        if inp.systolic >= 180 or inp.diastolic >= 120:
            add("bp", "Blood pressure", "risk", f"Your BP of {reading} is very high. See a doctor today.", True, 95)
        elif inp.systolic >= 140 or inp.diastolic >= 90:
            add("bp", "Blood pressure", "risk", f"Your BP of {reading} is in the high range. A doctor can help bring it down.", True, 85)
        elif inp.systolic >= 130 or inp.diastolic >= 80:
            add("bp", "Blood pressure", "watch", f"Your BP of {reading} is a little above ideal. Less salt, activity and weight control help.", True, 50)
        elif inp.systolic >= 120:
            add("bp", "Blood pressure", "watch", f"Your BP of {reading} is slightly elevated. Keep an eye on it.", True, 30)
        else:
            add("bp", "Blood pressure", "good", f"Your BP of {reading} is in the healthy range.", True, 15)

    bcat, btone = _bmi_cat(bmi)
    if bmi >= 25:
        add("bmi", "Body weight", "risk", f"Your BMI of {bmi:.1f} is in the obese range for Indians (25 or more). Losing weight lowers BP, sugar and cholesterol.", True, 55)
    elif bmi >= 23:
        add("bmi", "Body weight", "watch", f"Your BMI of {bmi:.1f} is a little high for Indians (target under 23). Small changes can bring it down.", True, 35)
    elif bmi < 16:
        add("bmi", "Body weight", "risk", f"Your BMI of {bmi:.1f} is very low. Please see a doctor or dietitian to find the cause and plan nutritious eating.", True, 60)
    elif bmi < 18.5:
        add("bmi", "Body weight", "watch", f"Your BMI of {bmi:.1f} is below normal. Eat enough nutritious food, and see a doctor or dietitian if you are losing weight without trying.", True, 30)
    else:
        add("bmi", "Body weight", "good", f"Your BMI of {bmi:.1f} is in the healthy range for Indians.", True, 15)

    if inp.waist_cm is None:
        add("waist", "Waist size", "unknown", "You haven't measured your waist. A tape measure at the navel is enough.", True, 10)
    else:
        wcat, _ = _waist_cat(inp.waist_cm, inp.sex)
        limit = 90 if inp.sex == "male" else 80
        if inp.waist_cm >= limit:
            add("waist", "Waist size", "risk", f"Your waist of {inp.waist_cm:g} cm is above the {limit} cm limit for South Asians. Belly fat raises heart and sugar risk.", True, 50)
        elif inp.waist_cm >= limit - 5:
            add("waist", "Waist size", "watch", f"Your waist of {inp.waist_cm:g} cm is close to the {limit} cm limit. Keep it from growing.", True, 30)
        else:
            add("waist", "Waist size", "good", f"Your waist of {inp.waist_cm:g} cm is within the healthy limit.", True, 15)

    if inp.diabetes == "yes":
        add("diabetes", "Diabetes", "risk", "You have diabetes, which strongly raises heart risk. Keeping sugar controlled protects your heart.", True, 80)
    elif inp.diabetes == "unsure":
        add("diabetes", "Diabetes", "unknown", "You are not sure about diabetes. Get a sugar test (fasting sugar or HbA1c).", True, 40)
    else:
        add("diabetes", "Diabetes", "good", "You don't have diabetes. Keep your weight and activity in check to stay that way.", True, 10)

    if inp.family_history == "yes":
        add("family_history", "Family history", "risk", "A close relative had a heart attack or stroke early. You can't change this, so check your numbers regularly.", False, 60)
    elif inp.family_history == "unsure":
        add("family_history", "Family history", "unknown", "You are not sure about early heart disease in your family. Ask your parents or siblings.", False, 30)
    else:
        add("family_history", "Family history", "good", "No early heart disease reported in your close family.", False, 10)

    if inp.activity == "low":
        add("activity", "Physical activity", "risk", "You get under 30 minutes of activity a week. Aim for 150 minutes of brisk walking or similar.", True, 55)
    elif inp.activity == "some":
        add("activity", "Physical activity", "watch", "You are somewhat active. Building up to 150 minutes a week would help your heart further.", True, 30)
    else:
        add("activity", "Physical activity", "good", "You get 150 minutes or more of activity a week. Great for your heart.", True, 15)

    ds = _diet_score(inp)
    problems = []
    if inp.cooking_fat == "vanaspati":
        problems.append("vanaspati (trans fat)")
    elif inp.cooking_fat == "ghee_butter":
        problems.append("a lot of ghee or butter")
    if inp.fried_food == "daily":
        problems.append("daily fried food")
    if inp.sweets_sugary_drinks == "daily":
        problems.append("daily sweets or sugary drinks")
    if inp.salty_snacks_pickles == "daily":
        problems.append("daily salty snacks or pickles")
    if inp.fruit_veg == "low":
        problems.append("few fruits and vegetables")
    listing = ", ".join(problems)
    if ds >= 5:
        add("diet", "Food habits", "risk", f"Your food habits need work: {listing}.", True, 50)
    elif ds >= 2:
        add("diet", "Food habits", "watch", f"Some food habits can improve: {listing}.", True, 30)
    else:
        add("diet", "Food habits", "good", "Your food habits look heart-friendly. Keep it up.", True, 15)

    if inp.alcohol == "heavy":
        add("alcohol", "Alcohol", "risk", "Heavy drinking raises BP, triglycerides and heart risk. Cutting down helps.", True, 45)
    elif inp.alcohol == "moderate":
        add("alcohol", "Alcohol", "watch", "You drink some alcohol. Less is better for your heart and BP.", True, 25)
    else:
        add("alcohol", "Alcohol", "good", "You don't drink alcohol.", True, 10)

    if inp.sleep != "normal":
        add("sleep", "Sleep", "watch", f"You sleep {'under 6' if inp.sleep == 'short' else 'over 9'} hours. Aim for 7-8 hours a night.", True, 20)
    else:
        add("sleep", "Sleep", "good", "You get a healthy 6-9 hours of sleep.", True, 10)

    if inp.stress == "high":
        add("stress", "Stress", "watch", "You feel a lot of stress. Walking, breathing exercises, and talking to someone you trust can help.", True, 25)
    else:
        add("stress", "Stress", "good", "Your stress level looks manageable.", True, 10)

    if inp.lab:
        if inp.lab.ldl is not None:
            v, name = inp.lab.ldl, "LDL"
            level = 2 if v >= 190 else 1 if v >= 160 else 0.5 if v >= 130 else 0
        else:
            v, name = round(inp.lab.total - inp.lab.hdl), "non-HDL cholesterol"
            level = 2 if v >= 190 else 1 if v >= 160 else 0.5 if v >= 130 else 0
        if level >= 1:
            add("cholesterol", "Cholesterol", "risk", f"Your {name} of {v:g} mg/dL is high. Discuss it with a doctor.", True, 85 if level == 2 else 65)
        elif level:
            add("cholesterol", "Cholesterol", "watch", f"Your {name} of {v:g} mg/dL is above ideal. Food and activity changes can help.", True, 45)
        else:
            add("cholesterol", "Cholesterol", "good", f"Your {name} of {v:g} mg/dL looks fine.", True, 20)
    else:
        add("cholesterol", "Cholesterol", "unknown", "Only a blood test can show your cholesterol.", False, 35)

    order = {"risk": 0, "watch": 1, "good": 2, "unknown": 3}
    return sorted(F, key=lambda f: (order[f.status], -f.weight))


# ------------------------------------------------------------------ what-if
def _what_if(inp: AssessmentInput, bmi: float, age_used: int, treated: bool) -> list[WhatIf]:
    sbp0 = inp.systolic if inp.systolic is not None else 135
    smoker0 = _is_smoker(inp)
    current = _pct(_calc(inp, sbp=sbp0, treated=treated, smoker=smoker0, bmi=bmi, age=age_used))

    scenarios: list[tuple[str, str, dict]] = []
    if smoker0:
        scenarios.append(("quit_smoking", "If you quit smoking", dict(smoker=False)))
    if inp.systolic is not None and sbp0 > 125:
        scenarios.append(("bp_to_120", "If your BP came down to 120", dict(sbp=120)))
    if bmi >= 25:
        kg = round(22.9 * (inp.height_cm / 100) ** 2)
        scenarios.append(("bmi_to_23", f"If you reached a healthy weight (about {kg} kg)", dict(bmi=22.9)))

    def run(changes: dict) -> float:
        return _pct(_calc(inp, sbp=changes.get("sbp", sbp0), treated=treated,
                          smoker=changes.get("smoker", smoker0), bmi=changes.get("bmi", bmi), age=age_used))

    out = []
    kept = []
    for key, label, ch in scenarios:
        new = run(ch)
        red = round(current - new, 1)
        if red > 0:
            out.append(WhatIf(key=key, label=label, risk_percent=new, reduction=red))
            kept.append(ch)
    if len(kept) >= 2:
        merged: dict = {}
        for ch in kept:
            merged.update(ch)
        new = run(merged)
        out.append(WhatIf(key="all", label="If you did all of these", risk_percent=new, reduction=round(current - new, 1)))
    return out


# ------------------------------------------------------------------ test advice
_CRISIS_MSG = ("If you have chest pain, breathlessness, weakness, confusion or a severe headache, "
               "go to the nearest emergency room now.")


def _is_straddle(risk: RiskEstimate) -> bool:
    return risk.percent is None and _category(risk.low)[0] != _category(risk.high)[0]


def _test_advice(inp: AssessmentInput, bmi: float, risk: RiskEstimate, factors: list[Factor]) -> TestAdvice:
    reasons_p: list[str] = []
    reasons_s: list[str] = []
    straddle = _is_straddle(risk)
    crisis = _crisis(inp)
    if risk.category == "high" and not straddle:
        reasons_p.append("Your estimated 10-year heart risk is in the high range.")
    if crisis:
        reasons_p.append(f"Your blood pressure of {inp.systolic}/{inp.diastolic} is very high.")
    elif inp.systolic is not None and (inp.systolic >= 140 or inp.diastolic >= 90):
        reasons_p.append(f"Your blood pressure of {inp.systolic}/{inp.diastolic} is in the high range.")
    if inp.lab and inp.lab.ldl is not None and inp.lab.ldl >= 190:
        reasons_p.append(f"Your LDL of {inp.lab.ldl:g} mg/dL is very high.")
    if inp.diabetes == "yes":
        reasons_p.append("You have diabetes, which raises heart and cholesterol risk.")
    if inp.family_history == "yes" and inp.age >= 20:
        reasons_p.append("A close relative had an early heart attack or stroke.")

    if risk.category == "moderate" and not straddle:
        reasons_s.append("Your estimated 10-year heart risk is moderate.")
    if straddle:
        reasons_s.append("Your heart risk could be in the moderate/high range depending on your blood pressure.")
    if inp.lab:
        lab = inp.lab
        non_hdl = lab.total - lab.hdl
        if lab.ldl is not None and 160 <= lab.ldl < 190:
            reasons_s.append(f"Your LDL of {lab.ldl:g} mg/dL is high.")
        if non_hdl >= 190:
            reasons_s.append(f"Your non-HDL cholesterol of {non_hdl:g} mg/dL is high.")
        if lab.triglycerides is not None and lab.triglycerides >= 500:
            reasons_s.append(f"Your triglycerides of {lab.triglycerides:g} mg/dL are very high.")
        if any(f.key == "cholesterol" and f.status == "risk" for f in factors) and not any("LDL" in r or "non-HDL" in r for r in reasons_s + reasons_p):
            reasons_s.append("Your cholesterol report shows a high value.")
    n_risk = sum(1 for f in factors if f.status == "risk")
    if n_risk >= 2:
        reasons_s.append(f"You have {n_risk} risk factors for heart disease.")
    if inp.age >= 40 and not inp.lab:
        reasons_s.append("You are 40 or older and don't have a recent cholesterol report.")
    if inp.diabetes == "unsure":
        reasons_s.append("You are not sure whether you have diabetes.")
    if bmi < 16:
        reasons_s.append(f"Your BMI of {bmi:.1f} is very low and needs a doctor's or dietitian's opinion.")

    tests = [] if inp.lab else ["Lipid profile (total, LDL, HDL cholesterol and triglycerides)"]
    if inp.diabetes in ("unsure", "no") and (bmi >= 23 or inp.age >= 30):
        tests.append("Fasting blood sugar or HbA1c")
    if inp.systolic is None:
        tests.append("Blood pressure check")
    if crisis:
        return TestAdvice(urgency="priority", tone="red", title="Get your blood pressure checked by a doctor today",
                          message=f"A reading this high needs a doctor's check today. {_CRISIS_MSG}",
                          reasons=reasons_p + reasons_s, tests=tests)
    if reasons_p:
        if inp.lab:
            title, msg = "Discuss your cholesterol report with a doctor", "Several things in your answers and report call for a doctor's review soon rather than later."
        else:
            title, msg = "Get a lipid profile and see a doctor soon", "Several things in your answers call for a doctor's review soon rather than later."
        return TestAdvice(urgency="priority", tone="red", title=title, message=msg,
                          reasons=reasons_p + reasons_s, tests=tests)
    if reasons_s:
        if inp.lab:
            title, msg = "Discuss your cholesterol report with a doctor", "Your report and answers suggest it is worth a doctor's opinion."
        else:
            title, msg = "Get a lipid profile within the next 3 months", "A cholesterol blood test will help show where you really stand."
        return TestAdvice(urgency="soon", tone="amber", title=title, message=msg, reasons=reasons_s, tests=tests)
    if inp.lab:
        return TestAdvice(urgency="routine", tone="good",
                          title="Repeat your lipid profile within 5 years (sooner if your risk changes)",
                          message="Your cholesterol values look fine. Keep up your habits and repeat the test on schedule, or earlier if your health changes.",
                          reasons=["No major risk flags in your answers or report."], tests=tests)
    return TestAdvice(urgency="routine", tone="good",
                      title="Check your cholesterol at least every 5 years from age 20 (more often if your risk changes)",
                      message="Nothing here calls for urgent testing. Keep a regular schedule and test earlier if your health changes.",
                      reasons=["No major risk flags in your answers."], tests=tests)


# ------------------------------------------------------------------ actions / summary
def _actions(inp: AssessmentInput, bmi: float, advice: TestAdvice, factors: list[Factor]) -> list[Action]:
    st = {f.key: f.status for f in factors}
    c: list[tuple[str, str, str]] = []
    if _crisis(inp):
        c.append(("Get your blood pressure checked by a doctor today", _CRISIS_MSG, "medical"))
    elif advice.urgency == "priority":
        if inp.lab:
            c.append(("Discuss your cholesterol report with a doctor", "Take your report to a doctor soon; they can look at your cholesterol, sugar and BP and decide on treatment.", "medical"))
        else:
            c.append(("Get a lipid profile and see a doctor", "Share these results with a doctor soon; they can check your cholesterol, sugar and BP and decide on treatment.", "medical"))
    elif advice.urgency == "soon":
        if inp.lab:
            c.append(("Discuss your cholesterol report with a doctor", "Take your report to a doctor; it helps them judge your heart risk and what to do next.", "medical"))
        else:
            c.append(("Get a lipid profile in the next 3 months", "A simple blood test shows your cholesterol and helps your doctor judge your risk.", "medical"))
    if bmi < 16:
        c.append(("See a doctor or dietitian about your low weight", "A very low weight can have many causes; a professional can plan safe, nutritious eating for you.", "medical"))
    if inp.tobacco in ("smoke", "chew", "both"):
        c.append(("Quit tobacco", "Ask a doctor or call the national quitline 1800-11-2356 for help; quitting lowers your risk quickly.", "tobacco"))
    if inp.systolic is None:
        c.append(("Check your blood pressure", "Measure it at a pharmacy or clinic; it narrows down your risk estimate.", "monitoring"))
    elif st["bp"] in ("risk", "watch") and not _crisis(inp):
        c.append(("Bring your blood pressure down", "Cut salt, stay active, and have a doctor review your BP; high readings need treatment.", "medical" if st["bp"] == "risk" else "lifestyle"))
    if bmi >= 23 or st["waist"] == "risk":
        c.append(("Work towards a healthier weight", "Even losing 3-5 kg helps your BP, sugar and cholesterol; focus on portions and less sugar.", "weight"))
    if inp.activity != "active":
        c.append(("Move more", "Build up to 30 minutes of brisk walking, 5 days a week (150 minutes).", "activity"))
    if st["diet"] != "good":
        c.append(("Improve your food habits", "Use less oil, avoid vanaspati and daily fried food, and eat more vegetables, fruit and dal.", "diet"))
    if inp.sleep != "normal" or inp.stress == "high" or inp.alcohol != "none":
        c.append(("Look after sleep, stress and alcohol", "Aim for 7-8 hours of sleep, make time to unwind, and cut down alcohol.", "lifestyle"))
    if inp.diabetes == "unsure":
        c.append(("Get a sugar test", "Fasting sugar or HbA1c shows whether you have diabetes or pre-diabetes.", "monitoring"))
    fillers = [
        ("Keep up your healthy habits", "Stay active, eat plenty of vegetables and avoid tobacco.", "lifestyle"),
        ("Recheck your risk every year", "Update your numbers when your weight, BP or health changes.", "monitoring"),
        (("Repeat your lipid profile within 5 years", "Test again in about 5 years, or sooner if your risk changes.", "monitoring") if inp.lab else
         ("Check your cholesterol regularly", "Test at least every 5 years from age 20, more often if your risk changes.", "monitoring")),
    ]
    for f in fillers:
        if len(c) >= 3:
            break
        c.append(f)
    return [Action(priority=i + 1, title=t, detail=d, category=cat) for i, (t, d, cat) in enumerate(c[:6])]


def _summary(risk: RiskEstimate, ha: HeartAge, factors: list[Factor], bmi: float) -> str:
    if risk.percent is not None:
        s1 = f"Your estimated chance of a heart attack, stroke or other heart disease in the next 10 years is about {risk.percent:g}% ({risk.label.lower()})."
    else:
        s1 = f"Your estimated 10-year chance of heart disease is between {risk.low:g}% and {risk.high:g}% ({risk.label.lower()}), depending on your blood pressure."
    s2 = ha.message
    top = [f for f in factors if f.modifiable and f.status in ("risk", "watch")][:2]
    if top:
        s3 = "The biggest things you can improve are: " + " and ".join(f.label.lower() for f in top) + "."
    elif bmi < 18.5:
        s3 = "Your weight is low, so focus on eating enough nutritious food."
    else:
        s3 = "Your habits look good, so keep them up."
    return " ".join([s1, s2, s3])


def _heart_age_obj(inp: AssessmentInput, bmi: float, treated: bool) -> HeartAge:
    lab = inp.lab is not None
    smoker = _is_smoker(inp)
    ref_at_age = _ref_risk(inp.sex, inp.age, lab)

    def ha(sbp):
        r = _calc(inp, sbp=sbp, treated=treated, smoker=smoker, bmi=bmi, age=inp.age)
        v = heart_age(inp.sex, r, lab=lab)
        # the 20-year floor must never make someone look older than they are
        return min(v, inp.age) if r <= ref_at_age else v

    if inp.systolic is not None:
        v = ha(inp.systolic)
        low = high = v
        mid = v
    else:
        low, high = ha(125 if treated else 120), ha(150)
        low, high = min(low, high), max(low, high)
        v = None
        mid = round((low + high) / 2)
    diff = mid - inp.age
    if v is None:
        msg = (f"Your heart age is probably between {low} and {high}, depending on your blood pressure (your real age is {inp.age}). "
               "Measure your BP to narrow this down.")
    elif inp.age < 30:
        msg = "Heart age is most meaningful from age 30. Your habits now shape your heart for life."
    elif abs(diff) <= 1:
        msg = "Your heart age matches your real age."
    elif diff > 0:
        if v >= 100:
            msg = "Your heart is ageing much faster than you — like that of someone aged 100 or older."
        else:
            msg = f"Your heart is ageing faster than you — like that of someone aged {v}."
    elif bmi < 18.5:
        msg = f"Your estimated heart age is {v}, below your real age. Your low weight still needs attention."
    else:
        msg = "Your heart is younger than your age — keep it up!"
    return HeartAge(value=v, low=low, high=high, actual_age=inp.age, difference=diff, message=msg)


# ------------------------------------------------------------------ main entry
def assess(inp: AssessmentInput) -> AssessmentResult:
    from .diet import build_diet_plan  # lazy: diet.py is developed separately

    bmi = _bmi_value(inp)
    lab = inp.lab is not None
    age_used = max(30, min(74, inp.age))
    smoker = _is_smoker(inp)
    treated = bool(inp.bp_medicine)

    def pct(sbp):
        return _pct(_calc(inp, sbp=sbp, treated=treated, smoker=smoker, bmi=bmi, age=age_used))

    notes: list[str] = []
    if inp.systolic is not None:
        percent = pct(inp.systolic)
        low = high = percent
    else:
        percent = None
        low, high = pct(125 if treated else 120), pct(150)
        notes.append("We don't know your blood pressure, so we show a range. Measuring it at a pharmacy will narrow this down.")
    if inp.age < 30:
        notes.append("This score is designed for ages 30-74, so we show the estimate for age 30. At your age, the main value is building healthy habits now and lowering your lifetime risk.")
    elif inp.age > 74:
        notes.append("This score is designed for ages 30-74, so we show the estimate for age 74. Your real risk is likely higher.")
    if percent is not None:
        category, tone, label = _category(percent)
    else:
        cl, ch = _category(low)[0], _category(high)[0]
        category, tone, label = _category((low + high) / 2)
        if cl != ch:  # range straddles a threshold: say so instead of picking the worst case
            tone = "amber"
            label = "Low to moderate risk" if category == "low" else "Moderate to high risk"
    risk = RiskEstimate(
        percent=percent, low=low, high=high, category=category, tone=tone, label=label,
        model="framingham_lipid" if lab else "framingham_bmi",
        model_name="Framingham heart risk score (using your cholesterol report)" if lab else "Framingham heart risk score (no blood test)",
        age_used=age_used, note=" ".join(notes) or None,
    )

    ha = _heart_age_obj(inp, bmi, treated)
    factors = _factors(inp, bmi)
    advice = _test_advice(inp, bmi, risk, factors)
    return AssessmentResult(
        input=inp, risk=risk, heart_age=ha, summary=_summary(risk, ha, factors, bmi),
        measures=_measures(inp, bmi), factors=factors,
        what_if=_what_if(inp, bmi, age_used, treated),
        test_advice=advice, lab_results=_lab_results(inp),
        diet_plan=build_diet_plan(inp),
        actions=_actions(inp, bmi, advice, factors),
        disclaimer=DISCLAIMER, sources=list(SOURCES), engine_version=ENGINE_VERSION,
    )
