import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ATTRIBUTE_IDS,
  ATTRIBUTE_INFO,
  BEARDS,
  CHARACTER_MODELS,
  ARMOR_TYPE_NAMES,
  CLASSES,
  wearable,
  EYE_COLORS,
  HAIRS,
  HAIR_COLORS,
  RESOURCE_NAMES,
  SHAPES,
  SKINS,
  defaultAppearance,
  defaultShape,
  randomAppearance,
  sanitizeAppearance,
  type Appearance,
  type Beard,
  type CharacterModel,
  type CharacterSummary,
  type Hair,
  type Sex,
  type ShapeDef,
} from "@onlinerpg/shared";
import type { HumanPreview, PreviewView } from "../human/preview";
import { api } from "../net/api";
import { useRenderStyle } from "./graphicsSettings";

type Tab = "klasse" | "krop" | "ansigt" | "haar";
const TABS: ReadonlyArray<readonly [Tab, string]> = [["klasse", "Klasse"], ["krop", "Krop"], ["ansigt", "Ansigt"], ["haar", "Hår og hud"]];
const FACE_GROUPS: ReadonlyArray<readonly [ShapeDef["group"], string]> = [["hoved", "Hoved"], ["øjne", "Øjne"], ["næse", "Næse"], ["mund", "Mund"], ["kæbe", "Kæbe og hage"], ["ører", "Ører"]];
const SKIN_NAMES = ["Meget lys", "Lys", "Gylden", "Oliven", "Brun", "Mørkebrun", "Meget mørk", "Gråblå"];
const HAIR_COLOR_NAMES = ["Sort", "Mørkebrun", "Brun", "Lysebrun", "Blond", "Lys blond", "Rødt", "Gråt", "Hvidt"];
const EYE_COLOR_NAMES = ["Brune", "Lysebrune", "Grønne", "Blå", "Lyseblå", "Grå", "Ravgule", "Violette"];
const DRAFT_KEY = "onlinerpg.newCharacter";

const randomSeed = () => 1 + Math.floor(Math.random() * 999_999);
const randomSex = (): Sex => (Math.random() < 0.5 ? "male" : "female");

