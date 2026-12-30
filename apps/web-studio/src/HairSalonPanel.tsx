import { useEffect, useRef, useState } from 'react';
import { Download, Redo2, Rotate3d, Save, Scissors, Undo2, X } from 'lucide-react';
import { hairStyleLabel, isDrawnHair, wornHairstyle } from './avatar-hair';
import {
  SALON_CURL_DEFAULTS,
  SALON_CURL_PRESETS,
  SALON_DEFAULTS,
  type SalonCurlParams,
  type SalonPreset,
  type SalonSettings,
  type SalonTool,
  type SalonZone,
} from './hair-salon';
import type { HairSalonSession, SalonState } from './hair-salon-session';
import { listHairstyles } from './hair-salon-store';
import type { Studio } from './studio';
import './atelier-fx.css';
import './hair-salon.css';

const TOOLS: Record<SalonTool, { label: string; hint: string; whole?: string }> = {
  comb: { label: 'Peigner', hint: 'Glissez pour coucher ou relever les mèches ; la racine reste en place.' },
  cut: { label: 'Couper', hint: 'Passez sur les longueurs : chaque mèche s’arrête où le pinceau la croise.' },
  clipper: {
    label: 'Tondre',
    hint: 'Passez sur les racines : les cheveux prennent la hauteur du sabot.',
    whole: 'Tondre toute la zone',
  },
  grow: { label: 'Allonger', hint: 'Maintenez sur les racines pour faire pousser.', whole: 'Allonger toute la zone' },
  curl: {
    label: 'Boucler',
    hint: 'Maintenez comme un fer ; le diamètre règle la boucle.',
    whole: 'Boucler toute la zone',
  },
  straighten: { label: 'Lisser', hint: 'Efface boucles et ondulations.', whole: 'Lisser toute la zone' },
  volume: { label: 'Gonfler', hint: 'Décolle les racines, comme un brushing.', whole: 'Gonfler toute la zone' },
  flatten: { label: 'Plaquer', hint: 'Rapproche les cheveux du crâne.', whole: 'Plaquer toute la zone' },
  thin: {
    label: 'Effiler',
    hint: 'Raccourcit une mèche sur quelques-unes, pour alléger.',
    whole: 'Effiler toute la zone',
  },
  clump: { label: 'Regrouper', hint: 'Rassemble les cheveux en mèches nettes.', whole: 'Regrouper toute la zone' },
  restore: {
    label: 'Rendre',
    hint: 'Remet la coupe telle qu’elle était à l’ouverture.',
    whole: 'Rendre toute la zone',
  },
};
const ZONES: Record<SalonZone, string> = {
  all: 'Toute la tête',
  fringe: 'Frange',
  top: 'Dessus',
  sides: 'Côtés',
  nape: 'Nuque',
};
const PRESETS: Record<SalonPreset, string> = {
  'part-middle': 'Raie au milieu',
  'part-left': 'Raie à gauche',
  'part-right': 'Raie à droite',
  back: 'En arrière',
  'fringe-blunt': 'Frange droite',
  'fringe-curtain': 'Frange rideau',
  layers: 'Dégradé long',
  even: 'Égaliser',
};
const CHIN = 1.53;
/** Hauteur du trait, dite par rapport au menton de la tête de référence. */
function lineLabel(height: number) {
  const centimetres = Math.round((height - CHIN) * 100);
  if (!centimetres) return 'au menton';
  return `${Math.abs(centimetres)} cm ${centimetres > 0 ? 'au-dessus' : 'sous'} le menton`.replace(
    'dessus le',
    'dessus du',
  );
}

/**
 * Salon de coiffure (hair-salon-v1) : panneau non modal, chargé à la demande. L'outil travaille sur une copie des mèches
 * de la coupe affichée ; ni le look ni le projet ne changent, et la coupe livrée peut toujours revenir.
 */
