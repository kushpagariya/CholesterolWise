import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, FlaskConical, ShieldCheck } from 'lucide-react';
import {
  INPUT_LIMITS, sampleInput,
  type Activity, type Alcohol, type AssessmentInput, type CookingFat, type DietType, type Frequency,
  type FruitVeg, type Sex, type Sleep, type Stress, type Tobacco, type YesNoUnsure,
} from '../assessment';
import { PageIntro } from '../components/ui';
import '../styles/check.css';

/** Form state: everything is a string so inputs stay editable. */
export type Draft = {
  age: string; sex: '' | Sex;
  heightUnit: 'cm' | 'ft'; heightCm: string; feet: string; inches: string;
  weight: string; waistUnit: 'in' | 'cm'; waist: string;
  systolic: string; diastolic: string; bpUnknown: boolean;
  bpMedicine: '' | 'yes' | 'no'; diabetes: '' | YesNoUnsure; family: '' | YesNoUnsure;
  labOpen: boolean; total: string; hdl: string; ldl: string; triglycerides: string;
  tobacco: '' | Tobacco; activity: '' | Activity; alcohol: '' | Alcohol; sleep: '' | Sleep; stress: '' | Stress;
  dietType: '' | DietType; cookingFat: '' | CookingFat; friedFood: '' | Frequency;
  sweets: '' | Frequency; salty: '' | Frequency; fruitVeg: '' | FruitVeg;
};

export const emptyDraft: Draft = {
  age: '', sex: '', heightUnit: 'cm', heightCm: '', feet: '', inches: '', weight: '', waistUnit: 'in', waist: '',
  systolic: '', diastolic: '', bpUnknown: false, bpMedicine: '', diabetes: '', family: '',
  labOpen: false, total: '', hdl: '', ldl: '', triglycerides: '',
  tobacco: '', activity: '', alcohol: '', sleep: '', stress: '',
  dietType: '', cookingFat: '', friedFood: '', sweets: '', salty: '', fruitVeg: '',
};

const STEP_TITLES = ['About you', 'Health', 'Lifestyle', 'Food'];

/** Which wizard step (1-based) each error key belongs to. */
const FIELD_STEP: Record<string, number> = {
  age: 1, sex: 1, height_cm: 1, weight_kg: 1, waist_cm: 1,
  systolic: 2, diastolic: 2, bp_medicine: 2, diabetes: 2, family_history: 2,
  total: 2, hdl: 2, ldl: 2, triglycerides: 2,
  tobacco: 3, activity: 3, alcohol: 3, sleep: 3, stress: 3,
  diet_type: 4, cooking_fat: 4, fried_food: 4, sweets_sugary_drinks: 4, salty_snacks_pickles: 4, fruit_veg: 4,
};
/** Display order of fields, used to find the "first" invalid one. */
const FIELD_ORDER = Object.keys(FIELD_STEP);

const LAB_KEYS = ['total', 'hdl', 'ldl', 'triglycerides'];

