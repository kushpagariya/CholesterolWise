import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Apple, ArrowRight, ArrowUpRight, Ban, Bean, Check, Cigarette, Cookie, Droplets, Egg, Fish, Flame,
  Footprints, Leaf, Milk, Nut, Salad, Scale, Sparkles, Wheat, type LucideIcon,
} from 'lucide-react';
import type { AssessmentResult, DietPlan, FoodItem, MealPlanDay } from '../assessment';
import { Eyebrow, PageIntro, Source } from '../components/ui';
import '../styles/diet.css';


const MEALS: { key: keyof MealPlanDay; label: string; time: string }[] = [
  { key: 'early_morning', label: 'Early morning', time: '6:30 am' },
  { key: 'breakfast', label: 'Breakfast', time: '8:30 am' },
  { key: 'mid_morning', label: 'Mid-morning', time: '11:00 am' },
  { key: 'lunch', label: 'Lunch', time: '1:30 pm' },
  { key: 'evening_snack', label: 'Evening snack', time: '5:00 pm' },
  { key: 'dinner', label: 'Dinner', time: '8:00 pm' },
];

/** Pick a friendly icon from the food name (server text is free-form). */
function foodIcon(name: string, fallback: LucideIcon): LucideIcon {
  const n = name.toLowerCase();
  if (/oat|daliya|barley|jau|roti|atta|jowar|bajra|ragi|millet|rice|grain|wheat|maida/.test(n)) return Wheat;
  if (/rajma|chana|moong|masoor|dal|lentil|bean|sprout|pulse|legume/.test(n)) return Bean;
  if (/almond|walnut|nut|seed|flax|alsi|groundnut/.test(n)) return Nut;
  if (/fish|sardine|mackerel|rohu|prawn/.test(n)) return Fish;
  if (/egg/.test(n)) return Egg;
  if (/milk|curd|dahi|chaas|buttermilk|paneer|cream|malai|cheese|dairy/.test(n)) return Milk;
  if (/oil|ghee|butter|vanaspati|dalda|fat/.test(n)) return Droplets;
  if (/fried|samosa|pakora|puri|namkeen|chips|fry/.test(n)) return Flame;
  if (/biscuit|cake|puff|sweet|sugar|mithai|bakery|cookie|drink|soda/.test(n)) return Cookie;
  if (/fruit|apple|guava|orange|papaya/.test(n)) return Apple;
  if (/veg|bhindi|okra|brinjal|salad|spinach|palak|methi|leafy/.test(n)) return Salad;
  return fallback;
}

type GeneralPlan = Pick<DietPlan, 'eat_more' | 'limit' | 'swaps' | 'daily_targets' | 'focus'>;
type Mode = 'veg' | 'nonveg';

const COMMON_LIMIT: FoodItem[] = [
  { name: 'Fried snacks', why: 'Often made in reused oil.', how: 'Samosa, pakora, puri, namkeen: occasional only. Bake, roast or air-fry instead.' },
  { name: 'Bakery items', why: 'Biscuits, puffs and cakes carry trans fat and sugar.', how: 'Choose roasted chana, fruit or a few nuts.' },
  { name: 'Vanaspati, ghee, butter', why: 'Trans and saturated fat.', how: 'Keep total oil to 5 to 6 tsp a day. Rotate two oils such as mustard, groundnut or rice-bran.' },
  { name: 'Sugar and sweet drinks', why: 'Raise triglycerides and weight.', how: 'Under 5 tsp added sugar a day. Try chaas or nimbu pani.' },
  { name: 'Salt, pickles, papad', why: 'Too much salt raises blood pressure.', how: 'Under 1 level tsp of salt a day.' },
];

const COMMON_EAT: FoodItem[] = [
  { name: 'Oats, daliya, barley', why: 'Soluble fibre helps lower LDL.', how: 'A bowl of oats or daliya khichdi; jau in rotis and soups.' },
  { name: 'Dals, beans, sprouts', why: 'Fibre and protein, low in fat.', how: 'Rajma, chana, moong, masoor; isabgol 1 to 2 tsp in water.' },
  { name: 'Vegetables and fruit', why: 'Fibre and potassium; aim for 500 g a day.', how: 'Half the plate vegetables; guava, apple, orange.' },
  { name: 'Nuts and seeds', why: 'A small handful a day lowers LDL a little.', how: 'About 30 g almonds, walnuts or groundnuts; 1 tbsp ground alsi.' },
  { name: 'Whole grains and millets', why: 'Slower sugar release than maida.', how: 'Atta, jowar, bajra, ragi, brown rice.' },
];

