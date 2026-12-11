"""Personalised diet & prevention plan (pure, deterministic, no I/O).

Basis: ICMR-NIN Dietary Guidelines for Indians 2024, AHA/NHLBI TLC diet, WHO salt and
fruit-and-vegetable advice. Invariants:
  * veg plans never mention fish, egg, chicken or meat anywhere; eggetarian plans may
    mention egg only; fish/chicken/red meat appear for nonveg only.
  * list sizes: focus 2-4, eat_more 6-8, limit 5-7, swaps 5-7.
  * the text never prescribes medicines and avoids absolute claims.
"""

from .assessment_models import AssessmentInput, DietPlan, FoodItem, MealPlanDay, Swap


def _bmi(inp: AssessmentInput) -> float:
    return inp.weight_kg / ((inp.height_cm / 100.0) ** 2)


# focus key -> (short phrase for headline, full focus sentence)
_FOCUS_TEXT = {
    "vanaspati": (
        "stop using vanaspati (dalda)",
        "Stop using vanaspati/dalda. It has trans fat, which raises bad (LDL) cholesterol and lowers good (HDL). "
        "Use a blend or rotate two oils (mustard, groundnut, rice-bran, sesame, soybean) in small amounts.",
    ),
    "fried": (
        "cut down fried food",
        "Fried food every day adds a lot of unhealthy fat. Keep samosa, pakora, puri and chips for once a week "
        "at most; choose roasted, steamed or baked snacks.",
    ),
    "ghee": (
        "use less ghee and butter",
        "Ghee and butter are rich in saturated fat. Use them in small amounts only (1 teaspoon a day) "
        "and cook mostly with a little vegetable oil.",
    ),
    "fruitveg": (
        "add more fruit and vegetables",
        "You eat few fruits and vegetables. Aim for at least 5 servings a day: half your plate vegetables "
        "at lunch and dinner, plus a whole fruit or two.",
    ),
    "salt": (
        "go easy on salt, pickle and papad",
        "Salty snacks, pickle and papad every day push salt intake up, and too much salt can raise blood pressure. "
        "Keep them to a few times a week and do not add extra salt at the table.",
    ),
    "sugar": (
        "cut back on sweets and sugary drinks",
        "Sweets and sugary drinks every day add sugar and calories that can raise weight, blood sugar and "
        "triglycerides. Keep them for special days and drink water, chaas or nimbu pani without sugar.",
    ),
    "ldl": (
        "add soluble fibre (oats, dal, nuts, isabgol)",
        "Your LDL (bad) cholesterol is high. Soluble fibre from oats, barley, dals, fruit, nuts and isabgol "
        "can help lower it, so have it every day.",
    ),
    "underweight": (
        "eat enough nutritious food",
        "Your weight is below the healthy range (BMI under 18.5). Eat enough nutritious food: more dal, milk or curd, "
        "nuts and other energy-rich snacks, in 3 meals and 2 snacks a day. See a doctor or dietitian if you are "
        "losing weight without trying.",
    ),
    "weight": (
        "keep portions moderate",
        "Your weight is above the healthy range for Indians (BMI 23 or more). Smaller portions of rice, roti and "
        "sweets, and more sabzi and dal, can help you lose weight slowly.",
    ),
}

_PRAISE = [
    "Your food habits already look heart-friendly. Keep it up and stay consistent.",
    "Keep eating a variety of vegetables, dals, whole grains and fruit, and keep fried food and sweets occasional.",
]


def _focus_keys(inp: AssessmentInput, bmi: float, ldl_high: bool) -> list[str]:
    tg_high = bool(inp.lab and inp.lab.triglycerides is not None and inp.lab.triglycerides >= 150)
    sugar_risk = bmi >= 23 or inp.diabetes in ("yes", "unsure") or tg_high
    bp_unknown_or_high = inp.systolic is None or inp.systolic >= 130
    keys: list[str] = []
    if bmi < 18.5:
        keys.append("underweight")
    if inp.cooking_fat == "vanaspati":
        keys.append("vanaspati")
    if inp.fried_food == "daily":
        keys.append("fried")
    if inp.cooking_fat == "ghee_butter":
        keys.append("ghee")
    if inp.fruit_veg == "low":
        keys.append("fruitveg")
    if inp.salty_snacks_pickles == "daily" and bp_unknown_or_high:
        keys.append("salt")
    if inp.sweets_sugary_drinks == "daily" or (inp.sweets_sugary_drinks == "weekly" and sugar_risk and (
            inp.diabetes == "yes" or tg_high)):
        keys.append("sugar")
    if ldl_high:
        keys.append("ldl")
    if bmi >= 23:
        keys.append("weight")
    return keys[:4]


def _sentence_case(text: str) -> str:
    return text[:1].upper() + text[1:]