/** Kladden overlever, at siden genindlæses (fx når man skifter grafikstil). */
function loadDraft(): Appearance {
  try {
    const saved = sanitizeAppearance(JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null"));
    if (saved) return saved;
  } catch { /* ødelagt kladde: begynd forfra */ }
  return defaultAppearance(randomSex());
}

/** Ny figur: navn, klasse og udseende. Udstyr vælges ikke her; det får figuren i spillet. */
export function CharacterCreator({ canCancel, onCancel, onCreated }: { canCancel: boolean; onCancel: () => void; onCreated: (character: CharacterSummary) => void }) {
  const [name, setName] = useState("");
  const [model, setModel] = useState<CharacterModel>("knight");
  const [look, setLook] = useState<Appearance>(loadDraft);
  const [tab, setTab] = useState<Tab>("klasse");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const realistic = useRenderStyle() === "realistic";
  /** Hvert køns seneste udseende, så man kan skifte frem og tilbage uden at miste noget. */
  const other = useRef<Partial<Record<Sex, Appearance>>>({});

  useEffect(() => {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(look)); } catch { /* ikke tilladt her */ }
  }, [look]);

  const change = (part: Partial<Appearance>) => setLook((l) => ({ ...l, ...part }));
  const setSex = (sex: Sex) => {
    if (sex === look.sex) return;
    other.current[look.sex] = look;
    setLook(other.current[sex] ?? { ...defaultAppearance(sex), skin: look.skin, hairColor: look.hairColor, eyes: look.eyes, age: look.age, freckles: look.freckles });
  };
  /** Nulstiller kun det, der kan ses på fanen. */
  const reset = () => {
    const base = defaultAppearance(look.sex);
    if (tab === "haar") return change({ ...base, shape: look.shape });
    const body = new Set(SHAPES.filter((s) => (s.group === "krop") === (tab === "krop")).map((s) => s.id));
    change({ shape: Object.fromEntries(Object.entries(look.shape).filter(([id]) => !body.has(id))) });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api.createCharacter(name, model, look);
      sessionStorage.removeItem(DRAFT_KEY);
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Noget gik galt.");
      setBusy(false);
    }
  };

  const shape = { ...defaultShape(look.sex), ...look.shape };
  const sliders = (defs: readonly ShapeDef[]) =>
    defs.map((d) => (
      <Slider key={d.id} label={d.id === "height" ? "Højde" : d.label} min={d.min} max={d.max} value={shape[d.id]!} meters={d.id === "height"} onChange={(v) => change({ shape: { ...look.shape, [d.id]: v } })} />
    ));

  return (
    <form className="panel menu creator" onSubmit={submit}>
      <h1>Ny figur</h1>
      <Preview look={look} view={tab === "ansigt" || tab === "haar" ? "ansigt" : "krop"} />
      <div className="creator-side">
        <input autoFocus aria-label="Navn" placeholder="Navn på din helt" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
        <div className="creator-row">
          <div className="tabs" role="radiogroup" aria-label="Køn">
            {(["male", "female"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={look.sex === s} onClick={() => setSex(s)}>
                {s === "male" ? "Mand" : "Kvinde"}
              </button>
            ))}
          </div>
          <button type="button" className="secondary" onClick={() => setLook(randomAppearance(look.sex, randomSeed()))}>
            Tilfældigt udseende
          </button>
        </div>
        <div className="tabs creator-tabs" role="tablist">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="creator-panel" role="tabpanel" key={tab}>
          {tab === "klasse" && (
            <>
              <div className="model-picker" role="radiogroup" aria-label="Vælg klasse">
                {CHARACTER_MODELS.map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={m === model} className={m === model ? "selected" : ""} onClick={() => setModel(m)}>
                    {CLASSES[m].name}
                  </button>
                ))}
              </div>
              <ClassInfo model={model} />
            </>
          )}
          {tab === "krop" && sliders(SHAPES.filter((s) => s.group === "krop" && (s.id !== "bust" || look.sex === "female")))}
          {tab === "ansigt" &&
            FACE_GROUPS.map(([group, label]) => (
              <fieldset key={group}>
                <legend>{label}</legend>
                {sliders(SHAPES.filter((s) => s.group === group))}
              </fieldset>
            ))}
          {tab === "haar" && (
            <>
              <Choice label="Frisure" options={HAIRS} value={look.hair} onChange={(hair: Hair) => change({ hair })} />
              {["langt", "hestehale", "hanekam"].includes(look.hair) && <Slider label="Hårets længde" min={-1} max={1} value={look.hairLength} onChange={(hairLength) => change({ hairLength })} />}
              {look.sex === "male" && <Choice label="Skæg" options={BEARDS} value={look.beard} onChange={(beard: Beard) => change({ beard })} />}
              <Swatches label="Hårfarve" colors={HAIR_COLORS} names={HAIR_COLOR_NAMES} value={look.hairColor} onChange={(hairColor) => change({ hairColor })} />
              <Swatches label="Hudfarve" colors={SKINS} names={SKIN_NAMES} value={look.skin} onChange={(skin) => change({ skin })} />
              <Swatches label="Øjenfarve" colors={EYE_COLORS} names={EYE_COLOR_NAMES} value={look.eyes} onChange={(eyes) => change({ eyes })} />
              <Slider label="Læbernes farve" min={0} max={1} value={look.lips} onChange={(lips) => change({ lips })} />
              <Slider label="Fregner" min={0} max={1} value={look.freckles} onChange={(freckles) => change({ freckles })} />
              <Slider label="Alder" min={0} max={1} value={look.age} onChange={(age) => change({ age })} />
            </>
          )}
          {tab !== "klasse" && (
            <button type="button" className="link" onClick={reset}>
              Nulstil denne fane
            </button>
          )}
        </div>
        {!realistic && <div className="muted">Udseendet ses i grafikstilen "Realistisk (prøve)". I de andre stile vises klassens faste figur.</div>}
        <div className="creator-actions">
          {canCancel && (
            <button type="button" className="secondary" onClick={onCancel}>
              Tilbage
            </button>
          )}
          <button type="submit" disabled={busy || name.trim().length < 3}>
            {busy ? "Opretter…" : "Opret figur"}
          </button>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
      </div>
    </form>
  );
}

