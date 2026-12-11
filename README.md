# CholesterolWise

CholesterolWise is a heart and cholesterol risk check for ordinary people, built as a college healthcare mini-project. It needs no blood test. The user answers questions about age, body measurements, blood pressure, health history, lifestyle and food habits. A Python API then estimates the 10-year risk of heart disease, a "heart age", the main things to change, a personalised Indian diet plan and a prioritised action plan.

The app is educational. It does not diagnose disease or prescribe treatment.

## Problem and solution

- **Problem:** Many people do not know their heart risk. A cholesterol test is rarely done as a routine check, and a lab report is hard to interpret without help. Advice is often generic.
- **Solution:** A short, guided check using things a person can measure or answer at home: a tape measure for the waist, a bathroom scale, a pharmacy or home blood pressure reading (or "I don't know"), and simple questions. A lipid profile is optional. If a person has one, its total and HDL cholesterol values are used to refine the estimate.
- **Output:** A dashboard that explains the result in plain language, can be printed or saved as PDF, and links to a diet plan.

## Run it locally

Requires Node.js 22.12+ and Python 3.12. Commands are for Windows PowerShell, run from the project root.

```powershell
cd web
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
npm install
npm run build
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Open `http://127.0.0.1:8000`. Interactive API documentation is at `http://127.0.0.1:8000/docs`. Stop the server with Ctrl+C.

After the dependencies are installed, `.\Start-CholesterolWise.ps1` from the project root builds the site and starts the server in one step. Add `-SkipBuild` to reuse the existing `web\dist` build.

**Development mode.** Run the API and the Vite dev server in separate terminals. Vite forwards `/api` requests to port 8000.

```powershell
# Terminal 1
cd web
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2, from the project root (run "npm --prefix web install" once first)
npm --prefix web run dev
```

Open the address Vite prints (`http://127.0.0.1:5173` by default). The app uses hash routing (`/#/check`, `/#/dashboard`, and so on), so every screen also works when served by FastAPI.

The existing private Sites preview cannot run Python and remains the previous frontend-only version until Python hosting is configured. Run the local server to use the backend-integrated version.

## Features by page

| Page | Route | What it does |
| --- | --- | --- |
| Home | `/#/` | One-screen landing page with a glossy, beating 3D heart and orbiting blood cells, a "Check my heart risk" button and a "See an example" button. |
| Heart risk check | `/#/check` | Four-step guided form (below). "Load an example person" fills in sample answers. |
| Dashboard | `/#/dashboard` | Compact view of the risk gauge, heart age, factors, "what if" scenarios, body numbers, lipid results (when a report is entered), cholesterol test advice, action plan and a diet teaser. Print / save as PDF through the browser print dialog. |
| Diet plan | `/#/diet` | Compact diet and prevention plan. A Vegetarian / Non-vegetarian switch shows the general guide for either type; after a check, the personalised plan is shown for the user's own diet type. FAQs included. |
| Analyzer | `/#/analyzer` | Redirects to the risk check. |

### The four steps of the risk check

1. **About you:** age (18 to 100), sex, height in cm or ft/in, weight in kg, and an optional waist measurement. Waist can be entered in inches (the default) or cm; the form converts it, and the API always receives cm.
2. **Health:** blood pressure (or "I don't know my BP"), whether BP medicine is taken, diabetes (yes / no / not sure), early heart disease or stroke in a parent or sibling, and an optional lipid report (total and HDL, with optional LDL and triglycerides).
3. **Lifestyle:** tobacco use (smoking, chewing tobacco, both, quit, or never), weekly activity, alcohol, sleep, and stress.
4. **Food habits:** diet type (vegetarian, eggetarian, non-vegetarian), cooking fat, fried food, sweets and sugary drinks, salty snacks and pickles, and fruit and vegetable servings.

Each step is validated before the user moves on. The check is sent to `POST /api/assess`. Answers are not stored.

## How the heart risk is calculated

The risk engine is in `web/backend/risk.py` and is a pure Python calculation with no external calls.

**Inputs used in the risk formula:** age, sex, systolic blood pressure, whether BP medicine is taken, smoking, diabetes, and either:

- **BMI version (no blood test, the default):** BMI from height and weight.
- **Lipid version (when a lab report is entered):** total cholesterol and HDL cholesterol in place of BMI. LDL and triglycerides are shown as results, but they are not used in the formula.