def _headline(keys: list[str]) -> str:
    if not keys:
        return "Your eating habits look good. Keep it up and add fibre every day."
    phrases = [_FOCUS_TEXT[k][0] for k in keys[:2]]
    if len(phrases) == 1:
        return _sentence_case(phrases[0]) + "."
    text = _sentence_case(phrases[0]) + " and " + phrases[1]
    if "ldl" not in keys[:2]:
        text += ", and add fibre every day"
    return text + "."


def _eat_more(inp: AssessmentInput, ldl_high: bool, bmi: float = 22.0) -> list[FoodItem]:
    ranked: list[tuple[float, FoodItem]] = []
    under = bmi < 18.5

    def add(rank: float, name: str, why: str, how: str) -> None:
        ranked.append((rank, FoodItem(name=name, why=why, how=how)))

    low_fv = inp.fruit_veg == "low"
    add(0.0 if ldl_high else 1.0, "Oats, daliya and barley (jau)",
        "Rich in soluble fibre (beta-glucan). About 3 g beta-glucan a day can help lower LDL cholesterol by roughly 5-10%.",
        "About 40 g (4-5 tablespoons) dry oats or daliya as porridge, upma or in chilla batter once a day.")
    add(0.05 if under else 2.0, "Dals and legumes (rajma, chana, moong, masoor, sprouts)",
        "Good protein and soluble fibre that keep you full and can help lower cholesterol.",
        "1 katori cooked dal or legumes at lunch and dinner; add sprouts as a snack.")
    add(0.1 if low_fv else 3.0, "Vegetables (bhindi, brinjal, leafy greens, carrot, gourds)",
        "Fibre, potassium and plant compounds that support heart health; bhindi and brinjal add soluble fibre.",
        "Fill half your plate with sabzi and salad; include one green leafy vegetable daily.")
    add(0.2 if low_fv else 4.0, "Whole fruits (guava, apple, orange, papaya)",
        "Fibre, vitamin C and potassium. Whole fruit is better than juice, which has less fibre and more sugar.",
        "1-2 fruits a day, eaten whole and with skin where possible (e.g. guava, apple).")
    add(0.06 if under else (0.6 if ldl_high else 5.0), "Nuts and seeds (almonds, walnuts, groundnuts, flaxseed)",
        "Healthy unsaturated fats and fibre. Walnuts add plant omega-3, and flaxseed (alsi) adds fibre and plant omega-3.",
        "A small handful (about 30 g) of nuts a day, plus 1 tablespoon ground flaxseed in curd, roti dough or chaas.")
    add(6.0, "Whole grains and millets (jowar, bajra, ragi, brown rice)",
        "More fibre than polished rice or maida, so they release sugar slowly and keep you full.",
        "Swap part of your rice and wheat for jowar, bajra or ragi roti; keep rice portions small.")
    add(0.07 if under else 7.0, "Low-fat dairy (toned milk, curd, chaas)",
        "Protein and calcium with much less saturated fat than full-cream milk and malai.",
        "1-2 glasses toned milk, plus a bowl of curd or a glass of chaas a day (no sugar).")
    add(0.5 if ldl_high else 8.0, "Isabgol (psyllium husk)",
        "Very rich in soluble fibre; 1-2 teaspoons a day can help lower LDL cholesterol.",
        "1-2 teaspoons in a glass of water or curd, once a day, with plenty of water. Take it away from other tablets.")
    if inp.diet_type == "nonveg":
        add(3.5, "Fish (sardine, mackerel/bangda, rohu, salmon)",
            "Oily fish gives omega-3 fats that support the heart and can help lower triglycerides.",
            "Twice a week, as a grilled fish or light fish curry (about 100-150 g), not deep fried.")
        add(5.5, "Skinless chicken",
            "Lean protein with less saturated fat than red meat when the skin is removed.",
            "Up to 2-3 times a week as a light curry, grilled or tandoori style (about 100 g); remove the skin.")
    elif inp.diet_type == "eggetarian":
        add(0.08 if under else 5.5, "Eggs (boiled)",
            "Good protein. Up to 1 egg a day is fine for most healthy people.",
            "Up to 1 egg a day (fine for most healthy people), boiled or poached, not fried in ghee or butter.")
    ranked.sort(key=lambda pair: pair[0])
    return [item for _, item in ranked[:8]]