const SHARED = {
  swaps: [
    { instead_of: 'Samosa or pakora', try_this: 'Roasted chana or sprouts chaat', why: '' },
    { instead_of: 'Maida paratha, white bread', try_this: 'Atta, jowar or bajra roti', why: '' },
    { instead_of: 'Full-cream milk, malai', try_this: 'Toned milk, curd or chaas', why: '' },
    { instead_of: 'Vanaspati or reused oil', try_this: 'A little fresh mustard or groundnut oil', why: '' },
    { instead_of: 'Biscuits with tea', try_this: 'A few almonds or a fruit', why: '' },
    { instead_of: 'Cold drink, sweet lassi', try_this: 'Plain chaas or lemon water', why: '' },
  ],
  daily_targets: [
    'Vegetables and fruit: 500 g or more',
    'Cooking oil: 5 to 6 tsp',
    'Salt: under 1 tsp',
    'Added sugar: under 5 tsp',
    'Nuts: one small handful (30 g)',
    'Activity: 150 minutes a week or more',
  ],
};

const GENERAL: Record<Mode, GeneralPlan> = {
  veg: {
    focus: [
      'Fill half your plate with vegetables; pick whole grains over maida.',
      'Keep cooking oil small; avoid vanaspati and reused oil.',
      'Use dals, beans, curd and paneer for protein.',
    ],
    eat_more: [
      ...COMMON_EAT,
      { name: 'Toned milk, curd, chaas', why: 'Protein and calcium, less saturated fat.', how: 'Choose these over malai and full-cream milk.' },
      { name: 'Paneer, tofu, soya', why: 'Good plant and dairy protein.', how: 'Use low-fat paneer; grill or lightly sauté.' },
    ],
    limit: [...COMMON_LIMIT, { name: 'Cream, malai, cheese', why: 'High in saturated fat.', how: 'Use curd or toned milk instead.' }],
    ...SHARED,
  },
  nonveg: {
    focus: [
      'Fill half your plate with vegetables; pick whole grains over maida.',
      'Choose fish or skinless chicken; keep red meat rare.',
      'Grill, bake or curry, and avoid deep-frying.',
    ],
    eat_more: [
      ...COMMON_EAT,
      { name: 'Fish (sardine, mackerel, rohu)', why: 'Omega-3 fats for your heart.', how: 'Twice a week, grilled or in curry, not fried.' },
      { name: 'Eggs and skinless chicken', why: 'Lean protein. One egg a day suits most people.', how: 'Boiled or poached eggs; chicken without skin.' },
      { name: 'Toned milk, curd, chaas', why: 'Protein and calcium, less saturated fat.', how: 'Choose these over malai and full-cream milk.' },
    ],
    limit: [...COMMON_LIMIT, { name: 'Red and processed meat', why: 'High in saturated fat.', how: 'Mutton, sausage, salami: rare. Choose fish or skinless chicken.' }],
    ...SHARED,
  },
};

const GENERAL_DAYS: Record<Mode, MealPlanDay> = {
  veg: {
    early_morning: 'Warm water with lemon, or unsweetened tea. Eat 4 almonds soaked overnight.',
    breakfast: 'Oats or vegetable daliya with a few nuts, or 2 besan chilla with mint chutney. One fruit.',
    mid_morning: 'A guava or an apple, or a glass of chaas.',
    lunch: '2 atta or jowar rotis, a bowl of dal or rajma, a large bowl of sabzi, cucumber and tomato salad, and a small bowl of curd.',
    evening_snack: 'Roasted chana or sprouts chaat, with tea without sugar. 1 tbsp ground flaxseed in curd works too.',
    dinner: 'Vegetable and moong dal khichdi with bhindi or lauki, and a salad. Keep it lighter than lunch.',
  },
  nonveg: {
    early_morning: 'Warm water with lemon, or unsweetened tea. Eat 4 almonds soaked overnight.',
    breakfast: 'Oats or daliya with fruit, or 1 boiled egg with 2 whole-wheat rotis or vegetable poha. Toned milk or tea.',
    mid_morning: 'A guava or an apple, or a glass of chaas.',
    lunch: '2 atta rotis or a small portion of brown rice, fish curry (rohu or sardine) or skinless chicken curry, a large bowl of sabzi and salad.',
    evening_snack: 'Roasted chana, sprouts chaat or a handful of nuts, with tea without sugar.',
    dinner: 'Grilled fish or skinless chicken tikka, 1 or 2 rotis, dal or sabzi, and a large salad.',
  },
};

