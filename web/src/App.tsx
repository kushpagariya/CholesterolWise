import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, Info, Menu, ArrowUpRight, X } from 'lucide-react';
import { assess, AssessmentError, sampleInput, type AssessmentInput, type AssessmentResult } from './assessment';
import { SceneLoader } from './components/ui';
import CheckPage from './pages/CheckPage';
import DashboardPage from './pages/DashboardPage';
import DietPage from './pages/DietPage';

const Scene = lazy(() => import('./components/Scene'));

function Logo() { return <Link to="/" className="logo" aria-label="CholesterolWise home"><span className="logo-symbol"><Activity size={22} strokeWidth={2} /></span><span>CHOLESTEROL<span className="logo-blue">WISE</span></span></Link>; }

function Header({ dark }: { dark: boolean }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  return <header className={`site-header ${dark ? 'dark-header' : ''}`}><div className="header-inner"><Logo />
    <button className="menu-toggle icon-button" onClick={() => setOpen(!open)} aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open}>{open ? <X size={22} /> : <Menu size={22} />}</button>
    <nav aria-label="Main navigation" className={open ? 'navigation open' : 'navigation'}>
      <NavLink to="/" end>Home</NavLink><NavLink to="/check">Heart check</NavLink><NavLink to="/dashboard">My report</NavLink><NavLink to="/diet">Diet plan</NavLink>
    </nav><Link to="/check" className="header-cta">Check my heart <ArrowUpRight size={16} /></Link>
  </div></header>;
}

function Footer() { return <footer><div className="footer-inner"><Logo /><p>We don’t save your answers.</p></div></footer>; }

function Home({ onSample, reducedMotion }: { onSample: () => void; reducedMotion: boolean }) {
  return <section className="hero">
    <div className="hero-inner">
      <div className="hero-copy"><p className="hero-eyebrow">Heart &amp; cholesterol risk check</p><h1>Your heart.<br />Your habits.<br /><em>A clearer picture.</em></h1><p className="hero-description">Find your heart risk in 5 minutes — no blood test needed.</p><div className="hero-actions"><Link to="/check" className="button primary">Check my heart risk <ArrowRight size={19} /></Link><button type="button" onClick={onSample} className="text-button">See an example <ArrowUpRight size={17} /></button></div><p className="hero-reassurance">No blood test · Answers not saved</p></div>
      <div className="heart-stage"><div className="heart-glow" aria-hidden="true" /><Suspense fallback={<SceneLoader />}><Scene playing={!reducedMotion} /></Suspense><span className="heart-hint">Drag to turn the heart</span></div>
    </div>
  </section>;
}

function NotFound() { return <main className="page-wrap"><div className="empty-state"><span className="mini-label">PAGE NOT FOUND</span><h1>Let’s find a clearer path.</h1><p>This page doesn’t exist. Your next step is just a click away.</p><Link to="/" className="button primary">Back to home <ArrowRight size={17} /></Link></div></main>; }

export default function App() {
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const controllerRef = useRef<AbortController | null>(null);
  const requestId = useRef(0);
  const [demo, setDemo] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => { const media = window.matchMedia('(prefers-reduced-motion: reduce)'); const change = () => setReducedMotion(media.matches); media.addEventListener('change', change); return () => media.removeEventListener('change', change); }, []);
  useEffect(() => { window.scrollTo(0, 0); const titles: Record<string, string> = { '/': 'Heart & cholesterol risk check', '/check': 'Heart risk check', '/dashboard': 'Your heart health report', '/diet': 'Heart-healthy diet plan' }; document.title = `${titles[pathname] ?? 'Page not found'} | CholesterolWise`; }, [pathname]);
  useEffect(() => {
    controllerRef.current?.abort();
    requestId.current += 1;
    setBusy(false); setApiError(null); setServerErrors({});
    return () => { controllerRef.current?.abort(); };
  }, [pathname]);
  const runAssessment = async (input: AssessmentInput, isDemo: boolean, goTo: string = '/dashboard') => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const id = ++requestId.current;
    setBusy(true); setApiError(null); setServerErrors({});
    try {
      const next = await assess(input, controller.signal);
      if (controller.signal.aborted || id !== requestId.current) return;
      setResult(next); setDemo(isDemo);
      if (goTo !== pathname) navigate(goTo); else window.scrollTo(0, 0);
    } catch (error) {
      if (controller.signal.aborted || id !== requestId.current) return;
      setApiError(error instanceof Error ? error.message : 'Unable to complete the check. Please try again.');
      if (error instanceof AssessmentError) setServerErrors({ ...error.fieldErrors });
    } finally {
      if (id === requestId.current) setBusy(false);
    }
  };
  const loadSample = (goTo = '/dashboard') => { void runAssessment({ ...sampleInput }, true, goTo); };
  return <><a href="#main-content" className="skip-link" onClick={e => { e.preventDefault(); document.getElementById('main-content')?.focus(); }}>Skip to content</a><Header dark={pathname === '/'} /><div id="main-content" tabIndex={-1}>{busy && <div className="api-status" role="status"><Activity size={17} /> Calculating your heart risk…</div>}{apiError && <div className="api-error" role="alert"><Info size={18} /><span>{apiError}{pathname === '/check' ? ' Your answers are still filled in.' : ''}</span></div>}<Routes>
    <Route path="/" element={<Home onSample={() => loadSample()} reducedMotion={reducedMotion} />} />
    <Route path="/check" element={<CheckPage initial={result && !demo ? result.input : null} busy={busy} serverErrors={serverErrors} onSubmit={(input, isDemo) => { void runAssessment(input, isDemo); }} />} />
    <Route path="/analyzer" element={<Navigate to="/check" replace />} />
    <Route path="/dashboard" element={<DashboardPage result={result} demo={demo} onSample={() => loadSample()} />} />
    <Route path="/diet" element={<DietPage result={result} onSample={() => loadSample('/diet')} />} />
    <Route path="/learn" element={<Navigate to="/" replace />} />
    <Route path="/pcsk9" element={<Navigate to="/" replace />} />
    <Route path="*" element={<NotFound />} />
  </Routes></div><Footer /></>;
}