function num(s: string): number | null {
  const t = s.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function heightInCm(d: Draft): number | null {
  if (d.heightUnit === 'cm') return num(d.heightCm);
  const ft = num(d.feet);
  const inch = d.inches.trim() === '' ? 0 : num(d.inches);
  if (ft === null || inch === null) return null;
  return Math.round((ft * 12 + inch) * 2.54);
}

const CM_PER_IN = 2.54;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Waist in cm (1 decimal) from the typed value, or null if blank/invalid. */
export function waistInCm(d: Draft): number | null {
  const n = num(d.waist);
  if (n === null) return null;
  return d.waistUnit === 'in' ? round1(n * CM_PER_IN) : n;
}

function range(key: keyof typeof INPUT_LIMITS, label: string, unit: string, value: string, errors: Record<string, string>, errKey: string, whole = false) {
  const [lo, hi] = INPUT_LIMITS[key];
  const n = num(value);
  if (n === null) { errors[errKey] = `Please enter a number for ${label}.`; return; }
  if (whole && !Number.isInteger(n)) { errors[errKey] = `${label[0].toUpperCase()}${label.slice(1)} should be a whole number.`; return; }
  if (n < lo || n > hi) errors[errKey] = `${label[0].toUpperCase()}${label.slice(1)} should be between ${lo} and ${hi}${unit}.`;
}

export function validateStep(step: number, d: Draft): Record<string, string> {
  const e: Record<string, string> = {};
  const choice = (key: string, value: string, msg = 'Please choose one option.') => { if (!value) e[key] = msg; };
  if (step === 1) {
    if (d.age.trim() === '') e.age = 'Please enter your age.'; else range('age', 'age', ' years', d.age, e, 'age', true);
    choice('sex', d.sex, 'Please choose male or female.');
    if (d.heightUnit === 'cm') {
      if (d.heightCm.trim() === '') e.height_cm = 'Please enter your height.'; else range('height_cm', 'height', ' cm', d.heightCm, e, 'height_cm');
    } else if (d.feet.trim() === '') e.height_cm = 'Please enter your height in feet.';
    else {
      const cm = heightInCm(d);
      const [lo, hi] = INPUT_LIMITS.height_cm;
      if (cm === null || num(d.feet)! < 0) e.height_cm = 'Please enter feet and inches as numbers.';
      else if (cm < lo || cm > hi) e.height_cm = 'Height should be between about 3 ft 11 in and 7 ft 2 in.';
    }
    if (d.weight.trim() === '') e.weight_kg = 'Please enter your weight.'; else range('weight_kg', 'weight', ' kg', d.weight, e, 'weight_kg');
    if (d.waist.trim() !== '') {
      const [lo, hi] = INPUT_LIMITS.waist_cm;
      const cm = waistInCm(d);
      const inUnit = d.waistUnit === 'in';
      if (cm === null || cm < 0) e.waist_cm = 'Please enter a number for waist.';
      else if (cm < lo || cm > hi) {
        e.waist_cm = inUnit
          ? `Waist should be between ${Math.round(lo / CM_PER_IN)} and ${Math.round(hi / CM_PER_IN)} in.`
          : `Waist should be between ${lo} and ${hi} cm.`;
      }
    }
  }
  if (step === 2) {
    if (!d.bpUnknown) {
      const hasS = d.systolic.trim() !== '', hasD = d.diastolic.trim() !== '';
      if (!hasS && !hasD) e.systolic = "Enter your BP, or tick 'I don't know'";
      if (hasS && !hasD) e.diastolic = "Enter the lower number, or tick 'I don't know'";
      if (hasD && !hasS) e.systolic = "Enter the upper number, or tick 'I don't know'";
      if (hasS) range('systolic', 'upper BP number', '', d.systolic, e, 'systolic', true);
      if (hasD) range('diastolic', 'lower BP number', '', d.diastolic, e, 'diastolic', true);
      if (hasS && hasD && !e.systolic && !e.diastolic && num(d.diastolic)! >= num(d.systolic)!) {
        e.diastolic = 'Lower number must be smaller than the upper one.';
      }
    }
    choice('bp_medicine', d.bpMedicine);
    choice('diabetes', d.diabetes);
    choice('family_history', d.family);
    if (d.labOpen) {
      const any = LAB_KEYS.some(k => d[k as 'total'].trim() !== '');
      if (any) {
        if (d.total.trim() === '') e.total = 'Enter total cholesterol, or close this section.'; else range('total', 'total cholesterol', ' mg/dL', d.total, e, 'total');
        if (d.hdl.trim() === '') e.hdl = 'Enter HDL, or close this section.'; else range('hdl', 'HDL', ' mg/dL', d.hdl, e, 'hdl');
        if (d.ldl.trim() !== '') range('ldl', 'LDL', ' mg/dL', d.ldl, e, 'ldl');
        if (d.triglycerides.trim() !== '') range('triglycerides', 'triglycerides', ' mg/dL', d.triglycerides, e, 'triglycerides');
        if (!e.total && !e.hdl && num(d.hdl)! >= num(d.total)!) e.hdl = 'HDL must be lower than total cholesterol.';
      }
    }
  }
  if (step === 3) {
    choice('tobacco', d.tobacco); choice('activity', d.activity); choice('alcohol', d.alcohol);
    choice('sleep', d.sleep); choice('stress', d.stress);
  }
  if (step === 4) {
    choice('diet_type', d.dietType); choice('cooking_fat', d.cookingFat); choice('fried_food', d.friedFood);
    choice('sweets_sugary_drinks', d.sweets); choice('salty_snacks_pickles', d.salty); choice('fruit_veg', d.fruitVeg);
  }
  return e;
}

/** Convert a fully validated draft to the API payload. */
export function toInput(d: Draft): AssessmentInput {
  const bp = !d.bpUnknown && num(d.systolic) !== null && num(d.diastolic) !== null;
  const labAny = d.labOpen && LAB_KEYS.some(k => d[k as 'total'].trim() !== '');
  return {
    age: Number(d.age), sex: d.sex as Sex, height_cm: heightInCm(d) ?? 0, weight_kg: Number(d.weight),
    waist_cm: waistInCm(d),
    systolic: bp ? num(d.systolic) : null, diastolic: bp ? num(d.diastolic) : null,
    bp_medicine: d.bpMedicine === 'yes',
    diabetes: d.diabetes as YesNoUnsure, family_history: d.family as YesNoUnsure,
    tobacco: d.tobacco as Tobacco, activity: d.activity as Activity, alcohol: d.alcohol as Alcohol,
    sleep: d.sleep as Sleep, stress: d.stress as Stress,
    diet_type: d.dietType as DietType, cooking_fat: d.cookingFat as CookingFat,
    fried_food: d.friedFood as Frequency, sweets_sugary_drinks: d.sweets as Frequency,
    salty_snacks_pickles: d.salty as Frequency, fruit_veg: d.fruitVeg as FruitVeg,
    lab: labAny ? { total: Number(d.total), hdl: Number(d.hdl), ldl: num(d.ldl), triglycerides: num(d.triglycerides) } : null,
  };
}

export function draftFromInput(i: AssessmentInput): Draft {
  const s = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
  const hasBp = i.systolic != null && i.diastolic != null;
  return {
    ...emptyDraft,
    age: s(i.age), sex: i.sex, heightCm: s(i.height_cm), weight: s(i.weight_kg),
    waist: i.waist_cm == null ? '' : String(round1(i.waist_cm / CM_PER_IN)),
    systolic: s(i.systolic), diastolic: s(i.diastolic), bpUnknown: !hasBp,
    bpMedicine: i.bp_medicine ? 'yes' : 'no', diabetes: i.diabetes, family: i.family_history,
    labOpen: Boolean(i.lab), total: s(i.lab?.total), hdl: s(i.lab?.hdl), ldl: s(i.lab?.ldl), triglycerides: s(i.lab?.triglycerides),
    tobacco: i.tobacco, activity: i.activity, alcohol: i.alcohol, sleep: i.sleep, stress: i.stress,
    dietType: i.diet_type, cookingFat: i.cooking_fat, friedFood: i.fried_food,
    sweets: i.sweets_sugary_drinks, salty: i.salty_snacks_pickles, fruitVeg: i.fruit_veg,
  };
}

type Option<T extends string> = { value: T; label: string; hint?: string };

function ChoiceGroup<T extends string>({ field, name, legend, help, options, value, onChange, error, disabled, compact }: {
  field: string; name: string; legend: string; help?: string; options: Option<T>[]; value: '' | T;
  onChange: (v: T) => void; error?: string; disabled: boolean; compact?: boolean;
}) {
  const describedBy = [help ? `chk-${name}-help` : '', error ? `chk-${name}-err` : ''].filter(Boolean).join(' ') || undefined;
  return <fieldset className={`chk-group ${error ? 'has-error' : ''}`} data-field={field} disabled={disabled} aria-describedby={describedBy}>
    <legend>{legend}</legend>
    {help && <p className="chk-help" id={`chk-${name}-help`}>{help}</p>}
    <div className={`chk-choices ${compact ? 'compact' : ''}`}>
      {options.map(o => <label className="chk-choice" key={o.value}>
        <input type="radio" name={`chk-${name}`} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} aria-invalid={Boolean(error)} />
        <span className="chk-choice-body"><strong>{o.label}</strong>{o.hint && <small>{o.hint}</small>}</span>
      </label>)}
    </div>
    {error && <p className="field-error chk-error" id={`chk-${name}-err`} role="alert">{error}</p>}
  </fieldset>;
}