const LIFESTYLE: { icon: LucideIcon; text: string }[] = [
  { icon: Footprints, text: 'Walk briskly: 150 minutes a week or more.' },
  { icon: Cigarette, text: 'Stay tobacco-free (including gutka and khaini).' },
  { icon: Scale, text: 'Watch your waist and get a lipid profile checked.' },
];

const SOURCES: { href: string; label: string }[] = [
  { href: 'https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI24thJune2024fin.pdf', label: 'ICMR-NIN Dietary Guidelines for Indians 2024' },
  { href: 'https://www.nhlbi.nih.gov/health/TLC-Therapeutic-Lifestyle-Changes-Lower-Cholesterol', label: 'NHLBI: TLC to lower cholesterol' },
  { href: 'https://www.heart.org/en/health-topics/cholesterol/prevention-and-treatment-of-high-cholesterol-hyperlipidemia', label: 'AHA: Cholesterol and diet' },
  { href: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet', label: 'WHO: Healthy diet' },
];

function FoodCards({ items, kind }: { items: FoodItem[]; kind: 'eat' | 'limit' }) {
  const fallback = kind === 'eat' ? Leaf : Ban;
  return (
    <ul className={`dp-cards dp-${kind}`}>
      {items.map((f) => {
        const Icon = foodIcon(f.name, fallback);
        return (
          <li className="dp-card" key={f.name} title={f.how}>
            <span className="dp-card-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.7} /></span>
            <div><h3>{f.name}</h3><p>{f.why}</p></div>
          </li>
        );
      })}
    </ul>
  );
}

function Section({ id, tone, title, children }: { id: string; tone: 'teal' | 'amber' | 'blue' | 'navy'; title: string; children: ReactNode }) {
  return (
    <section className={`dp-section dp-tone-${tone}`} aria-labelledby={id}>
      <div className="dp-section-head"><h2 id={id}>{title}</h2></div>
      {children}
    </section>
  );
}

function Swaps({ swaps }: { swaps: { instead_of: string; try_this: string }[] }) {
  return (
    <ul className="dp-swaps">
      {swaps.slice(0, 6).map((s) => (
        <li key={s.instead_of + s.try_this}>
          <span className="dp-swap-from">{s.instead_of}</span>
          <ArrowRight size={16} className="dp-swap-arrow" aria-label="try" />
          <span className="dp-swap-to">{s.try_this}</span>
        </li>
      ))}
    </ul>
  );
}

function Targets({ items }: { items: string[] }) {
  return <ul className="dp-targets">{items.slice(0, 6).map((t) => <li key={t}><span aria-hidden="true"><Check size={12} strokeWidth={3} /></span>{t}</li>)}</ul>;
}

function Timeline({ day }: { day: MealPlanDay }) {
  return (
    <ol className="dp-timeline">
      {MEALS.map((m) => (
        <li key={m.key}>
          <span className="dp-time"><b>{m.label}</b><small>{m.time}</small></span>
          <p>{day[m.key]}</p>
        </li>
      ))}
    </ol>
  );
}

function Lifestyle() {
  return <ul className="dp-life">{LIFESTYLE.map((l) => <li key={l.text}><l.icon size={16} aria-hidden="true" />{l.text}</li>)}</ul>;
}

function Sources() {
  return (
    <details className="dp-sources">
      <summary>Sources and note</summary>
      <div>{SOURCES.map((s) => <Source key={s.href} href={s.href}>{s.label}</Source>)}</div>
      <p>General education, not medical advice. If you have diabetes, heart or kidney disease, or take medicines, ask your doctor or a dietitian first.</p>
    </details>
  );
}

function DietSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <div className="dp-toggle" role="group" aria-label="Diet type">
      {(['veg', 'nonveg'] as const).map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => onChange(m)}>{m === 'veg' ? 'Vegetarian' : 'Non-vegetarian'}</button>
      ))}
    </div>
  );
}

