import re

import pytest

from backend.assessment_models import AssessmentInput, DietPlan
from backend.diet import build_diet_plan

BASE = {"age": 45, "sex": "male", "height_cm": 170, "weight_kg": 70}


def make(**kw):
    return AssessmentInput(**{**BASE, **kw})


def all_text(plan: DietPlan) -> str:
    return " ".join(str(v) for v in plan.model_dump().values()).lower()


FISH = r"fish|sardine|mackerel|bangda|rohu|salmon"
MEAT = r"chicken|mutton|meat|keema|sausage|salami"
EGG = r"\begg"


def test_veg_has_no_animal_flesh_or_egg():
    for kw in ({}, {"fried_food": "daily", "cooking_fat": "vanaspati", "alcohol": "heavy", "diabetes": "yes"}):
        text = all_text(build_diet_plan(make(diet_type="veg", **kw)))
        assert not re.search(f"{FISH}|{MEAT}|{EGG}", text)


def test_eggetarian_has_egg_no_fish_or_meat():
    plan = build_diet_plan(make(diet_type="eggetarian"))
    text = all_text(plan)
    assert re.search(EGG, text)
    assert not re.search(f"{FISH}|{MEAT}", text)
    assert any("egg" in f.name.lower() for f in plan.eat_more)


def test_nonveg_includes_fish_and_chicken():
    plan = build_diet_plan(make(diet_type="nonveg"))
    assert any("fish" in f.name.lower() for f in plan.eat_more)
    assert any("chicken" in f.name.lower() for f in plan.eat_more)
    assert re.search(FISH, plan.sample_day.lunch.lower() + plan.sample_day.dinner.lower())


def test_vanaspati_focus_and_swap():
    plan = build_diet_plan(make(cooking_fat="vanaspati", fried_food="daily"))
    assert "vanaspati" in plan.focus[0].lower()
    assert any("vanaspati" in s.instead_of.lower() for s in plan.swaps)
    assert "vanaspati" in plan.headline.lower()


def test_daily_fried_food_focus():
    plan = build_diet_plan(make(fried_food="daily"))
    assert any("fried" in f.lower() for f in plan.focus)


def test_high_ldl_puts_fibre_first():
    plan = build_diet_plan(make(lab={"total": 240, "hdl": 40, "ldl": 160}))
    assert any("ldl" in f.lower() for f in plan.focus)
    first = " ".join(f.name.lower() for f in plan.eat_more[:3])
    assert "oats" in first and "isabgol" in first
    assert any("3-4 teaspoons" in t for t in plan.daily_targets)


def test_diabetes_target_added():
    plan = build_diet_plan(make(diabetes="unsure"))
    assert any("spread carbs" in t for t in plan.daily_targets)
    assert not any("spread carbs" in t for t in build_diet_plan(make()).daily_targets)


def test_salty_note_for_high_bp():
    plan = build_diet_plan(make(systolic=150, diastolic=95))
    assert "no extra salt" in plan.sample_day.lunch.lower()


def test_healthy_person_gets_praise():
    plan = build_diet_plan(make(fried_food="rarely", sweets_sugary_drinks="rarely", salty_snacks_pickles="rarely",
                                fruit_veg="high", weight_kg=62, systolic=118, diastolic=76))
    assert 2 <= len(plan.focus) <= 4
    assert "keep it up" in plan.focus[0].lower() or "keep it up" in plan.headline.lower()


CASES = [
    {},
    {"diet_type": "nonveg", "alcohol": "heavy", "cooking_fat": "vanaspati", "fried_food": "daily",
     "sweets_sugary_drinks": "daily", "salty_snacks_pickles": "daily", "fruit_veg": "low", "diabetes": "yes",
     "weight_kg": 95, "lab": {"total": 260, "hdl": 35, "ldl": 170, "triglycerides": 220}},
    {"diet_type": "eggetarian", "cooking_fat": "ghee_butter", "fruit_veg": "low"},
    {"diet_type": "nonveg", "fried_food": "rarely", "fruit_veg": "high", "weight_kg": 55},
]


@pytest.mark.parametrize("kw", CASES)
def test_shape_validity_determinism(kw):
    inp = make(**kw)
    plan = build_diet_plan(inp)
    DietPlan.model_validate(plan.model_dump())
    assert plan == build_diet_plan(inp)
    assert plan.diet_type == inp.diet_type
    assert 2 <= len(plan.focus) <= 4
    assert 6 <= len(plan.eat_more) <= 8
    assert 5 <= len(plan.limit) <= 7
    assert 5 <= len(plan.swaps) <= 7
    assert plan.headline
    for value in plan.sample_day.model_dump().values():
        assert 0 < len(value) <= 160
