import type { ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, ArrowUpRight, Ban, Check, Footprints, HeartPulse, Info, Moon, Printer, Salad, Scale, Stethoscope, Utensils } from 'lucide-react';
import type { Action, AssessmentResult, Factor, Measure, Tone } from '../assessment';
import { PageIntro, Source, ToneChip, toneColors } from '../components/ui';
import '../styles/dashboard.css';

type Props = { result: AssessmentResult | null; demo: boolean; onSample: () => void };

const GAUGE_MAX = 40;
const CX = 100;
const CY = 100;
const R = 78;

function point(value: number, radius = R) {
  const t = Math.min(Math.max(value, 0), GAUGE_MAX) / GAUGE_MAX;
  return { x: CX - radius * Math.cos(t * Math.PI), y: CY - radius * Math.sin(t * Math.PI) };
}
function arc(from: number, to: number) {
  const a = point(from);
  const b = point(to);
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${R} ${R} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function RiskGauge({ risk }: { risk: AssessmentResult['risk'] }) {
  const mid = risk.percent ?? (risk.low + risk.high) / 2;
  const shown = risk.percent !== null ? `${fmt(risk.percent)}%` : `${fmt(risk.low)}–${fmt(risk.high)}%`;
  const needle = point(mid, R - 14);
  const dot = point(mid);
  const aria = `10-year heart attack or stroke risk: ${risk.percent !== null ? `${fmt(risk.percent)} percent` : `${fmt(risk.low)} to ${fmt(risk.high)} percent`}, ${risk.label}`;
  return <svg className="db-gauge" viewBox="0 0 200 118" role="img" aria-label={aria}>
    <path d={arc(0, 10)} className="db-gauge-zone" stroke={toneColors.good} />
    <path d={arc(10, 20)} className="db-gauge-zone" stroke={toneColors.amber} />
    <path d={arc(20, GAUGE_MAX)} className="db-gauge-zone" stroke={toneColors.red} />
    <line x1={CX} y1={CY} x2={needle.x} y2={needle.y} className="db-gauge-needle" />
    <circle cx={CX} cy={CY} r="5" className="db-gauge-hub" />
    <circle cx={dot.x} cy={dot.y} r="6" className="db-gauge-dot" stroke={toneColors[risk.tone]} />
    <text x="14" y="116" className="db-gauge-tick" textAnchor="middle">0%</text>
    <text x="186" y="116" className="db-gauge-tick" textAnchor="middle">{GAUGE_MAX}%+</text>
    <text x={CX} y="86" textAnchor="middle" className="db-gauge-value" aria-hidden="true">{shown}</text>
  </svg>;
}

function HeartAgeCard({ result }: { result: AssessmentResult }) {
  const h = result.heart_age;
  const tone: Tone = h.difference > 0 ? (h.difference >= 5 ? 'red' : 'amber') : 'good';
  const heartText = h.value !== null ? String(h.value) : `${h.low}–${h.high}`;
  return <section className="white-panel db-card" aria-labelledby="db-heartage-h">
    <span className="mini-label">HEART AGE</span>
    <h2 id="db-heartage-h" className="db-card-title">Your heart age</h2>
    <div className="db-bignum" style={{ color: toneColors[tone] }}>{heartText}</div>
    <p className="db-muted">Your actual age is {h.actual_age}.</p>
  </section>;
}

function FactorItem({ f }: { f: Factor }) {
  const w = Math.max(4, Math.min(100, f.weight <= 1 ? f.weight * 100 : f.weight));
  const long = f.detail.length > 90;
  const tag = f.modifiable && f.status !== 'good' ? <span className="db-tag">You can change this</span> : null;
  return <li className="db-factor">
    <span className={`db-dot db-dot-${f.tone}`} aria-hidden="true" />
    <div className="db-factor-main">
      {long ? <details><summary><b>{f.label}</b>{tag}</summary><p>{f.detail}</p></details>
        : <div className="db-factor-line"><b>{f.label}</b>{tag}<span className="db-factor-detail">{f.detail}</span></div>}
      {f.weight > 0 && <div className="db-weight" role="img" aria-label={`Importance for you: ${Math.round(w)} out of 100`}><i style={{ width: `${w}%`, background: toneColors[f.tone] }} /></div>}
    </div>
  </li>;
}

function Factors({ factors }: { factors: Factor[] }) {
  const shown = factors.filter(f => f.status === 'risk' || f.status === 'watch');
  const good = factors.filter(f => f.status === 'good');
  const chol = factors.find(f => f.status === 'unknown' && /cholesterol/i.test(`${f.key} ${f.label}`));
  return <section className="db-section" aria-labelledby="db-factors-h">
    <div className="db-section-head"><h2 id="db-factors-h">What’s affecting your heart</h2>{shown.some(f => f.weight > 0) && <p>Bars show how important each is for you.</p>}</div>
    <div className="white-panel">
      {shown.length > 0 ? <ul className="db-list">{shown.map(f => <FactorItem f={f} key={f.key} />)}</ul> : <p className="db-muted">Nothing stands out as raising your risk.</p>}
      {good.length > 0 && <p className="db-good-line"><Check size={14} aria-hidden="true" /> <b>Working in your favour:</b> {good.map(f => f.label).join(', ')}</p>}
      {chol && <p className="db-small">Cholesterol not known yet.</p>}
    </div>
  </section>;
}

function WhatIf({ result }: { result: AssessmentResult }) {
  const { risk, what_if } = result;
  if (!what_if.length) return null;
  const current = risk.percent ?? (risk.low + risk.high) / 2;
  const max = Math.max(current, ...what_if.map(w => w.risk_percent), 1) * 1.05;
  return <section className="db-section" aria-labelledby="db-whatif-h">
    <div className="db-section-head"><h2 id="db-whatif-h">What if you made a change?</h2></div>
    <div className="white-panel">
      <ul className="db-list db-bars">
        <li className="db-bar-row"><span className="db-bar-label">Today</span><div className="db-bar-track"><i style={{ width: `${(current / max) * 100}%`, background: toneColors[risk.tone] }} /></div><span className="db-bar-val">{risk.percent !== null ? `${fmt(risk.percent)}%` : `${fmt(risk.low)}–${fmt(risk.high)}%`}</span></li>
        {what_if.map(w => <li className="db-bar-row" key={w.key}><span className="db-bar-label">{w.label}</span><div className="db-bar-track"><i style={{ width: `${(w.risk_percent / max) * 100}%`, background: toneColors.good }} /></div><span className="db-bar-val">{fmt(w.risk_percent)}% <em>−{fmt(Math.round(w.reduction * 10) / 10)}</em></span></li>)}
      </ul>
    </div>
  </section>;
}

function Measures({ measures }: { measures: Measure[] }) {
  if (!measures.length) return null;
  return <section className="db-section" aria-labelledby="db-measures-h">
    <div className="db-section-head"><h2 id="db-measures-h">Your body numbers</h2></div>
    <div className="db-measures">{measures.map(m => {
      const known = m.value !== null && m.value !== '';
      return <article className={`white-panel db-measure ${known ? '' : 'db-measure-empty'}`} key={m.key} title={known ? m.detail : undefined}>
        <h3>{m.label}</h3>
        <div className="db-measure-value">{known ? m.value : '—'}</div>
        {known ? <ToneChip tone={m.tone}>{m.category}</ToneChip> : <span className="neutral-pill">Not measured</span>}
        <p className="db-target">Target: {m.target}</p>
      </article>;
    })}</div>
  </section>;
}

const urgencyText = { routine: 'Routine', soon: 'Do this soon', priority: 'Priority' } as const;

function TestAdvice({ result }: { result: AssessmentResult }) {
  const t = result.test_advice;
  return <section className="db-section" aria-labelledby="db-test-h">
    <div className="db-section-head"><h2 id="db-test-h">Do you need a cholesterol test?</h2></div>
    <div className={`white-panel db-advice db-advice-${t.tone}`}>
      <div className="db-advice-top"><Stethoscope size={20} aria-hidden="true" /><h3>{t.title}</h3><ToneChip tone={t.tone}>{urgencyText[t.urgency]}</ToneChip></div>
      {t.urgency === 'priority' && <p className="db-body"><strong>{t.message}</strong></p>}
      {t.reasons.length > 0 && <ul className="db-bullets">{t.reasons.slice(0, 3).map(r => <li key={r}>{r}</li>)}</ul>}
      {t.tests.length > 0 && <div className="db-pills-row"><span className="db-small">Ask for:</span><ul className="db-chips">{t.tests.map(r => <li key={r}>{r}</li>)}</ul></div>}
    </div>
    {result.lab_results.length > 0 && <div className="white-panel db-labs"><span className="mini-label">YOUR LAB REPORT</span><ul className="db-list">{result.lab_results.map(l => <li className="db-lab" key={l.key} title={l.detail}><h4>{l.label}</h4><div className="db-lab-val"><strong>{l.value}<small> mg/dL</small></strong><ToneChip tone={l.tone}>{l.category}</ToneChip></div></li>)}</ul></div>}
  </section>;
}

const actionIcons: Record<Action['category'], ComponentType<{ size?: number }>> = {
  medical: Stethoscope, tobacco: Ban, activity: Footprints, diet: Utensils, weight: Scale, lifestyle: Moon, monitoring: HeartPulse,
};
const actionNames: Record<Action['category'], string> = { medical: 'Medical', tobacco: 'Tobacco', activity: 'Activity', diet: 'Food', weight: 'Weight', lifestyle: 'Lifestyle', monitoring: 'Checks' };

function Actions({ actions }: { actions: Action[] }) {
  if (!actions.length) return null;
  const sorted = [...actions].sort((a, b) => a.priority - b.priority).slice(0, 4);
  return <section className="db-section" aria-labelledby="db-actions-h">
    <div className="db-section-head"><h2 id="db-actions-h">Your action plan</h2></div>
    <ol className="db-actions">{sorted.map((a, i) => { const Icon = actionIcons[a.category] ?? Activity; return <li className="white-panel db-action" key={`${a.priority}-${a.title}`}><span className="db-num" aria-hidden="true">{i + 1}</span><span className="db-action-icon" aria-hidden="true"><Icon size={18} /></span>
      <details><summary>{a.title} <span className="db-tag">{actionNames[a.category]}</span></summary><p>{a.detail}</p></details></li>; })}</ol>
  </section>;
}

function DietTeaser({ diet }: { diet: AssessmentResult['diet_plan'] }) {
  return <section className="db-section" aria-labelledby="db-diet-h">
    <div className="white-panel db-diet">
      <h2 id="db-diet-h"><Salad size={20} aria-hidden="true" /> {diet.headline}</h2>
      <Link to="/diet" className="button primary db-btn">See my diet plan <ArrowRight size={17} /></Link>
    </div>
  </section>;
}

function Empty({ onSample }: { onSample: () => void }) {
  return <main className="page-wrap db-page"><PageIntro label="02 / YOUR HEART HEALTH REPORT" title="Your heart report starts here." description="Answer a few simple questions to see your heart risk in plain language." />
    <div className="empty-state"><span className="empty-icon"><HeartPulse size={38} strokeWidth={1.3} /></span><h2>Nothing to show yet.</h2>
      <p>After you answer a few questions, this page will show your 10-year heart risk, your heart age, what is affecting you, what you could change, and a simple action plan.</p>
      <div className="db-empty-actions"><Link className="button primary" to="/check">Check my heart risk <ArrowRight size={17} /></Link><button type="button" className="button secondary" onClick={onSample}>See an example <ArrowUpRight size={16} /></button></div></div>
  </main>;
}

export default function DashboardPage({ result, demo, onSample }: Props) {
  if (!result) return <Empty onSample={onSample} />;
  const { risk } = result;
  const rangeText = risk.percent !== null ? (risk.percent < 0.5 ? 'fewer than 1' : `about ${Math.round(risk.percent)}`) : `${Math.round(risk.low)} to ${Math.round(risk.high)}`;
  return <main className="page-wrap db-page">
    <PageIntro label="02 / YOUR HEART HEALTH REPORT" title="Your heart risk, explained." description="What your answers say about your heart, and what you can do about it.">
      <div className="page-actions db-noprint"><Link to="/check" className="button secondary small">Edit answers <ArrowUpRight size={16} /></Link><button type="button" onClick={() => window.print()} className="icon-button" aria-label="Print or save report as PDF"><Printer size={19} /></button></div>
    </PageIntro>
    {demo && <p className="db-demo"><span className="neutral-pill"><Info size={13} /> Example person — not real data</span></p>}

    <div className="db-hero">
      <section className="white-panel db-card db-risk" aria-labelledby="db-risk-h">
        <span className="mini-label">10-YEAR RISK</span>
        <h2 id="db-risk-h" className="db-card-title">Heart attack or stroke risk</h2>
        <RiskGauge risk={risk} />
        <div className="db-risk-label"><ToneChip tone={risk.tone}>{risk.label}</ToneChip></div>
        <p className="db-body db-caption">{rangeText === 'fewer than 1' ? 'Fewer than 1' : `About ${rangeText.replace(/^about /, '')}`} in 100 people like you may have a heart attack or stroke in 10 years</p>
        <p className="db-small" title={risk.note ?? undefined}>Green under 10%, amber 10–20%, red 20%+. Model: {risk.model_name}.</p>
      </section>
      <HeartAgeCard result={result} />
      <section className="white-panel db-card" aria-labelledby="db-sum-h"><span className="mini-label">IN SHORT</span><h2 id="db-sum-h" className="db-card-title">Your summary</h2><p className="db-body">{result.summary}</p></section>
    </div>

    <Factors factors={result.factors} />
    <WhatIf result={result} />
    <Measures measures={result.measures} />
    <TestAdvice result={result} />
    <Actions actions={result.actions} />
    <DietTeaser diet={result.diet_plan} />

    <p className="db-small db-disclaimer">{result.disclaimer}</p>
    {result.sources.length > 0 && <details className="db-sources"><summary>Sources</summary><div className="sources-row">{result.sources.map(s => /^https?:\/\//.test(s) ? <Source key={s} href={s}>{s.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</Source> : <span className="db-small" key={s}>{s}</span>)}</div></details>}
  </main>;
}