function NumField({ field, id, label, unit, value, onChange, error, help, disabled, optional, step }: {
  field: string; id: string; label: string; unit: string; value: string; onChange: (v: string) => void;
  error?: string; help?: string; disabled: boolean; optional?: boolean; step?: string;
}) {
  const describedBy = [help ? `${id}-help` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ') || undefined;
  return <div className={`chk-field ${error ? 'has-error' : ''}`}>
    <label htmlFor={id}>{label}{optional && <span className="chk-optional"> optional</span>}</label>
    <div className="chk-input">
      <input id={id} data-field={field} type="number" inputMode="decimal" step={step ?? 'any'} min="0" value={value} disabled={disabled}
        onChange={e => onChange(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={describedBy} />
      <span aria-hidden="true">{unit}</span>
    </div>
    {help && <p className="chk-help" id={`${id}-help`}>{help}</p>}
    {error && <p className="field-error chk-error" id={`${id}-err`} role="alert">{error}</p>}
  </div>;
}

const freq = (a: string, b: string, c: string): Option<Frequency>[] => [
  { value: 'rarely', label: a }, { value: 'weekly', label: b }, { value: 'daily', label: c },
];
const yesNo: Option<'yes' | 'no'>[] = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
const yesNoUnsure: Option<YesNoUnsure>[] = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'unsure', label: 'Not sure' }];

export default function CheckPage({ initial, busy, serverErrors, onSubmit }: {
  initial: AssessmentInput | null;
  busy: boolean;
  serverErrors: Record<string, string>;
  onSubmit: (input: AssessmentInput, demo: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => (initial ? draftFromInput(initial) : emptyDraft));
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [demo, setDemo] = useState(false);
  const [notice, setNotice] = useState('');
  const rootRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pending = useRef<{ focus: 'heading' | string } | null>(null);

  /** Focus after render so the right step is mounted. */
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    if (p.focus === 'heading') { headingRef.current?.focus(); return; }
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-field="${p.focus}"]`);
    if (!el) return;
    (el instanceof HTMLInputElement ? el : el.querySelector<HTMLElement>('input'))?.focus();
  }, [step, errors]);

  useEffect(() => {
    const keys = FIELD_ORDER.filter(k => serverErrors[k]);
    if (keys.length === 0) return;
    setErrors(serverErrors);
    if (keys.some(k => LAB_KEYS.includes(k))) setDraft(d => ({ ...d, labOpen: true }));
    pending.current = { focus: keys[0] };
    setStep(FIELD_STEP[keys[0]]);
  }, [serverErrors]);

  function edit(patch: Partial<Draft>, clear: string[] = []) {
    setDraft(d => ({ ...d, ...patch }));
    setDemo(false); setNotice('');
    if (clear.length) setErrors(prev => { const next = { ...prev }; clear.forEach(k => delete next[k]); return next; });
  }

  function goTo(n: number) { pending.current = { focus: 'heading' }; setErrors({}); setStep(n); }

  function next() {
    const e = validateStep(step, draft);
    if (Object.keys(e).length) {
      pending.current = { focus: FIELD_ORDER.find(k => e[k]) ?? '' };
      setErrors(e);
      return;
    }
    goTo(step + 1);
  }

  function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    if (step < 4) { next(); return; }
    for (let s = 1; s <= 4; s++) {
      const e = validateStep(s, draft);
      if (Object.keys(e).length) {
        pending.current = { focus: FIELD_ORDER.find(k => e[k]) ?? '' };
        setErrors(e); setStep(s);
        return;
      }
    }
    onSubmit(toInput(draft), demo);
  }

  function loadSample() {
    setDraft(draftFromInput(sampleInput));
    setErrors({}); setDemo(true);
    setNotice('Example loaded. You can edit any answer.');
  }

  function switchUnit(unit: 'cm' | 'ft') {
    if (unit === draft.heightUnit) return;
    if (unit === 'ft') {
      const cm = num(draft.heightCm);
      if (cm === null || cm <= 0) { edit({ heightUnit: 'ft', feet: '', inches: '' }, ['height_cm']); return; }
      let totalIn = Math.round(cm / 2.54);
      const feet = Math.floor(totalIn / 12); totalIn -= feet * 12;
      edit({ heightUnit: 'ft', feet: String(feet), inches: String(totalIn) }, ['height_cm']);
    } else {
      const cm = heightInCm(draft);
      edit({ heightUnit: 'cm', heightCm: cm && cm > 0 ? String(cm) : '' }, ['height_cm']);
    }
  }

  function switchWaist(unit: 'in' | 'cm') {
    if (unit === draft.waistUnit) return;
    const n = num(draft.waist);
    const conv = n === null ? draft.waist : String(unit === 'cm' ? round1(n * CM_PER_IN) : round1(n / CM_PER_IN));
    edit({ waistUnit: unit, waist: conv }, ['waist_cm']);
  }

  const d = draft;
  const err = errors;

  let body: ReactNode;
  if (step === 1) {
    body = <>
      <NumField field="age" id="chk-age" label="Your age" unit="years" value={d.age} disabled={busy} error={err.age}
        onChange={v => edit({ age: v }, ['age'])} step="1" />
      <ChoiceGroup field="sex" name="sex" legend="Sex" compact value={d.sex} disabled={busy} error={err.sex}
        options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} onChange={v => edit({ sex: v }, ['sex'])} />
      <div className={`chk-field ${err.height_cm ? 'has-error' : ''}`}>
        <div className="chk-label-row">
          <span className="chk-label" id="chk-height-label">Your height</span>
          <div className="chk-unit-toggle" role="group" aria-label="Height unit">
            <button type="button" disabled={busy} aria-pressed={d.heightUnit === 'cm'} onClick={() => switchUnit('cm')}>cm</button>
            <button type="button" disabled={busy} aria-pressed={d.heightUnit === 'ft'} onClick={() => switchUnit('ft')}>feet / inches</button>
          </div>
        </div>
        {d.heightUnit === 'cm'
          ? <div className="chk-input">
            <input id="chk-height" data-field="height_cm" type="number" inputMode="decimal" min="0" step="any" value={d.heightCm} disabled={busy}
              aria-labelledby="chk-height-label" aria-invalid={Boolean(err.height_cm)} aria-describedby={`chk-height-help${err.height_cm ? ' chk-height-err' : ''}`}
              onChange={e => edit({ heightCm: e.target.value }, ['height_cm'])} /><span aria-hidden="true">cm</span>
          </div>
          : <div className="chk-ftin">
            <div className="chk-input">
              <input id="chk-feet" data-field="height_cm" type="number" inputMode="numeric" min="0" step="1" value={d.feet} disabled={busy} aria-label="Height, feet"
                aria-invalid={Boolean(err.height_cm)} aria-describedby={`chk-height-help${err.height_cm ? ' chk-height-err' : ''}`}
                onChange={e => edit({ feet: e.target.value }, ['height_cm'])} /><span aria-hidden="true">ft</span>
            </div>
            <div className="chk-input">
              <input id="chk-inches" type="number" inputMode="decimal" min="0" step="any" value={d.inches} disabled={busy} aria-label="Height, inches"
                aria-invalid={Boolean(err.height_cm)} aria-describedby={`chk-height-help${err.height_cm ? ' chk-height-err' : ''}`}
                onChange={e => edit({ inches: e.target.value }, ['height_cm'])} /><span aria-hidden="true">in</span>
            </div>
          </div>}
        <p className="chk-help" id="chk-height-help">Stand straight, without shoes.</p>
        {err.height_cm && <p className="field-error chk-error" id="chk-height-err" role="alert">{err.height_cm}</p>}
      </div>
      <NumField field="weight_kg" id="chk-weight" label="Your weight" unit="kg" value={d.weight} disabled={busy} error={err.weight_kg} onChange={v => edit({ weight: v }, ['weight_kg'])} />
      <div className={`chk-field ${err.waist_cm ? 'has-error' : ''}`}>
        <div className="chk-label-row">
          <label className="chk-label" htmlFor="chk-waist">Waist<span className="chk-optional"> optional</span></label>
          <div className="chk-unit-toggle" role="group" aria-label="Waist unit">
            <button type="button" disabled={busy} aria-pressed={d.waistUnit === 'in'} onClick={() => switchWaist('in')}>inch</button>
            <button type="button" disabled={busy} aria-pressed={d.waistUnit === 'cm'} onClick={() => switchWaist('cm')}>cm</button>
          </div>
        </div>
        <div className="chk-input">
          <input id="chk-waist" data-field="waist_cm" type="number" inputMode="decimal" min="0" step="any" value={d.waist} disabled={busy}
            aria-invalid={Boolean(err.waist_cm)} aria-describedby={`chk-waist-help${err.waist_cm ? ' chk-waist-err' : ''}`}
            onChange={e => edit({ waist: e.target.value }, ['waist_cm'])} /><span aria-hidden="true">{d.waistUnit}</span>
        </div>
        <p className="chk-help" id="chk-waist-help">Measure around your belly at navel level, with a tailor's tape.</p>
        {err.waist_cm && <p className="field-error chk-error" id="chk-waist-err" role="alert">{err.waist_cm}</p>}
      </div>
    </>;
  } else if (step === 2) {
    body = <>
      <fieldset className="chk-group" disabled={busy}>
        <legend>Blood pressure</legend>
        <p className="chk-help">Use a home machine or a pharmacy check.</p>
        <div className="chk-bp">
          <NumField field="systolic" id="chk-systolic" label="Upper number (systolic)" unit="mmHg" value={d.systolic} disabled={busy || d.bpUnknown}
            error={err.systolic} onChange={v => edit({ systolic: v }, ['systolic', 'diastolic'])} step="1" />
          <NumField field="diastolic" id="chk-diastolic" label="Lower number (diastolic)" unit="mmHg" value={d.diastolic} disabled={busy || d.bpUnknown}
            error={err.diastolic} onChange={v => edit({ diastolic: v }, ['systolic', 'diastolic'])} step="1" />
        </div>
        <label className="chk-check">
          <input type="checkbox" checked={d.bpUnknown} disabled={busy}
            onChange={e => edit(e.target.checked ? { bpUnknown: true, systolic: '', diastolic: '' } : { bpUnknown: false }, ['systolic', 'diastolic'])} />
          <span>I don't know my blood pressure</span>
        </label>
      </fieldset>
      <ChoiceGroup field="bp_medicine" name="bpmed" legend="Do you take BP medicine?" compact value={d.bpMedicine} disabled={busy}
        error={err.bp_medicine} options={yesNo} onChange={v => edit({ bpMedicine: v }, ['bp_medicine'])} />
      <ChoiceGroup field="diabetes" name="diabetes" legend="Diabetes (high sugar) diagnosed by a doctor?" compact value={d.diabetes} disabled={busy}
        error={err.diabetes} options={yesNoUnsure} onChange={v => edit({ diabetes: v }, ['diabetes'])} />
      <ChoiceGroup field="family_history" name="family" compact value={d.family} disabled={busy} error={err.family_history}
        legend="Parent or sibling had a heart attack or stroke young (men before 55, women before 65)?"
        options={yesNoUnsure} onChange={v => edit({ family: v }, ['family_history'])} />
      <div className="chk-lab">
        <button type="button" className="chk-lab-toggle" aria-expanded={d.labOpen} aria-controls="chk-lab-panel" disabled={busy}
          onClick={() => edit({ labOpen: !d.labOpen }, LAB_KEYS)}>
          <FlaskConical size={18} /><span>I have a cholesterol report <em>optional</em></span><ChevronDown size={18} className="chk-chev" />
        </button>
        {d.labOpen && <div id="chk-lab-panel" className="chk-lab-panel">
          <p className="chk-help">Values in mg/dL. Total and HDL are needed.</p>
          <div className="chk-lab-grid">
            <NumField field="total" id="chk-total" label="Total cholesterol" unit="mg/dL" value={d.total} disabled={busy} error={err.total} onChange={v => edit({ total: v }, ['total', 'hdl'])} />
            <NumField field="hdl" id="chk-hdl" label="HDL (good) cholesterol" unit="mg/dL" value={d.hdl} disabled={busy} error={err.hdl} onChange={v => edit({ hdl: v }, ['total', 'hdl'])} />
            <NumField field="ldl" id="chk-ldl" label="LDL (bad) cholesterol" unit="mg/dL" optional value={d.ldl} disabled={busy} error={err.ldl} onChange={v => edit({ ldl: v }, ['ldl'])} />
            <NumField field="triglycerides" id="chk-tg" label="Triglycerides" unit="mg/dL" optional value={d.triglycerides} disabled={busy} error={err.triglycerides} onChange={v => edit({ triglycerides: v }, ['triglycerides'])} />
          </div>
        </div>}
      </div>
    </>;
  } else if (step === 3) {
    body = <>
      <ChoiceGroup<Tobacco> field="tobacco" name="tobacco" legend="Tobacco" value={d.tobacco} disabled={busy} error={err.tobacco}
        options={[{ value: 'never', label: 'No' }, { value: 'former', label: 'Quit' }, { value: 'smoke', label: 'Smoke' },
          { value: 'chew', label: 'Chew (gutka/khaini)' }, { value: 'both', label: 'Both' }]}
        onChange={v => edit({ tobacco: v }, ['tobacco'])} />
      <ChoiceGroup<Activity> field="activity" name="activity" legend="Activity per week" value={d.activity} disabled={busy} error={err.activity}
        options={[{ value: 'low', label: 'Less than 30 min' }, { value: 'some', label: '30 to 149 min' }, { value: 'active', label: '150 min or more' }]}
        onChange={v => edit({ activity: v }, ['activity'])} />
      <ChoiceGroup<Alcohol> field="alcohol" name="alcohol" legend="Alcohol" value={d.alcohol} disabled={busy} error={err.alcohol}
        options={[{ value: 'none', label: 'None' }, { value: 'moderate', label: 'Occasionally' }, { value: 'heavy', label: 'Often' }]}
        onChange={v => edit({ alcohol: v }, ['alcohol'])} />
      <ChoiceGroup<Sleep> field="sleep" name="sleep" legend="Sleep per night" value={d.sleep} disabled={busy} error={err.sleep}
        options={[{ value: 'short', label: 'Less than 6 hours' }, { value: 'normal', label: '6 to 9 hours' }, { value: 'long', label: 'More than 9 hours' }]}
        onChange={v => edit({ sleep: v }, ['sleep'])} />
      <ChoiceGroup<Stress> field="stress" name="stress" legend="Stress" value={d.stress} disabled={busy} error={err.stress}
        options={[{ value: 'low', label: 'Low' }, { value: 'moderate', label: 'Moderate' }, { value: 'high', label: 'High' }]}
        onChange={v => edit({ stress: v }, ['stress'])} />
    </>;
  } else {
    body = <>
      <ChoiceGroup<DietType> field="diet_type" name="diet" legend="Diet type" value={d.dietType} disabled={busy} error={err.diet_type}
        options={[{ value: 'veg', label: 'Vegetarian' }, { value: 'eggetarian', label: 'Eggetarian' }, { value: 'nonveg', label: 'Non-vegetarian' }]}
        onChange={v => edit({ dietType: v }, ['diet_type'])} />
      <ChoiceGroup<CookingFat> field="cooking_fat" name="fat" legend="Main cooking fat" value={d.cookingFat} disabled={busy} error={err.cooking_fat}
        options={[{ value: 'vegetable_oil', label: 'Vegetable oil' }, { value: 'mixed', label: 'Oil and ghee' },
          { value: 'ghee_butter', label: 'Ghee or butter' }, { value: 'vanaspati', label: 'Vanaspati' }]}
        onChange={v => edit({ cookingFat: v }, ['cooking_fat'])} />
      <ChoiceGroup<Frequency> field="fried_food" name="fried" legend="Fried food (puri, pakora, samosa)" value={d.friedFood} disabled={busy} error={err.fried_food}
        options={freq('Rarely', 'Few times a week', 'Daily')} onChange={v => edit({ friedFood: v }, ['fried_food'])} />
      <ChoiceGroup<Frequency> field="sweets_sugary_drinks" name="sweets" legend="Sweets and sugary drinks" value={d.sweets} disabled={busy} error={err.sweets_sugary_drinks}
        options={freq('Rarely', 'Few times a week', 'Daily')} onChange={v => edit({ sweets: v }, ['sweets_sugary_drinks'])} />
      <ChoiceGroup<Frequency> field="salty_snacks_pickles" name="salty" legend="Pickles, papad, salty snacks" value={d.salty} disabled={busy} error={err.salty_snacks_pickles}
        options={freq('Rarely', 'Few times a week', 'Daily')} onChange={v => edit({ salty: v }, ['salty_snacks_pickles'])} />
      <ChoiceGroup<FruitVeg> field="fruit_veg" name="fruitveg" legend="Fruits and vegetables" value={d.fruitVeg} disabled={busy} error={err.fruit_veg}
        options={[{ value: 'low', label: '0 to 1 a day' }, { value: 'medium', label: '2 to 4 a day' }, { value: 'high', label: '5 or more a day' }]}
        onChange={v => edit({ fruitVeg: v }, ['fruit_veg'])} />
    </>;
  }

  const errorCount = Object.keys(err).length;

  return <main className="page-wrap chk-page">
    <PageIntro label="01 / HEART RISK CHECK" title="Heart risk check" description="4 quick steps · no blood test needed" />
    <form className="analyzer-panel chk-panel" ref={rootRef} onSubmit={submit} noValidate aria-busy={busy}>
      <ol className="chk-steps" aria-label="Progress">
        {STEP_TITLES.map((t, i) => <li key={t} className={i + 1 === step ? 'current' : i + 1 < step ? 'done' : ''} aria-current={i + 1 === step ? 'step' : undefined}>
          <b>{i + 1}</b><span>{t}</span>
        </li>)}
      </ol>
      <div className="panel-heading chk-heading">
        <div>
          <span className="mini-label">STEP {step} OF 4</span>
          <h2 ref={headingRef} tabIndex={-1}>{STEP_TITLES[step - 1]}</h2>
        </div>
      </div>
      {errorCount > 0 && <p className="chk-summary" role="alert">Please fix the highlighted {errorCount === 1 ? 'answer' : 'answers'}.</p>}
      <div className="chk-body">{body}</div>
      <div className="form-bottom chk-nav">
        <div className="chk-nav-left">
          {step > 1 && <button type="button" className="button secondary" disabled={busy} onClick={() => goTo(step - 1)}><ArrowLeft size={18} /> Back</button>}
          {step === 1 && <button type="button" className="text-button" disabled={busy} onClick={loadSample}><FlaskConical size={16} /> Load an example person</button>}
        </div>
        {step < 4
          ? <button key="next" type="button" className="button primary" disabled={busy} onClick={next}>Next <ArrowRight size={18} /></button>
          : <button key="submit" type="submit" className="button primary" disabled={busy}>{busy ? 'Calculating…' : 'See my heart risk'} {!busy && <ArrowRight size={18} />}</button>}
      </div>
      {step > 1 && <div className="chk-sample-row"><button type="button" className="text-button" disabled={busy} onClick={loadSample}><FlaskConical size={16} /> Load an example person</button></div>}
      <p className="sample-notice" role="status">{notice}</p>
    </form>
    <p className="chk-reassure"><ShieldCheck size={16} /> We don't save your answers.</p>
  </main>;
}