def _limit(inp: AssessmentInput, bmi: float) -> list[FoodItem]:
    ranked: list[tuple[float, FoodItem]] = []

    def add(rank: float, name: str, why: str, how: str) -> None:
        ranked.append((rank, FoodItem(name=name, why=why, how=how)))

    add(0 if inp.cooking_fat == "vanaspati" else 3,
        "Vanaspati/dalda and bakery fats (biscuits, puffs, cakes, namkeen)",
        "May contain trans fat, which raises LDL and lowers HDL cholesterol.",
        "Avoid vanaspati; read labels and skip items with 'hydrogenated fat' or 'bakery shortening'.")
    add({"daily": 1, "weekly": 2, "rarely": 6}[inp.fried_food],
        "Deep-fried snacks (samosa, pakora, puri, kachori, chips)",
        "Soak up a lot of oil and calories, which can raise cholesterol and weight.",
        "Keep to once a week or less; choose roasted, steamed or air-baked options.")
    add(3.5, "Reused frying oil",
        "Oil heated again and again can form harmful compounds and trans fat.",
        "Use fresh oil, do not reheat leftover frying oil, and shallow-fry or roast instead.")
    add(0.5 if inp.cooking_fat == "ghee_butter" else 4,
        "Ghee, butter, coconut oil and malai in excess",
        "High in saturated fat, which can raise LDL cholesterol.",
        "Total cooking oil/ghee 5-6 teaspoons a day at most; keep ghee to 1 teaspoon or less and skip malai.")
    if inp.diet_type == "nonveg":
        add(4.5, "Red and processed meat (mutton, keema, sausages, salami)",
            "Higher in saturated fat; processed meat is also high in salt.",
            "Keep to once a week or less in a small portion; prefer fish or skinless chicken.")
    sugar_rank = {"daily": 1.5, "weekly": 3.2, "rarely": 6}[inp.sweets_sugary_drinks]
    add(sugar_rank, "Sweets, added sugar and sugary drinks (mithai, cold drinks, packaged juice)",
        "Extra sugar adds calories and can raise triglycerides, weight and blood sugar.",
        "Under 5 teaspoons (about 25 g) of added sugar a day in total; mithai only on special days.")
    salt_rank = {"daily": 1.6, "weekly": 3.3, "rarely": 6}[inp.salty_snacks_pickles]
    add(salt_rank, "Pickles, papad, chips and instant noodles",
        "Very high in salt, which can raise blood pressure.",
        "Keep to a few times a week in small amounts; do not add extra salt at the table.")
    if inp.alcohol != "none":
        add(2.5 if inp.alcohol == "heavy" else 5, "Alcohol",
            "Alcohol adds calories and can raise triglycerides and blood pressure.",
            "Best to avoid it; if you drink, keep it occasional and in small amounts.")
    ranked.sort(key=lambda pair: pair[0])
    return [item for _, item in ranked[:7]]


def _swaps(inp: AssessmentInput, bmi: float) -> list[Swap]:
    ranked: list[tuple[float, Swap]] = []

    def add(rank: float, a: str, b: str, why: str) -> None:
        ranked.append((rank, Swap(instead_of=a, try_this=b, why=why)))

    add(0 if inp.cooking_fat == "vanaspati" else 5,
        "Vanaspati/dalda", "A blend, or two oils rotated (mustard, groundnut, rice-bran, sesame, soybean), in small amounts",
        "Removes trans fat and gives more unsaturated fat.")
    add({"daily": 1, "weekly": 2.5, "rarely": 6}[inp.fried_food],
        "Samosa or pakora", "Roasted chana, makhana or sprouts chaat",
        "Far less oil, and more fibre and protein.")
    add(0.5 if inp.cooking_fat == "ghee_butter" else 2,
        "Puri or paratha made with ghee", "Phulka or roti with dal, or a thin oil-brushed paratha",
        "Cuts saturated fat and calories.")
    add({"daily": 1.5, "weekly": 3, "rarely": 6}[inp.salty_snacks_pickles],
        "Namkeen or chips", "A handful of nuts or roasted peanuts",
        "Less salt and more healthy fat and fibre.")
    add(4, "Full-cream milk or malai", "Toned milk, curd or chaas",
        "Less saturated fat with the same protein and calcium.")
    add({"daily": 1.2, "weekly": 3.5, "rarely": 6}[inp.sweets_sugary_drinks],
        "Sugary tea (3 teaspoons)", "Tea with 1 teaspoon of sugar or less",
        "Cuts added sugar without giving up your tea.")
    add({"daily": 1.3, "weekly": 3.6, "rarely": 6}[inp.sweets_sugary_drinks],
        "Cold drink or packaged juice", "Nimbu pani with little salt and no sugar, or chaas",
        "Removes a big dose of sugar.")
    add(4.5, "Maida bread, biscuits or naan", "Whole-wheat or millet bread, roti or multigrain options",
        "More fibre and a slower rise in blood sugar.")
    add(0.8 if (bmi >= 23 or inp.diabetes != "no") else 5,
        "A heap of white rice", "Half the rice, plus more dal and sabzi",
        "Smaller carb portion and more fibre and protein.")
    if inp.diet_type == "nonveg":
        add(3.8, "Fried fish", "Grilled fish or fish curry", "Keeps the omega-3 benefit without extra oil.")
        add(4.2, "Mutton", "Skinless chicken or fish", "Less saturated fat.")
    ranked.sort(key=lambda pair: pair[0])
    return [s for _, s in ranked[:7]]


