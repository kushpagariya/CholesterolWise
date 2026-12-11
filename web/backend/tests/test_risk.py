import math
import pathlib
import sys
import types

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))  # so `backend` imports from any cwd

from backend import risk
from backend.assessment_models import AssessmentInput, AssessmentResult, DietPlan, MealPlanDay
from backend.risk import assess, framingham_risk, heart_age


def _stub_diet(inp):
    return DietPlan(
        headline="x", focus=["a", "b"], eat_more=[], limit=[], swaps=[], daily_targets=[],
        sample_day=MealPlanDay(early_morning="a", breakfast="b", mid_morning="c", lunch="d", evening_snack="e", dinner="f"),
        diet_type=inp.diet_type,
    )


@pytest.fixture(autouse=True)
def _diet(monkeypatch):
    try:
        import backend.diet  # noqa: F401
    except ImportError:
        mod = types.ModuleType("backend.diet")
        mod.build_diet_plan = _stub_diet
        monkeypatch.setitem(sys.modules, "backend.diet", mod)
        import backend
        monkeypatch.setattr(backend, "diet", mod, raising=False)


def make(**kw):
    base = dict(age=50, sex="male", height_cm=170, weight_kg=78, systolic=135, diastolic=85)
    base.update(kw)
    return AssessmentInput(**base)


def test_formula_hand_check_man_bmi_model():
    s = (3.11296 * math.log(50) + 0.79277 * math.log(27) + 1.85508 * math.log(135) + 0.70953)
    expected = 1 - 0.88431 ** math.exp(s - 23.9388)
    got = framingham_risk("male", 50, 135, False, True, False, bmi=27)
    assert abs(got - expected) < 1e-9
    assert 0 < got < 1


def test_formula_hand_check_woman_lab_model():
    s = (2.32888 * math.log(55) + 1.20904 * math.log(220) - 0.70833 * math.log(45)
         + 2.82263 * math.log(140) + 0.69154)
    expected = 1 - 0.95012 ** math.exp(s - 26.1931)
    got = framingham_risk("female", 55, 140, True, False, True, total=220, hdl=45)
    assert abs(got - expected) < 1e-9


@pytest.mark.parametrize("sex", ["male", "female"])
@pytest.mark.parametrize("kw", [dict(bmi=26), dict(total=200, hdl=45)])
def test_monotonicity(sex, kw):
    base = dict(sex=sex, age=50, sbp=130, bp_treated=False, smoker=False, diabetes=False)
    r0 = framingham_risk(**base, **kw)
    assert framingham_risk(**{**base, "smoker": True}, **kw) > r0
    assert framingham_risk(**{**base, "sbp": 150}, **kw) > r0
    assert framingham_risk(**{**base, "age": 60}, **kw) > r0
    assert framingham_risk(**{**base, "diabetes": True}, **kw) > r0


def test_bp_unknown_range():
    r = assess(make(systolic=None, diastolic=None)).risk
    assert r.percent is None and r.low < r.high
    assert "We don't know your blood pressure" in r.note
    h = assess(make(systolic=None, diastolic=None)).heart_age
    assert h.value is None and h.low <= h.high


def test_bp_known_percent_equals_range():
    r = assess(make()).risk
    assert r.percent == r.low == r.high


def test_age_clamping():
    young = assess(make(age=20)).risk
    assert young.age_used == 30 and "age 30" in young.note
    old = assess(make(age=85)).risk
    assert old.age_used == 74 and "74" in old.note and "higher" in old.note
    assert assess(make(age=50)).risk.note is None


def test_heart_age_high_risk_smoker_and_ideal():
    smoker = assess(make(tobacco="smoke", systolic=150, diastolic=95, diabetes="yes", weight_kg=95)).heart_age
    assert smoker.value > smoker.actual_age and smoker.difference > 0
    assert "ageing faster" in smoker.message
    # ideal reference profile: BMI 22.5, SBP 120 untreated, no smoking/diabetes
    h = 170
    w = 22.5 * (h / 100) ** 2
    ideal = assess(make(weight_kg=round(w, 1), systolic=120, diastolic=75)).heart_age
    assert abs(ideal.difference) <= 1