/** Den drejelige 3D-figur. Koden til den hentes først her. */
function Preview({ look, view }: { look: Appearance; view: PreviewView }) {
  const host = useRef<HTMLDivElement>(null);
  const preview = useRef<HumanPreview | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const latest = useRef({ look, view });
  latest.current = { look, view };

  useEffect(() => {
    let gone = false;
    const failed = () => { if (!gone) setState("error"); };
    void import("../human/preview").then(({ HumanPreview }) => {
      if (gone || !host.current) return;
      const p = (preview.current = new HumanPreview(host.current, () => setState("ready"), failed));
      p.setView(latest.current.view);
      p.set(latest.current.look);
    }).catch((err: unknown) => { console.error(err); failed(); });
    return () => {
      gone = true;
      preview.current?.dispose();
      preview.current = null;
    };
  }, []);
  useEffect(() => preview.current?.set(look), [look]);
  useEffect(() => preview.current?.setView(view), [view]);

  return (
    <div className="creator-preview" ref={host}>
      {state === "loading" && <span className="muted">Henter figuren…</span>}
      {state === "error" && <span className="error">Figuren kunne ikke vises. Du kan stadig oprette den.</span>}
      {state === "ready" && view === "krop" && <span className="creator-hint muted">Træk for at dreje, rul for at zoome</span>}
    </div>
  );
}

function Slider({ label, min, max, value, meters, onChange }: { label: string; min: number; max: number; value: number; meters?: boolean; onChange: (value: number) => void }) {
  const text = meters ? `${value.toLocaleString("da-DK", { minimumFractionDigits: 2 })} m` : `${Math.round(((value - min) / (max - min)) * 100)}`;
  return (
    <label className="creator-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={0.01} value={value} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{text}</output>
    </label>
  );
}

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: Readonly<Record<T, string>>; value: T; onChange: (value: T) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="creator-choice" role="radiogroup" aria-label={label}>
        {(Object.keys(options) as T[]).map((id) => (
          <button key={id} type="button" role="radio" aria-checked={id === value} onClick={() => onChange(id)}>
            {options[id]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Swatches({ label, colors, names, value, onChange }: { label: string; colors: readonly string[]; names: readonly string[]; value: string; onChange: (value: string) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="creator-swatches" role="radiogroup" aria-label={label}>
        {colors.map((c, i) => (
          <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={names[i]} title={names[i]} style={{ background: c }} onClick={() => onChange(c)} />
        ))}
      </div>
    </fieldset>
  );
}

/** Klassens beskrivelse og startattributter, så valget ikke er blindt. */
function ClassInfo({ model }: { model: CharacterModel }) {
  const cls = CLASSES[model];
  return (
    <div className="class-info">
      <div>{cls.description}</div>
      <div className="muted">Bruger {RESOURCE_NAMES[cls.resource].toLowerCase()}.</div>
      <div className="muted">Kan bære: {wearable(model).map((t) => ARMOR_TYPE_NAMES[t].toLocaleLowerCase("da")).join(", ")}.</div>
      <div className="class-attributes">
        {ATTRIBUTE_IDS.map((a) => (
          <span key={a} className={(cls.growth[a] ?? 0) > 0 ? "attr-main" : ""} data-tip={ATTRIBUTE_INFO[a].name}>
            {ATTRIBUTE_INFO[a].short} {cls.base[a]}
          </span>
        ))}
      </div>
    </div>
  );
}
