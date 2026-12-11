# CholesterolWise API

The FastAPI backend validates every answer, runs the heart risk engine and the diet planner, and returns the results as JSON. React submits a JSON request and renders the response. All risk, heart-age and diet decisions are made in Python; there is no frontend fallback calculation. Nothing is stored: each request is processed in memory.

Main modules in this folder:

- `main.py`: app, routes, CORS, headers and validation error formatting.
- `assessment_models.py`: request and response contract (Pydantic). The frontend mirror is `web/src/assessment.ts`.
- `risk.py`: Framingham risk, heart age, body measures, factors, what-if scenarios, test advice and actions.
- `diet.py`: personalised diet plan.
- `analysis.py`: legacy LDL/HDL/total analyzer used by the old endpoints.

## Start

From the `web` directory, using Python 3.12 (PowerShell):

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
npm install
npm run build
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

The same server serves the website at `http://127.0.0.1:8000` and the interactive API documentation at `http://127.0.0.1:8000/docs`. The project-root `Start-CholesterolWise.ps1` script builds and starts both parts with one command.

For development, run the Python server and `npm run dev` in separate terminals. Vite proxies `/api` to port 8000. Use `--reload` with Uvicorn while changing Python code:

```powershell
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

## Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Service health and engine version |
| POST | `/api/assess` | No-blood-test heart and cholesterol risk assessment (main endpoint) |
| GET | `/api/reference-ranges` | Legacy: reference categories, input caps and formulas for the LDL/HDL/total analyzer |
| POST | `/api/analyze` | Legacy: validate LDL/HDL/total values and return the lab analysis |

Any other `/api/...` path returns HTTP 404 with `{"message": "API endpoint not found."}`.

## POST /api/assess

Send a JSON object with the answers. Numbers are JSON numbers. Unknown fields are rejected. Fields marked *optional* can be omitted.

Example request:

```json
{
  "age": 52,
  "sex": "male",
  "height_cm": 170,
  "weight_kg": 82,
  "waist_cm": 96,
  "systolic": 138,
  "diastolic": 88,
  "bp_medicine": false,
  "diabetes": "no",
  "family_history": "yes",
  "tobacco": "never",
  "activity": "low",
  "alcohol": "none",
  "sleep": "normal",
  "stress": "moderate",
  "diet_type": "nonveg",
  "cooking_fat": "mixed",
  "fried_food": "weekly",
  "sweets_sugary_drinks": "weekly",
  "salty_snacks_pickles": "weekly",
  "fruit_veg": "medium"
}
```

Call it from PowerShell:

```powershell
$body = @'
{"age":52,"sex":"male","height_cm":170,"weight_kg":82,"waist_cm":96,"systolic":138,"diastolic":88,"family_history":"yes","activity":"low","diet_type":"nonveg"}
'@
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/assess -ContentType 'application/json' -Body $body
```

### Request fields

**About you**

| Field | Type | Required | Allowed values and limits |
| --- | --- | --- | --- |
| `age` | integer | yes | 18 to 100 years |
| `sex` | string | yes | `male` or `female` |
| `height_cm` | number | yes | 120 to 220 cm |
| `weight_kg` | number | yes | 25 to 250 kg |
| `waist_cm` | number | no | 40 to 200 cm (omit if not measured). The API always takes cm; the website form accepts inches (default) or cm and converts before sending |

**Health**

| Field | Type | Required | Allowed values and limits |
| --- | --- | --- | --- |
| `systolic` | integer | no | 70 to 250 mmHg (upper BP number) |
| `diastolic` | integer | no | 40 to 150 mmHg (lower BP number) |
| `bp_medicine` | boolean | no | Default `false`. Taking BP medicine |
| `diabetes` | string | no | `yes`, `no` (default) or `unsure` |
| `family_history` | string | no | `yes`, `no` (default) or `unsure`. Parent or sibling with heart attack or stroke early (men under 55, women under 65) |

Blood pressure rules: enter both `systolic` and `diastolic`, or leave both out when the user does not know their BP. The diastolic value must be smaller than the systolic value.

**Lifestyle**

| Field | Type | Required | Allowed values (default) |
| --- | --- | --- | --- |
| `tobacco` | string | no | `never` (default), `former`, `smoke` (cigarettes, bidi or hookah), `chew` (chewing tobacco), `both` |
| `activity` | string | no | `low` (under 30 min a week), `some` (default, 30 to 149 min), `active` (150 min or more, moderate) |
| `alcohol` | string | no | `none` (default), `moderate`, `heavy` |
| `sleep` | string | no | `short` (under 6 h), `normal` (default, 6 to 9 h), `long` (over 9 h) |
| `stress` | string | no | `low`, `moderate` (default), `high` |

**Food habits**

| Field | Type | Required | Allowed values (default) |
| --- | --- | --- | --- |
| `diet_type` | string | no | `veg` (default), `eggetarian`, `nonveg` |
| `cooking_fat` | string | no | `vegetable_oil` (default), `mixed`, `ghee_butter`, `vanaspati` |
| `fried_food` | string | no | `rarely` (less than once a week), `weekly` (default), `daily` |
| `sweets_sugary_drinks` | string | no | `rarely`, `weekly` (default), `daily` |
| `salty_snacks_pickles` | string | no | `rarely`, `weekly` (default), `daily` |
| `fruit_veg` | string | no | `low` (0 to 1 servings a day), `medium` (default, 2 to 4), `high` (5 or more) |

**Optional lipid report**

`lab` is an object with the values from a lipid profile in mg/dL. Omit the whole object if there is no report.

| Field | Type | Required | Limits |
| --- | --- | --- | --- |
| `lab.total` | number | yes, if `lab` is sent | 50 to 1500 mg/dL |
| `lab.hdl` | number | yes, if `lab` is sent | 5 to 300 mg/dL. Must be lower than `lab.total` |
| `lab.ldl` | number | no | 10 to 1000 mg/dL |
| `lab.triglycerides` | number | no | 20 to 5000 mg/dL |

When `lab` is sent, the lipid version of the Framingham model is used (total and HDL cholesterol). When it is omitted, the BMI version is used.

### Response (200)

The response is an `AssessmentResult` object. The main fields are:

| Field | Contents |
| --- | --- |
| `input` | The request, with defaults filled in |
| `risk` | `percent` (null when BP is unknown), `low`, `high`, `category` (`low`, `moderate`, `high`), `tone`, `label`, `model` (`framingham_bmi` or `framingham_lipid`), `model_name`, `age_used` (age clamped to 30 to 74), `note` |
| `heart_age` | `value` (null when BP is unknown), `low`, `high`, `actual_age`, `difference`, `message` |
| `summary` | Plain-language summary of the result |
| `measures` | Body numbers: BMI, waist, waist-to-height ratio and blood pressure, each with `value`, `category`, `tone`, `detail` and `target` |
| `factors` | Factors with `key`, `label`, `status` (`good`, `watch`, `risk`, `unknown`), `tone`, `detail`, `modifiable` and `weight`. Sorted with risk first |
| `what_if` | Lower-risk scenarios that apply: `quit_smoking`, `bp_to_120`, `bmi_to_23`, and `all` when two or more apply. Each has `risk_percent` and `reduction` |
| `test_advice` | `urgency` (`routine`, `soon`, `priority`), `tone`, `title`, `message`, `reasons` and suggested `tests` |
| `lab_results` | Empty when no `lab` was sent. Otherwise total, HDL, LDL (if sent), triglycerides (if sent) and non-HDL cholesterol, each with `category` and `tone` |
| `diet_plan` | `headline`, `focus` (2 to 4), `eat_more` (up to 8), `limit` (up to 7), `swaps` (up to 7), `daily_targets`, `sample_day` (six meal slots) and `diet_type` |
| `actions` | Three to six prioritised next steps, each with `priority`, `title`, `detail` and `category` |
| `disclaimer` | Educational-use disclaimer text |
| `sources` | Source URLs (see `risk.py`) |
| `engine_version` | Risk engine version (`2.0.0`) |

Notes on the calculation:

- Displayed risk percentages are kept between 0.1% and 95% and rounded to one decimal place.
- If `systolic` is omitted, `risk.percent` is null and `risk.low` and `risk.high` give the range (BP 120 or 125 if on medicine, and BP 150). `heart_age.value` is null in this case and the range is given instead.
- Heart age uses the real age (limited to 20 to 100). The risk percentage uses the age clamped to 30 to 74.
- Risk categories: under 10% is `low`, 10% to under 20% is `moderate`, and 20% or more is `high`.

## Validation errors (HTTP 422)

When a request is invalid, `/api/assess` returns HTTP 422 with two fields:

```json
{
  "message": "Please check the highlighted answers.",
  "field_errors": {
    "age": "Enter a value between 18 and 100 years.",
    "systolic": "The lower BP number (diastolic) must be smaller than the upper number (systolic)."
  }
}
```

- `field_errors` maps each request field name (for `lab` fields, the name such as `total` or `hdl`) to a message suitable for display next to the input.
- `message` is `Please check the highlighted answers.` when at least one field was matched. If the body is not valid JSON, or no field can be matched, `message` is `Send valid JSON with your answers.` and `field_errors` is empty.
- Messages used in `field_errors`: `This answer is required.`, `Enter a value between X and Y <unit>.`, `Enter a number.`, `Choose one of the options.`, `Choose yes or no.` and `This field is not recognised.`.
- Request bodies are never echoed in error responses.

## Legacy endpoints

These endpoints are kept for compatibility with the earlier LDL/HDL/total analyzer. The website no longer uses them; the Analyzer route redirects to the risk check.

`POST /api/analyze` takes LDL, HDL and total cholesterol in mg/dL:

```json
{"ldl":120,"hdl":45,"total":210,"sex":"unspecified"}
```

Values must be JSON numbers in mg/dL. `sex` accepts `unspecified` (default), `male`, or `female` and selects the corresponding adult HDL reference context. Unknown fields, booleans, strings, non-finite numbers, zero or negative values, and obviously inconsistent totals are rejected with HTTP 422 and `{"message": ..., "field_errors": {...}}`. Upper input caps catch unit and typing errors; they are not clinical cutoffs.

`GET /api/reference-ranges` returns the reference categories, input caps and formulas used by that analyzer.

Calculation rules for the legacy analyzer:

- LDL and total cholesterol: the value is compared against reference-category cutoffs.
- HDL: the reference context is selected first, then the value is compared.
- Non-HDL cholesterol = total cholesterol − HDL cholesterol.
- Total/HDL ratio = total cholesterol ÷ HDL cholesterol, rounded to two decimal places using decimal half-up rounding.

LDL is taken from the report. It is not estimated with the Friedewald formula because triglycerides are not collected. Derived values are descriptive and are not used to calculate cardiovascular risk or recommend treatment.

## Health endpoint

`GET /api/health` returns:

```json
{"status": "ok", "service": "cholesterolwise-api", "engine_version": "2.0.0"}
```

## Headers and privacy

- Every `/api` response has `Cache-Control: no-store`. All responses have `X-Content-Type-Options: nosniff`.
- CORS is off unless `CORS_ORIGINS` is set (see Deployment). Allowed methods are GET and POST and the only allowed header is `Content-Type`.
- No patient records, accounts, database or external analysis services are used. The server processes values in memory. Reverse-proxy and hosting logs should also be configured so that request bodies are not recorded.

## Tests

```powershell
cd web
.venv\Scripts\python.exe -m pytest backend/tests -q
npm test
npm run build
```

The backend suite (102 tests) is in `backend/tests/`:

- `test_risk.py`: risk formula, heart age, categories, factors, what-if and advice.
- `test_diet.py`: diet plan rules, including vegetarian plans never mentioning meat, fish or egg.
- `test_assess_api.py`: `/api/assess` contract, validation messages and 422 format.
- `test_api.py`: health, legacy endpoints, headers, API documentation, static serving, CORS configuration and request isolation.

## Deployment

Deploy the entire `web` directory to a Python or container host, with `npm ci && npm run build` as the frontend build and `uvicorn backend.main:app --host 0.0.0.0 --port <assigned-port> --no-access-log` as the server command. The Dockerfile also builds and runs the complete application; it honors the host's `PORT` variable.

```powershell
docker build -t cholesterolwise .
docker run --rm -p 8000:8000 cholesterolwise
```

The `/api/assess` route is part of the same FastAPI app, so it is served automatically by the Render and Docker setup. On Vercel, `api/index.py` imports the same app, so `/api/assess` is served by the Python function.

The existing private Sites URL is a static preview and cannot execute this FastAPI service. Do not replace it with an API-dependent static build without a separately hosted API. The current backend-integrated version is verified locally; the prior published preview remains available until Python hosting is configured.

If hosting React separately, set `VITE_API_BASE_URL` before building React and set backend `CORS_ORIGINS` to the exact frontend HTTPS origin(s), comma separated. Same-origin deployment is the simplest configuration and needs neither setting. Use HTTPS for a remote deployment.