**Model:** the sex-specific Framingham 10-year general cardiovascular disease equation (D'Agostino et al., Circulation 2008). In summary, a weighted sum of log-transformed age, blood pressure, BMI or cholesterol values, plus smoking and diabetes terms is converted into a probability: `risk = 1 − S0^exp(sum − mean)`. The coefficients are in `risk.py`.

**How the result is shown:**

- **Age:** the score is designed for ages 30 to 74. Younger or older users see the value at the nearest limit, with a note.
- **Unknown blood pressure:** the app shows a range, calculated at systolic 120 (125 if on BP medicine) and at systolic 150. It asks the user to measure BP to narrow the range.
- **Risk categories:** under 10% is low, 10% to under 20% is moderate, and 20% or more is high. Displayed values are kept between 0.1% and 95%.
- **Heart age:** the age at which an ideal reference person (BP 120, non-smoker, no diabetes, BMI 22.5, or total cholesterol 170 and HDL 50 for the lipid version) would have the same risk. This follows the CDC MMWR 2015 approach. The result is limited to 20 to 100.

**Other measures and advice (not in the formula):**

- **BMI:** Indian cut-offs. Under 18.5 is underweight, 18.5 to 22.9 normal, 23 to 24.9 overweight, and 25 or more obese.
- **Waist:** South Asian cut-offs of 90 cm for men and 80 cm for women.
- **Waist-to-height ratio:** under 0.5 is healthy, 0.5 to under 0.6 is above healthy, and 0.6 or more is high.
- **Blood pressure:** ACC/AHA-style categories (normal, elevated, stage 1, stage 2, and very high).
- **Factors:** each factor is marked good, watch, risk or unknown. These include family history, activity, alcohol, sleep and stress, which are used for advice but not in the risk formula.
- **What-if scenarios:** the risk is recalculated for quitting smoking, BP at 120, and a healthy weight (BMI 22.9). Only scenarios that apply are shown, plus a combined scenario when there are two or more.
- **Cholesterol test advice:** one of three levels (priority, soon, or routine), with the reasons and suggested tests.
- **Action plan:** three to six prioritised next steps.

**Limitations**

- The Framingham equation was developed mainly in a white US population. It may underestimate risk in South Asians. The app says this on every result.
- The estimate is only as accurate as the answers and measurements. Blood pressure taken at home or in a pharmacy varies, and some people do not know their numbers.
- The BMI version uses BMI in place of cholesterol values, so it is an approximation when no lab report is available.
- Several known risk factors (family history, waist, diet, activity) are not in the formula, so the estimate may be lower than the true risk.
- The result is an educational estimate. It does not diagnose disease and does not replace a lipid profile or a doctor's advice.

## Personalised diet plan

`web/backend/diet.py` builds the plan from the same answers. It is based on the ICMR-NIN Dietary Guidelines for Indians (2024), the AHA/NHLBI Therapeutic Lifestyle Changes diet, and WHO salt and fruit and vegetable advice. The plan includes:

- **Focus points:** two to four points based on the answers, such as stopping vanaspati or cutting fried food.
- **Eat more:** up to eight foods, such as oats and barley, dals, vegetables, whole fruit, nuts and millets.
- **Limit:** up to seven items, such as vanaspati, deep-fried snacks, sweets and pickles.
- **Swaps:** up to seven everyday substitutions.
- **Daily targets:** oil of 25 to 30 g a day (15 to 20 g if overweight or LDL is high), salt under 5 g, at least 500 g of fruit and vegetables, and a walking goal.
- **Sample day:** meals that match the diet type. Vegetarian plans never mention fish, egg, chicken or meat. Eggetarian plans mention egg only.

The plan does not prescribe medicines.

## Tech stack

- **Frontend:** React 19, TypeScript, Vite, React Router (hash routing), Three.js with React Three Fiber and Drei, Lucide icons, custom CSS, Vitest.
- **Backend:** Python 3.12, FastAPI, Pydantic v2, Uvicorn.
- **Data:** no database, no accounts and no machine-learning model. The API processes each request in memory and does not store answers. The React results clear on reload.

The 3D heart on the home page is an original procedural educational illustration. It is not patient anatomy.

## Project layout

- `web/src/pages/`: CheckPage (wizard), DashboardPage, DietPage and the home page (`App.tsx`, `Scene.tsx` for the 3D heart).
- `web/src/assessment.ts`: frontend mirror of the `/api/assess` contract.
- `web/backend/main.py`: FastAPI app, routes and validation error messages.
- `web/backend/assessment_models.py`: request and response contract (Pydantic).
- `web/backend/risk.py`: risk engine, heart age, factors, what-if, advice and sources.
- `web/backend/diet.py`: personalised diet plan.
- `web/backend/analysis.py`: legacy LDL/HDL/total analyzer, kept for compatibility.

API details are in [backend setup and API reference](web/backend/README.md).

## Tests

```powershell
cd web
.venv\Scripts\python.exe -m pytest backend/tests -q
npm test
npm run build
```

- Backend: 102 pytest tests covering the risk engine, diet rules, the `/api/assess` contract and error messages, legacy endpoints, headers and static serving.
- Frontend: 13 Vitest tests covering the heart-check wizard validation and unit conversion.

Manual checks before a demo should include the home-page 3D scene, mobile navigation, the wizard's back and next behaviour, the waist unit switch, the diet switch and the print preview of the dashboard.

## Deploy on Render

Use this repository's root directory, Docker runtime, Dockerfile path `./Dockerfile`, and Docker context `.`. Leave the Docker start command empty so the image's CMD starts FastAPI. Set the health check to `/api/health`. The root Dockerfile builds React and serves the entire application from one service. `render.yaml` records these settings for Blueprint deployments.

For an existing failed service, deploy the latest commit after pushing these fixes. The `web/` source must be normal tracked files, not a Git submodule without a remote. Render's free service can take more than 50 seconds to wake; the browser allows 90 seconds for analysis requests.

## Deploy on Vercel

Keep the project Root Directory at the repository root (leave it blank in Vercel). The root `vercel.json` installs dependencies in `web`, builds the React app, and publishes `web/dist`. It routes `/api/*` to the Python ASGI function in `api/index.py`, which imports the same backend rules, including `/api/assess`. Both parts use the same domain, so leave `VITE_API_BASE_URL` empty and remove any stale value in the project's environment variables before redeploying.

Check `/` for the website and `/api/health` for the JSON service status after deployment. The Vercel frontend does not require the Render service because its own Python function handles the risk check.

## Sources

Risk model and heart age (listed in `web/backend/risk.py`):

- [Framingham Heart Study: 10-year cardiovascular disease risk functions](https://www.framinghamheartstudy.org/fhs-risk-functions/cardiovascular-disease-10-year-risk/)
- [CDC MMWR 2015 (heart age analysis)](https://www.cdc.gov/mmwr/preview/mmwrhtml/mm6434a6.htm)
- [PubMed 19582986](https://pubmed.ncbi.nlm.nih.gov/19582986/)
- [PMC4223160](https://pmc.ncbi.nlm.nih.gov/articles/PMC4223160)
- [AHA: 2017 hypertension guideline, top things to know](https://professional.heart.org/en/science-news/2017-hypertension-clinical-guidelines/top-things-to-know)
- [ACC/AHA: updated guideline for managing lipids and cholesterol (2026)](https://www.acc.org/About-ACC/Press-Releases/2026/03/13/18/01/ACCAHA-Issue-Updated-Guideline-For-Managing-Lipids-Cholesterol)
- [MedlinePlus: cholesterol levels](https://medlineplus.gov/lab-tests/cholesterol-levels/)

Diet plan and Diet page (listed in `web/src/pages/DietPage.tsx`):

- [ICMR-NIN Dietary Guidelines for Indians 2024](https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI24thJune2024fin.pdf)
- [NHLBI: Therapeutic Lifestyle Changes to lower cholesterol](https://www.nhlbi.nih.gov/health/TLC-Therapeutic-Lifestyle-Changes-Lower-Cholesterol)
- [AHA: cholesterol and diet](https://www.heart.org/en/health-topics/cholesterol/prevention-and-treatment-of-high-cholesterol-hyperlipidemia)
- [WHO: healthy diet](https://www.who.int/news-room/fact-sheets/detail/healthy-diet)

The disclaimer shown with every result: this is an educational estimate based on the Framingham risk score, not a diagnosis. Only a blood test can measure cholesterol, and results should be discussed with a doctor.