def test_heart_age_function_bounds():
    assert heart_age("male", 1e-9, lab=False) == 20
    assert heart_age("male", 0.999, lab=True) == 100
    ref = framingham_risk("female", 60, 120, False, False, False, bmi=22.5)
    assert heart_age("female", ref, lab=False) == 60


def test_category_boundaries():
    assert risk._bmi_cat(18.4)[0] == "Underweight"
    assert risk._bmi_cat(18.5)[1] == "good" and risk._bmi_cat(22.9)[1] == "good"
    assert risk._bmi_cat(23.0)[1] == "amber" and risk._bmi_cat(24.9)[1] == "amber"
    assert risk._bmi_cat(25.0)[1] == "red"
    assert risk._waist_cat(90, "male")[1] == "red" and risk._waist_cat(89, "male")[1] == "amber"
    assert risk._waist_cat(85, "male")[1] == "amber" and risk._waist_cat(84, "male")[1] == "good"
    assert risk._waist_cat(80, "female")[1] == "red" and risk._waist_cat(75, "female")[1] == "amber"
    assert risk._waist_cat(74, "female")[1] == "good"
    assert risk._whtr_cat(0.49)[1] == "good" and risk._whtr_cat(0.5)[1] == "amber"
    assert risk._whtr_cat(0.59)[1] == "amber" and risk._whtr_cat(0.6)[1] == "red"
    assert risk._bp_cat(119, 79)[1] == "good"
    assert risk._bp_cat(120, 79)[0] == "Elevated"
    assert risk._bp_cat(129, 79)[0] == "Elevated"
    assert risk._bp_cat(130, 70)[1] == "amber" and risk._bp_cat(110, 80)[1] == "amber"
    assert risk._bp_cat(140, 70)[1] == "red" and risk._bp_cat(120, 90)[1] == "red"
    assert risk._bp_cat(180, 80)[0].startswith("Very high")
    assert risk._bp_cat(150, 120)[0].startswith("Very high")
    assert risk._bp_cat(None, None) == ("Not measured", "blue")


def test_measures_output():
    r = assess(make(waist_cm=95))
    m = {x.key: x for x in r.measures}
    assert m["bp"].value == "135/85 mmHg"
    assert m["waist"].tone == "red" and m["waist_height"].value == "0.56"
    r2 = assess(make())
    m2 = {x.key: x for x in r2.measures}
    assert m2["waist"].value is None and m2["waist"].category == "Not measured" and "waist_height" not in m2


def test_what_if():
    r = assess(make(tobacco="smoke", systolic=150, diastolic=95, weight_kg=85))
    keys = [w.key for w in r.what_if]
    assert keys == ["quit_smoking", "bp_to_120", "bmi_to_23", "all"]
    assert all(w.reduction > 0 for w in r.what_if)
    assert r.what_if[-1].reduction >= max(w.reduction for w in r.what_if[:-1])
    clean = assess(make(systolic=118, diastolic=76, weight_kg=65))
    assert clean.what_if == []
    one = assess(make(tobacco="smoke", systolic=118, diastolic=76, weight_kg=65))
    assert [w.key for w in one.what_if] == ["quit_smoking"]


def test_test_advice_levels():
    assert assess(make(age=25, weight_kg=60, systolic=110, diastolic=70)).test_advice.urgency == "routine"
    assert assess(make(age=45, weight_kg=60, systolic=110, diastolic=70)).test_advice.urgency == "soon"
    assert assess(make(diabetes="yes")).test_advice.urgency == "priority"
    a = assess(make(systolic=None, diastolic=None))
    assert "Blood pressure check" in a.test_advice.tests


def test_factor_sorting():
    f = assess(make(tobacco="smoke", activity="active")).factors
    order = {"risk": 0, "watch": 1, "good": 2, "unknown": 3}
    assert [order[x.status] for x in f] == sorted(order[x.status] for x in f)
    assert f[0].key == "tobacco"