export default function HairSalonPanel({
  studio,
  onClose,
  onNotice,
  onShown,
}: {
  studio: Studio;
  onClose: () => void;
  onNotice: (message: string) => void;
  /** Le panneau est affiché : sur mobile, la vue remonte la tête au-dessus de lui. */
  onShown?: (shown: boolean) => void;
}) {
  const panel = useRef<HTMLElement>(null),
    [session, setSession] = useState<HairSalonSession | null>(null),
    [state, setState] = useState<SalonState | null>(null),
    [error, setError] = useState<string | null>(null),
    [settings, setSettings] = useState<SalonSettings>(SALON_DEFAULTS),
    [radius, setRadius] = useState(0.022),
    [turning, setTurning] = useState(false),
    [line, setLine] = useState<{ height: number; slope: number } | null>(null),
    [lengthMm, setLengthMm] = useState(200),
    [tipVariation, setTipVariation] = useState(0.06),
    [curlParams, setCurlParams] = useState<SalonCurlParams>(SALON_CURL_DEFAULTS),
    [name, setName] = useState(''),
    [saving, setSaving] = useState(false),
    callbacks = useRef({ onClose, onNotice });
  useEffect(() => {
    callbacks.current = { onClose, onNotice };
  });
  useEffect(() => {
    let live = true;
    studio
      .openHairSalon()
      .then(async opened => {
        if (!live) return;
        opened.onChange = setState;
        opened.onLost = () => {
          callbacks.current.onClose();
          callbacks.current.onNotice('Salon fermé : la coupe affichée a changé.');
        };
        setSession(opened);
        setState(opened.state);
        setLengthMm(Math.max(20, Math.min(450, Math.round(opened.state.length * 1000))));
        const worn = wornHairstyle(opened.style),
          known = worn && (await listHairstyles().catch(() => [])).find(style => style.id === worn);
        if (live && known) setName(known.name);
      })
      .catch(reason => {
        if (live) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      live = false;
      void studio.closeHairSalon();
    };
  }, [studio]);
  useEffect(() => {
    onShown?.(true);
    return () => onShown?.(false);
  }, [onShown]);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  // Annuler et rétablir s'adressent à la coiffure tant que le salon est ouvert, jamais au maquillage.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open], :popover-open')) return;
      const typing = event.target instanceof HTMLElement && event.target.closest('input[type="text"]');
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        event.stopImmediatePropagation();
        callbacks.current.onClose();
      } else if (session && !typing && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.shiftKey) session.redo();
        else session.undo();
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [session]);

  const change = (patch: Partial<SalonSettings>) => {
      setSettings(previous => ({ ...previous, ...patch }));
      if (patch.tool) turn(false);
      session?.change(patch);
      if (patch.zone && session) {
        setLengthMm(Math.max(20, Math.min(450, Math.round(session.state.length * 1000))));
      }
    },
    turn = (on: boolean) => {
      setTurning(on);
      if (session) session.paused = on;
    },
    draw = (next: { height: number; slope: number } | null) => {
      setLine(next);
      session?.setLine(next);
    },
    save = async () => {
      if (!session) return;
      setSaving(true);
      const title = name.trim() || `${hairStyleLabel(session.style)} sur mesure`;
      try {
        await session.save(title);
        setName(title);
        callbacks.current.onNotice(`« ${title} » est rangée dans Mes coiffures, sur cet appareil.`);
      } catch (reason) {
        callbacks.current.onNotice(
          `Coiffure non enregistrée : ${reason instanceof Error ? reason.message : String(reason)}`,
        );
      } finally {
        setSaving(false);
      }
    },
    tool = TOOLS[settings.tool],
    off = !session;

  return (
    <section
      ref={panel}
      className="atelier-fx-card hair-salon-card"
      aria-labelledby="hair-salon-title"
      aria-busy={off && !error}
      tabIndex={-1}
    >
      <header>
        <h2 id="hair-salon-title">
          <Scissors size={16} aria-hidden="true" /> Salon
        </h2>
        <div className="hair-salon-history">
          <button
            type="button"
            aria-label="Annuler le dernier geste de coiffure"
            disabled={!state?.canUndo}
            onClick={() => session?.undo()}
          >
            <Undo2 size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Rétablir le geste de coiffure"
            disabled={!state?.canRedo}
            onClick={() => session?.redo()}
          >
            <Redo2 size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Tourner la vue sans coiffer"
            aria-pressed={turning}
            disabled={off}
            onClick={() => turn(!turning)}
          >
            <Rotate3d size={18} aria-hidden="true" />
          </button>
          <button type="button" className="close-button" aria-label="Fermer le salon" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      {(error || off) && (
        <p className="microcopy" role="status">
          {error ?? 'Préparation des mèches…'}
        </p>
      )}
      {state?.warning && (
        <p className="microcopy" role="alert">
          Travail non enregistré : {state.warning}
        </p>
      )}

      <div className="hair-salon-tools" role="group" aria-label="Outil de coiffure">
        {(Object.keys(TOOLS) as SalonTool[]).map(id => (
          <button
            key={id}
            type="button"
            aria-pressed={!turning && settings.tool === id}
            disabled={off}
            onClick={() => change({ tool: id })}
          >
            {TOOLS[id].label}
          </button>
        ))}
      </div>
      <p className="microcopy">{turning ? 'Glissez pour tourner la vue.' : tool.hint}</p>

      <label className="hair-salon-range">
        <span>
          Pinceau <output>{Math.round(radius * 200)} cm</output>
        </span>
        <input
          type="range"
          aria-label="Pinceau"
          aria-valuetext={`${Math.round(radius * 200)} cm`}
          min={0.008}
          max={0.06}
          step={0.001}
          value={radius}
          disabled={off}
          onChange={event => {
            const next = Number(event.target.value);
            setRadius(next);
            session?.setRadius(next);
          }}
        />
      </label>
      {settings.tool === 'clipper' ? (
        <label className="hair-salon-range">
          <span>
            Sabot <output>{Math.round(settings.guard * 1000)} mm</output>
          </span>
          <input
            type="range"
            aria-label="Sabot"
            aria-valuetext={`${Math.round(settings.guard * 1000)} mm`}
            min={0.003}
            max={0.03}
            step={0.001}
            value={settings.guard}
            disabled={off}
            onChange={event => change({ guard: Number(event.target.value) })}
          />
        </label>
      ) : (
        settings.tool !== 'cut' && (
          <label className="hair-salon-range">
            <span>
              Force <output>{Math.round(settings.strength * 100)} %</output>
            </span>
            <input
              type="range"
              aria-label="Force"
              aria-valuetext={`${Math.round(settings.strength * 100)} %`}
              min={0.1}
              max={1}
              step={0.05}
              value={settings.strength}
              disabled={off}
              onChange={event => change({ strength: Number(event.target.value) })}
            />
          </label>
        )
      )}
      {settings.tool === 'curl' && (
        <label className="hair-salon-range">
          <span>
            Diamètre du fer <output>{Math.round(settings.curl * 2000)} mm</output>
          </span>
          <input
            type="range"
            aria-label="Diamètre du fer"
            aria-valuetext={`${Math.round(settings.curl * 2000)} mm`}
            min={0.005}
            max={0.03}
            step={0.001}
            value={settings.curl}
            disabled={off}
            onChange={event => change({ curl: Number(event.target.value) })}
          />
        </label>
      )}

      <label className="hair-salon-select">
        <span>Zone</span>
        <select
          value={settings.zone}
          disabled={off}
          onChange={event => change({ zone: event.target.value as SalonZone })}
        >
          {(Object.keys(ZONES) as SalonZone[]).map(id => (
            <option key={id} value={id}>
              {ZONES[id]}
            </option>
          ))}
        </select>
        <output>{state ? `${Math.round(state.length * 100)} cm` : ''}</output>
      </label>
      <label className="hair-salon-check">
        <input
          type="checkbox"
          checked={settings.mirror}
          disabled={off}
          onChange={event => change({ mirror: event.target.checked })}
        />
        <span>Des deux côtés à la fois</span>
      </label>
      {tool.whole && (
        <button type="button" className="atelier-fx-toggle" disabled={off} onClick={() => session?.whole()}>
          {settings.zone === 'all' ? tool.whole.replace('la zone', 'la tête') : tool.whole}
        </button>
      )}
      <div className="hair-salon-motion" role="group" aria-label="Essai de mouvement">
        <button
          type="button"
          aria-pressed={state?.preview === 'shake'}
          disabled={off}
          onClick={() => session?.testMotion('shake')}
        >
          Secouer « Non »
        </button>
        <button
          type="button"
          aria-pressed={state?.preview === 'orbit'}
          disabled={off}
          onClick={() => session?.testMotion('orbit')}
        >
          Tour 360°
        </button>
      </div>

      <details>
        <summary>Longueur et boucles</summary>
        <div className="hair-salon-parametric">
          <label className="hair-salon-range">
            <span>
              Longueur · {ZONES[settings.zone]} <output>{lengthMm} mm</output>
            </span>
            <input
              type="range"
              aria-label={`Longueur · ${ZONES[settings.zone]}`}
              aria-valuetext={`${lengthMm} mm`}
              min={20}
              max={450}
              step={5}
              value={lengthMm}
              disabled={off}
              onChange={event => setLengthMm(Number(event.target.value))}
            />
          </label>
          <label className="hair-salon-range">
            <span>
              Variation pointes <output>{Math.round(tipVariation * 100)} %</output>
            </span>
            <input
              type="range"
              aria-label="Variation pointes"
              aria-valuetext={`${Math.round(tipVariation * 100)} %`}
              min={0}
              max={0.4}
              step={0.02}
              value={tipVariation}
              disabled={off}
              onChange={event => setTipVariation(Number(event.target.value))}
            />
          </label>
          <button
            type="button"
            className="atelier-fx-toggle"
            disabled={off}
            onClick={() => session?.applyLength({ lengthMm, tipVariation })}
          >
            Appliquer la longueur
          </button>

          <label className="hair-salon-range">
            <span>
              Boucles <output>{Math.round(curlParams.curl * 100)} %</output>
            </span>
            <input
              type="range"
              aria-label="Boucles"
              aria-valuetext={`${Math.round(curlParams.curl * 100)} %`}
              min={0}
              max={1}
              step={0.05}
              value={curlParams.curl}
              disabled={off}
              onChange={event => setCurlParams(prev => ({ ...prev, curl: Number(event.target.value) }))}
            />
          </label>
          <label className="hair-salon-range">
            <span>
              Pas <output>{curlParams.turnMm} mm</output>
            </span>
            <input
              type="range"
              aria-label="Pas"
              aria-valuetext={`${curlParams.turnMm} mm`}
              min={25}
              max={140}
              step={5}
              value={curlParams.turnMm}
              disabled={off}
              onChange={event => setCurlParams(prev => ({ ...prev, turnMm: Number(event.target.value) }))}
            />
          </label>
          <label className="hair-salon-range">
            <span>
              Départ <output>{curlParams.startMm} mm</output>
            </span>
            <input
              type="range"
              aria-label="Départ"
              aria-valuetext={`${curlParams.startMm} mm`}
              min={0}
              max={120}
              step={4}
              value={curlParams.startMm}
              disabled={off}
              onChange={event => setCurlParams(prev => ({ ...prev, startMm: Number(event.target.value) }))}
            />
          </label>
          <label className="hair-salon-range">
            <span>
              Spirale <output>{Math.round(curlParams.spiral * 100)} %</output>
            </span>
            <input
              type="range"
              aria-label="Spirale"
              aria-valuetext={`${Math.round(curlParams.spiral * 100)} %`}
              min={0}
              max={1}
              step={0.05}
              value={curlParams.spiral}
              disabled={off}
              onChange={event => setCurlParams(prev => ({ ...prev, spiral: Number(event.target.value) }))}
            />
          </label>
          <label className="hair-salon-range">
            <span>
              Regroupement <output>{Math.round(curlParams.gather * 100)} %</output>
            </span>
            <input
              type="range"
              aria-label="Regroupement"
              aria-valuetext={`${Math.round(curlParams.gather * 100)} %`}
              min={0}
              max={1}
              step={0.05}
              value={curlParams.gather}
              disabled={off}
              onChange={event => setCurlParams(prev => ({ ...prev, gather: Number(event.target.value) }))}
            />
          </label>
          <div className="hair-salon-curl-presets" role="group" aria-label="Styles de boucles">
            {(
              [
                ['waves', 'Ondulations'],
                ['ringlets', 'Anglaises'],
                ['reset', 'Lisser'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                disabled={off}
                onClick={() => {
                  const next = { ...SALON_CURL_PRESETS[id] };
                  setCurlParams(next);
                  session?.applyCurls(next);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="atelier-fx-toggle"
            disabled={off}
            onClick={() => session?.applyCurls(curlParams)}
          >
            Appliquer les boucles
          </button>
        </div>
      </details>

      <details>
        <summary>Coiffages tout prêts</summary>
        <div className="atelier-fx-grid">
          {(Object.keys(PRESETS) as SalonPreset[]).map(id => (
            <button key={id} type="button" disabled={off} onClick={() => session?.preset(id)}>
              {PRESETS[id]}
            </button>
          ))}
        </div>
      </details>
      <details
        onToggle={event => {
          if (event.target === event.currentTarget)
            draw(event.currentTarget.open ? { height: session?.line.height ?? CHIN, slope: 0 } : null);
        }}
      >
        <summary>Coupe au trait</summary>
        <label className="hair-salon-range">
          <span>
            Hauteur <output>{lineLabel(line?.height ?? CHIN)}</output>
          </span>
          <input
            type="range"
            aria-label="Hauteur"
            aria-valuetext={lineLabel(line?.height ?? CHIN)}
            min={1.33}
            max={1.68}
            step={0.005}
            value={line?.height ?? CHIN}
            disabled={off}
            onChange={event => draw({ slope: line?.slope ?? 0, height: Number(event.target.value) })}
          />
        </label>
        <label className="hair-salon-range">
          <span>
            Inclinaison{' '}
            <output>{!line?.slope ? 'droite' : line.slope > 0 ? 'plus long devant' : 'plus long derrière'}</output>
          </span>
          <input
            type="range"
            aria-label="Inclinaison"
            aria-valuetext={!line?.slope ? 'droite' : line.slope > 0 ? 'plus long devant' : 'plus long derrière'}
            min={-0.8}
            max={0.8}
            step={0.1}
            value={line?.slope ?? 0}
            disabled={off}
            onChange={event => draw({ height: line?.height ?? CHIN, slope: Number(event.target.value) })}
          />
        </label>
        <button type="button" className="atelier-fx-toggle" disabled={off} onClick={() => session?.cut()}>
          <Scissors size={16} aria-hidden="true" /> Couper au trait
        </button>
      </details>
      <details>
        <summary>Enregistrer</summary>
        <div className="hair-salon-save">
          <input
            type="text"
            aria-label="Nom de la coiffure"
            placeholder="Nom de la coiffure"
            maxLength={40}
            value={name}
            disabled={off}
            onChange={event => setName(event.target.value)}
          />
          <button type="button" disabled={off || saving} onClick={() => void save()}>
            <Save size={16} aria-hidden="true" /> Enregistrer
          </button>
          {session && isDrawnHair(session.style) ? (
            <button
              type="button"
              disabled={off || saving}
              onClick={() => {
                const title = name.trim() || `${hairStyleLabel(session.style)} sur mesure`;
                void session
                  .exportFile(title)
                  .then(() => onNotice(`Coiffure « ${title} » exportée.`))
                  .catch(reason => onNotice(reason instanceof Error ? reason.message : 'Export impossible.'));
              }}
            >
              <Download size={16} aria-hidden="true" /> Exporter (.mlhair)
            </button>
          ) : (
            <p className="microcopy">
              Export de fichier désactivé pour les coupes Epic (licence) ; enregistrée sur cet appareil uniquement.
            </p>
          )}
        </div>
        <button
          type="button"
          className="atelier-fx-toggle"
          disabled={off || !state?.edited}
          onClick={() => {
            void studio.closeHairSalon(true);
            onClose();
          }}
        >
          Revenir à la coupe d’origine
        </button>
        <p className="microcopy">
          Votre travail est gardé sur cet appareil au fil des gestes. Il ne fait partie ni du look ni du fichier
          .makeup.
        </p>
      </details>
    </section>
  );
}