def _daily_targets(inp: AssessmentInput, bmi: float, ldl_high: bool) -> list[str]:
    tight = bmi >= 25 or ldl_high
    oil = ("Cooking oil/ghee: about 5-6 teaspoons (25-30 g) a day in total; do not cut it lower, you need enough energy"
           if bmi < 18.5 else
           "Cooking oil/ghee: no more than 3-4 teaspoons (15-20 g) a day in total, as you are overweight "
           "or your LDL is high" if tight
           else "Cooking oil/ghee: no more than 5-6 teaspoons (25-30 g) a day in total; less (3-4 tsp) if you "
                "are overweight or your LDL is high")
    targets = [
        oil,
        "Salt: under 1 level teaspoon (5 g) a day in total, including pickles and papad",
        "Fruit and vegetables: at least 5 servings (about 500 g)",
        "Fibre: a bowl of oats, dal or sprouts at 2 meals",
        "Nuts: a small handful (30 g)",
        "Added sugar: under 5 teaspoons (about 25 g) a day",
        "Water: 8 glasses",
        "Walk briskly 30 minutes, 5 days a week (150 min/week)",
    ]
    if inp.diabetes in ("yes", "unsure"):
        targets.append("Keep sweets and white rice portions small; spread carbs across meals")
    return targets


def _sample_day(inp: AssessmentInput) -> MealPlanDay:
    salty = inp.salty_snacks_pickles == "daily" or (inp.systolic is not None and inp.systolic >= 130)
    no_salt = " No extra salt or pickle." if salty else ""
    early = "Warm water + 5 soaked almonds + 2 walnut halves"
    mid = "Buttermilk (chaas) or a fruit"
    snack = "Roasted chana or sprouts chaat + tea with little sugar"
    if inp.diet_type == "veg":
        breakfast = "Vegetable oats upma or moong dal chilla with mint chutney + a guava"
        lunch = "2 phulkas (no ghee) + dal + seasonal sabzi + salad + small bowl of curd"
        dinner = ("Jowar/bajra roti or a small portion of brown rice + rajma/chana + lightly cooked "
                  "vegetables; finish 2-3 h before sleep")
    elif inp.diet_type == "eggetarian":
        breakfast = "Vegetable oats upma or moong dal chilla with mint chutney + 1 boiled egg + a guava"
        lunch = "2 phulkas (no ghee) + dal + seasonal sabzi + salad + small bowl of curd"
        dinner = ("Jowar/bajra roti or a small portion of brown rice + rajma/chana (or e.g. egg bhurji with "
                  "little oil) + vegetables; finish 2-3 h before sleep")
    else:
        breakfast = "Vegetable oats upma or moong dal chilla with mint chutney + a guava"
        lunch = ("2 phulkas (no ghee) + dal + sabzi + salad; e.g. grilled fish or light chicken curry "
                 "(no skin) 2-3 times a week")
        dinner = ("Jowar/bajra roti or a small portion of brown rice + rajma/chana (or e.g. fish curry "
                  "2 times a week) + vegetables; finish 2-3 h before sleep")
    def _with_note(text: str) -> str:
        return text + no_salt if len(text + no_salt) <= 160 else text

    return MealPlanDay(
        early_morning=early, breakfast=breakfast, mid_morning=mid,
        lunch=_with_note(lunch), evening_snack=snack, dinner=_with_note(dinner),
    )


def build_diet_plan(inp: AssessmentInput) -> DietPlan:
    bmi = _bmi(inp)
    ldl_high = bool(inp.lab and (
        (inp.lab.ldl is not None and inp.lab.ldl >= 130)
        or (inp.lab.ldl is None and inp.lab.total - inp.lab.hdl >= 160)))
    keys = _focus_keys(inp, bmi, ldl_high)
    focus = [_FOCUS_TEXT[k][1] for k in keys]
    for line in _PRAISE:
        if len(focus) >= 2:
            break
        focus.append(line)
    if not keys:
        focus = list(_PRAISE)
    return DietPlan(
        headline=_headline(keys),
        focus=focus,
        eat_more=_eat_more(inp, ldl_high, bmi),
        limit=_limit(inp, bmi),
        swaps=_swaps(inp, bmi),
        daily_targets=_daily_targets(inp, bmi, ldl_high),
        sample_day=_sample_day(inp),
        diet_type=inp.diet_type,
    )