@pytest.mark.parametrize("inp", [
    dict(),
    dict(sex="female", age=28, tobacco="chew", systolic=None, diastolic=None, bp_medicine=True, waist_cm=82,
         diabetes="unsure", family_history="yes", activity="low", sleep="short", stress="high",
         cooking_fat="vanaspati", fried_food="daily"),
    dict(sex="female", age=80, systolic=150, diastolic=92, lab=dict(total=260, hdl=38, ldl=195, triglycerides=210)),
    dict(age=60, lab=dict(total=180, hdl=62), tobacco="both", alcohol="heavy"),
])
def test_full_assess_validates(inp):
    res = assess(make(**inp))
    AssessmentResult.model_validate(res.model_dump())
    assert 3 <= len(res.actions) <= 6
    assert res.engine_version == "2.0.0" and len(res.sources) == 7
    assert res.risk.model == ("framingham_lipid" if inp.get("lab") else "framingham_bmi")
    if inp.get("lab"):
        assert {x.key for x in res.lab_results} >= {"total", "hdl", "non_hdl"}
    else:
        assert res.lab_results == []


# ---------------------------------------------------------------- review fixes
LIPID = "Lipid profile (total, LDL, HDL cholesterol and triglycerides)"


def test_b1_lab_report_raises_urgency_and_drops_lipid_test():
    base = dict(age=35, weight_kg=60, systolic=110, diastolic=70)
    for lab, urg in [(dict(total=250, hdl=50, ldl=170), "soon"),
                     (dict(total=250, hdl=50, ldl=100), "soon"),   # non-HDL 200
                     (dict(total=200, hdl=50, ldl=100, triglycerides=600), "soon"),
                     (dict(total=250, hdl=50, ldl=195), "priority")]:
        a = assess(make(**base, lab=lab))
        assert a.test_advice.urgency == urg, lab
        assert a.test_advice.title == "Discuss your cholesterol report with a doctor" or urg == "priority"
        assert LIPID not in a.test_advice.tests
        assert "lipid profile" not in a.actions[0].title.lower()
        assert a.test_advice.reasons
    ok = assess(make(**base, lab=dict(total=170, hdl=55, ldl=90)))
    assert ok.test_advice.urgency == "routine" and "Repeat your lipid profile" in ok.test_advice.title
    assert LIPID not in ok.test_advice.tests


def test_b2_hypertensive_crisis():
    a = assess(make(systolic=185, diastolic=100))
    t = a.test_advice
    assert t.urgency == "priority" and t.title == "Get your blood pressure checked by a doctor today"
    assert "go to the nearest emergency room now." in t.message
    assert a.actions[0].title == t.title and a.actions[0].category == "medical"
    assert assess(make(systolic=150, diastolic=121)).test_advice.urgency == "priority"
    bp = {m.key: m for m in a.measures}["bp"]
    assert "today" in bp.detail


def test_b3_bp_unknown_range_category():
    # straddling: low risk at 120, moderate at 150
    r = assess(make(age=50, sex="male", weight_kg=75, systolic=None, diastolic=None)).risk
    cats = {risk._category(r.low)[0], risk._category(r.high)[0]}
    assert len(cats) == 2 and r.tone == "amber" and " to " in r.label
    a = assess(make(age=50, weight_kg=75, systolic=None, diastolic=None))
    assert a.test_advice.urgency != "priority"
    assert any("depending on your blood pressure" in x for x in a.test_advice.reasons)
    # same category on both ends keeps its own label
    r2 = assess(make(age=32, sex="female", weight_kg=55, systolic=None, diastolic=None)).risk
    assert r2.label == "Low risk" and r2.tone == "good"
    # high at both ends can be priority
    r3 = assess(make(age=65, tobacco="smoke", diabetes="yes", systolic=None, diastolic=None)).risk
    assert r3.category == "high" and r3.label == "High risk"


