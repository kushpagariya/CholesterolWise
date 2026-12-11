import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .analysis import ENGINE_VERSION, analyze, reference_ranges
from .assessment_models import INPUT_LIMITS as ASSESS_LIMITS, AssessmentInput, AssessmentResult
from .models import AnalysisResponse, INPUT_LIMITS, Readings

_UNITS = {"age": "years", "height_cm": "cm", "weight_kg": "kg", "waist_cm": "cm", "systolic": "mmHg",
          "diastolic": "mmHg", "total": "mg/dL", "hdl": "mg/dL", "ldl": "mg/dL", "triglycerides": "mg/dL"}


def _engine_version() -> str:
    try:
        from . import risk
        return risk.ENGINE_VERSION
    except Exception:  # risk engine unavailable: report the legacy analysis engine
        return ENGINE_VERSION


def _assess_field_errors(errors) -> dict[str, str]:
    fields: dict[str, str] = {}
    for error in errors:
        loc = [part for part in error["loc"] if isinstance(part, str) and part != "body"]
        kind = error["type"]
        if kind in ("value_error", "assertion_error") and (not loc or loc[-1] not in ASSESS_LIMITS):
            text = str(error.get("msg", "")).removeprefix("Value error, ")
            lowered = text.lower()
            key = "hdl" if "hdl" in lowered else "systolic" if ("blood pressure" in lowered or "bp" in lowered or "diastolic" in lowered) else (loc[-1] if loc else None)
            if key:
                fields.setdefault(key, text)
            continue
        if not loc or kind == "json_invalid":
            continue
        key = loc[-1]
        if kind == "missing":
            message = "This answer is required."
        elif kind in ("greater_than_equal", "less_than_equal", "greater_than", "less_than") and key in ASSESS_LIMITS:
            lo, hi = ASSESS_LIMITS[key]
            message = f"Enter a value between {lo} and {hi} {_UNITS[key]}."
        elif kind in ("int_parsing", "int_from_float", "float_parsing", "float_type", "int_type", "finite_number"):
            message = "Enter a number."
        elif kind == "literal_error":
            message = "Choose one of the options."
        elif kind in ("bool_parsing", "bool_type"):
            message = "Choose yes or no."
        elif kind == "extra_forbidden":
            message = "This field is not recognised."
        else:
            message = "Check this answer."
        fields.setdefault(key, message)
    return fields


def create_app(static_dir: Path | None = None) -> FastAPI:
    app = FastAPI(title="CholesterolWise API", version=ENGINE_VERSION,
                  description="Server-side validation, educational cholesterol interpretation and a no-blood-test heart & cholesterol risk assessment (POST /api/assess). Nothing you enter is saved.")
    origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "").split(",") if origin.strip()]
    if origins:
        if "*" in origins:
            raise ValueError("Use explicit CORS_ORIGINS rather than a wildcard.")
        app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])

    @app.middleware("http")
    async def response_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        if request.url.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        if request.url.path.rstrip("/") == "/api/assess":
            found = _assess_field_errors(exc.errors())
            return JSONResponse(status_code=422, content={
                "message": "Please check the highlighted answers." if found else "Send valid JSON with your answers.",
                "field_errors": found})
        fields = {}
        for error in exc.errors():
            key = next((part for part in error["loc"] if part in INPUT_LIMITS or part == "sex"), None)
            if key is None:
                continue
            kind = error["type"]
            if kind == "missing":
                message = "Enter a value from your report."
            elif kind in ("float_type", "float_parsing", "finite_number", "greater_than"):
                message = "Enter a finite number greater than zero."
            elif kind == "less_than_equal":
                message = f"Check the units and value (maximum {INPUT_LIMITS[key]} mg/dL)."
            elif kind == "literal_error":
                message = "Choose one of the available HDL reference contexts."
            else:
                message = error["msg"]
            fields[key] = message
        # Never include the request body or raw input in error responses/logs.
        return JSONResponse(status_code=422, content={"message": "Check the highlighted values and try again." if fields else "Send valid JSON with LDL, HDL and total cholesterol values.", "field_errors": fields})

    @app.get("/api/health")
    def health():
        return {"status": "ok", "service": "cholesterolwise-api", "engine_version": _engine_version()}

    @app.get("/api/reference-ranges")
    def ranges():
        return reference_ranges()

    @app.post("/api/analyze", response_model=AnalysisResponse)
    def analyze_values(readings: Readings):
        return analyze(readings)

    @app.post("/api/assess", response_model=AssessmentResult)
    def assess_risk(answers: AssessmentInput):
        from . import risk
        return risk.assess(answers)

    @app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
    def unknown_api(path: str):
        return JSONResponse(status_code=404, content={"message": "API endpoint not found."})

    # A production build and API share the same origin; no CORS setup is needed.
    build = static_dir if static_dir is not None else Path(__file__).resolve().parents[1] / "dist"
    if build.is_dir():
        app.mount("/", StaticFiles(directory=build, html=True), name="website")
    return app


app = create_app()