export default function DietPage({ result, onSample }: { result: AssessmentResult | null; onSample: () => void }) {
  const [pick, setPick] = useState<Mode | null>(null);
  const plan = result?.diet_plan ?? null;
  const own: Mode | null = plan ? (plan.diet_type === 'nonveg' ? 'nonveg' : 'veg') : null;
  const mode: Mode = pick ?? own ?? 'veg';
  const useOwn = plan !== null && mode === own;

  const intro = (
    <PageIntro label="03 / EAT FOR YOUR HEART" title="Your heart-healthy food plan." description="Simple everyday Indian foods that help keep cholesterol in check.">
      <div className="page-actions dp-intro-actions">
        <DietSwitch mode={mode} onChange={setPick} />
      </div>
    </PageIntro>
  );

  const g = GENERAL[mode];
  const src = useOwn && plan ? plan : null;
  const eat = src?.eat_more.length ? src.eat_more : g.eat_more;
  const limit = src?.limit.length ? src.limit : g.limit;
  const swaps = src?.swaps.length ? src.swaps : g.swaps;
  const targets = plan?.daily_targets.length ? plan.daily_targets : g.daily_targets;
  const day = src ? src.sample_day : GENERAL_DAYS[mode];
  const focus = (plan ? plan.focus : g.focus).slice(0, 3);

  return (
    <main className="page-wrap dp-page">
      {intro}
      {!result || !plan ? (
        <div className="dp-banner" role="region" aria-label="Personalised plan">
          <span className="dp-banner-icon" aria-hidden="true"><Sparkles size={20} /></span>
          <div><h2>Get a plan made for you</h2><p>This is a general guide. The 5-minute heart check tailors it.</p></div>
          <div className="dp-banner-actions">
            <Link className="button primary" to="/check">Start the heart check <ArrowRight size={17} aria-hidden="true" /></Link>
            <button type="button" className="text-button" onClick={onSample}>See an example <ArrowUpRight size={16} aria-hidden="true" /></button>
          </div>
        </div>
      ) : null}

      {plan ? (
        <section className="dp-hero" aria-labelledby="dp-headline">
          <Eyebrow>BASED ON YOUR ANSWERS</Eyebrow>
          <h2 id="dp-headline">{plan.headline}</h2>
          {focus.length > 0 && <ul className="dp-focus">{focus.map((f) => <li key={f}><Check size={16} aria-hidden="true" />{f}</li>)}</ul>}
        </section>
      ) : (
        <section className="dp-hero" aria-labelledby="dp-headline">
          <h2 id="dp-headline">The basics in three lines</h2>
          <ul className="dp-focus">{focus.map((f) => <li key={f}><Check size={16} aria-hidden="true" />{f}</li>)}</ul>
        </section>
      )}

      <div className="dp-two">
        <Section id="dp-eat" tone="teal" title="Eat more"><FoodCards items={eat} kind="eat" /></Section>
        <Section id="dp-limit" tone="amber" title="Limit"><FoodCards items={limit} kind="limit" /></Section>
      </div>
      <div className="dp-two">
        <Section id="dp-swaps" tone="blue" title="Smart swaps"><Swaps swaps={swaps} /></Section>
        <Section id="dp-targets" tone="teal" title="Daily targets">
          <Targets items={targets} />
          <Lifestyle />
        </Section>
      </div>
      <Section id="dp-day" tone="blue" title={`A sample day (${mode === 'veg' ? 'vegetarian' : 'non-vegetarian'})`}>
        <Timeline day={day} />
      </Section>

      {plan && (
        <div className="dp-cta">
          <div><h3>See the full picture</h3><p>Your risk, heart age and test advice.</p></div>
          <Link className="button secondary" to="/dashboard">View dashboard <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
      )}
      <Sources />
    </main>
  );
}