def test_s1_s2_heart_age_floor_and_cap():
    young = assess(make(age=22, sex="female", weight_kg=55, systolic=110, diastolic=70)).heart_age
    assert young.difference <= 0 and "ageing faster" not in young.message
    assert "most meaningful from age 30" in young.message
    teen = assess(make(age=18, height_cm=170, weight_kg=60, systolic=110, diastolic=70)).heart_age
    assert teen.value <= 18
    old = assess(make(age=95, tobacco="smoke", diabetes="yes", systolic=170, diastolic=95, bp_medicine=True, weight_kg=95)).heart_age
    assert old.value >= 95
    big = assess(make(age=70, tobacco="both", diabetes="yes", systolic=200, diastolic=110, weight_kg=110)).heart_age
    assert big.value == 100 and "100 or older" in big.message
    m = assess(make(tobacco="smoke", systolic=150, diastolic=95, diabetes="yes", weight_kg=95)).heart_age.message
    assert "like that of someone aged" in m and "a 5" not in m


def test_s3_ghee_is_watch_and_lists_habits():
    f = {x.key: x for x in assess(make(cooking_fat="ghee_butter")).factors}["diet"]
    assert f.status == "watch" and "ghee" in f.detail
    f2 = {x.key: x for x in assess(make(cooking_fat="vanaspati", fried_food="daily")).factors}["diet"]
    assert "vanaspati" in f2.detail and "fried" in f2.detail


def test_s4_underweight():
    low = assess(make(weight_kg=44, height_cm=170))          # BMI 15.2
    f = {x.key: x for x in low.factors}["bmi"]
    assert f.status == "risk" and "doctor or dietitian" in f.detail
    assert low.test_advice.urgency in ("soon", "priority")
    assert any("BMI" in r for r in low.test_advice.reasons)
    assert any(a.title == "See a doctor or dietitian about your low weight" for a in low.actions)
    mild = assess(make(weight_kg=50, height_cm=170, age=22, systolic=110, diastolic=70))  # BMI 17.3
    assert {x.key: x for x in mild.factors}["bmi"].status == "watch"
    assert "keep it up" not in mild.heart_age.message and "keep them up" not in mild.summary
    dp = mild.diet_plan
    assert any("nutritious" in x for x in dp.focus)
    assert not any("3-4 teaspoons" in t for t in dp.daily_targets)


def test_s5_s6_modifiable_and_weight():
    a = assess(make())
    for f in a.factors:
        if f.status == "good":
            assert not f.modifiable
        if f.status in ("good", "unknown"):
            assert f.weight == 0
    fam = {f.key: f for f in assess(make(family_history="yes")).factors}["family_history"]
    assert fam.status == "risk" and not fam.modifiable and fam.weight > 0
    chol = {f.key: f for f in a.factors}["cholesterol"]
    assert chol.status == "unknown" and not chol.modifiable


def test_s8_single_schedule_statement():
    t = assess(make(age=25, weight_kg=60, systolic=110, diastolic=70)).test_advice
    assert t.title == "Check your cholesterol at least every 5 years from age 20 (more often if your risk changes)"
    assert "age 19" not in t.message and "2026" not in t.message
    assert any("acc.org" in s for s in risk.SOURCES)


def test_s9_no_bp_to_120_when_bp_unknown():
    a = assess(make(tobacco="smoke", weight_kg=85, systolic=None, diastolic=None))
    keys = [w.key for w in a.what_if]
    assert "bp_to_120" not in keys and "quit_smoking" in keys
    cur = risk._pct(risk._calc(a.input, sbp=135, treated=False, smoker=True, bmi=29.4, age=50))
    q = next(w for w in a.what_if if w.key == "quit_smoking")
    assert q.reduction == round(cur - q.risk_percent, 1)


def test_n7_diet_nonhdl_high_without_ldl():
    from backend.diet import build_diet_plan
    plan = build_diet_plan(make(lab=dict(total=260, hdl=50)))
    assert any("LDL" in x or "soluble fibre" in x for x in plan.focus)


def test_n9_elevated_bp_amber():
    assert risk._bp_cat(125, 75)[1] == "amber"
