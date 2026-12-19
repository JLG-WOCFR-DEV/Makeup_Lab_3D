import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Brush, CircleHelp, Eye, Focus, Hand, Maximize2, Minimize2, Move3d, Paintbrush, Redo2, RotateCcw, Sparkles, Undo2, X } from 'lucide-react';
import { CATALOG, PRODUCTS, kitFrom } from '../../../packages/domain/src';
import { INITIAL_SNAPSHOT, Studio, type StudioOptions, type StudioSnapshot, type Tool } from './studio';
import { StudioInspector } from './StudioInspector';
import { StudioDiagnostics } from './StudioDiagnostics';
import { IconButton } from './controls';
import { BrushSupply } from './BrushSupply';
import { BlenderSupply } from './BlenderSupply';
import { SimulationControls } from './SimulationControls';
import { ProjectFiles } from './ProjectFiles';
import { restoreLocalProject } from './project-storage';
import { preferredHair } from './avatar-hair';
import { metaHumanFaceLabel, preferredMetaHumanFace, rememberMetaHumanFace, type MetaHumanFaceId } from './metahuman-faces';
import { preferredHairMotion } from './hair-motion';
import { preferredLighting } from './lighting';
import { preferredEyeShading, preferredHairShading, preferredHairTint, preferredPigmentModel, preferredSkinShading } from './render-preferences';
import { SHORTCUTS, TOOL_KEYS, nextView, shortcutAction, stepRadius, type ViewAngle } from './shortcuts';
import { FocusPalette } from './FocusPalette';
import { KitEditor } from './KitEditor';
import { defaultRadius, isDefaultKit, preferredKit, productKind, productSwatch, rememberKit } from './kit';
import './style.css';

function lightingOptions() {
  const { preset, ...settings } = preferredLighting();
  return { lighting: preset, ...settings };
}
const INITIAL_OPTIONS: StudioOptions = { tool: 'deposit', productId: PRODUCTS[0]!.id, radius: .045, pressure: .6, before: false, view: 'material', ...lightingOptions(), brushLoad: .65, flow: 1, hairStyle: preferredHair(), hairMotion: preferredHairMotion(), pigmentModel: preferredPigmentModel(), skinShading: preferredSkinShading(), eyeShading: preferredEyeShading(), hairShading: preferredHairShading(), hairTint: preferredHairTint(), metahumanFace: preferredMetaHumanFace() };

declare global { interface Window { __makeupLab?: Studio } }

const FREE_CAMERA_NOTICE = 'Caméra libre : clic droit pour tourner, molette pour zoomer vers le pointeur, clic molette ou Maj + clic droit pour déplacer le point visé.';

function download(name: string, content: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}


export default function App() {
  const host = useRef<HTMLDivElement>(null), atlasCanvas = useRef<HTMLCanvasElement>(null), studio = useRef<Studio | null>(null);
  const [snapshot, setSnapshot] = useState<StudioSnapshot>(INITIAL_SNAPSHOT);
  const [options, setOptions] = useState<StudioOptions>(INITIAL_OPTIONS);
  const [notice, setNotice] = useState('Choisissez un produit, puis peignez une joue.');
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [layerVersion, setLayerVersion] = useState(0);
  const [help, setHelp] = useState(false);
  const [products, setProducts] = useState(PRODUCTS);
  const [focus, setFocus] = useState(false);
  const [kitOpen, setKitOpen] = useState(false);
  const [viewAngle, setViewAngle] = useState<ViewAngle>('front');
  // Keyboard handlers are bound once and read the latest state from here.
  const latest = useRef({ options, products, ready: false, viewAngle });
  const selectedProduct = products.find(p => p.id === options.productId) ?? products[0]!;

  useEffect(() => {
    let cancelled = false;
    const instance = new Studio(host.current!, atlasCanvas.current!, INITIAL_OPTIONS, setSnapshot);
    studio.current = instance;
    if (import.meta.env.DEV) window.__makeupLab = instance;
    void instance.init().then(async () => {
      if (!instance.diagnostics().ready) return;
      let restored = false;
      try {
        await instance.withProjectIO(async () => {
          const saved = await restoreLocalProject(); if (!saved || cancelled) return;
          restored = true;
          await instance.loadProject(saved.project); if (cancelled) return;
          setProducts(saved.project.look.products);
          setOptions(previous => ({ ...previous, productId: saved.project.look.products[0]!.id }));
          setNotice(saved.legacy ? 'Votre ancien look JSON a été restauré. Enregistrer conservera aussi ses champs.' : 'Votre étude et ses champs enregistrés ont été restaurés.');
        });
      } catch { if (!cancelled) setNotice('Le brouillon local ne peut pas être restauré. Vous pouvez importer un autre look.'); }
      // A restored study keeps its own products; otherwise a new study starts with the remembered kit.
      const kit = preferredKit();
      if (!restored && !cancelled && !isDefaultKit(kit) && instance.canChangeKit()) {
        try {
          const kitProducts = kitFrom(CATALOG, kit); await instance.setKit(kitProducts); if (cancelled) return;
          setProducts(instance.getProducts()); setOptions(previous => ({ ...previous, productId: kitProducts[0]!.id }));
        } catch { /* keep the default kit */ }
      }
    });
    return () => { cancelled = true; delete window.__makeupLab; instance.dispose(); studio.current = null; };
  }, []);
  useEffect(() => { studio.current?.setOptions(options); }, [options]);
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (!!target.closest('input, select, textarea') || target.isContentEditable);
    const isSpace = (event: KeyboardEvent) => event.code === 'Space' || event.key === ' ';
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && studio.current?.canMutate()) {
        event.preventDefault(); const operation = event.shiftKey ? studio.current.redo() : studio.current.undo();
        void operation.catch(error => setNotice(`Historique indisponible : ${error instanceof Error ? error.message : String(error)}`));
        return;
      }
      if (event.key === 'Escape') { setHelp(false); setShowDiagnostics(false); setFocus(false); return; }
      // Space on a focused control keeps its native activation.
      if (isSpace(event)) {
        if (event.target instanceof HTMLElement && event.target.closest('button, a, summary, [role="slider"]')) return;
        event.preventDefault(); if (!event.repeat) studio.current?.setTemporaryOrbit(true); return;
      }
      const action = shortcutAction(event); if (!action) return;
      const { options: current, products: kit, ready: canPaint, viewAngle: angle } = latest.current;
      if (action.type === 'help') setHelp(open => !open);
      else if (action.type === 'focus') setFocus(open => !open);
      else if (!canPaint) return;
      else if (action.type === 'tool') setOptions(previous => ({ ...previous, tool: action.tool, before: false, view: 'material' }));
      else if (action.type === 'product') {
        const product = kit[action.index]; if (!product) return;
        setOptions(previous => ({ ...previous, productId: product.id, tool: previous.tool === 'orbit' ? 'deposit' : previous.tool, before: false, view: 'material' }));
        setNotice(`${product.label} sélectionné.`);
      } else if (action.type === 'radius') {
        // Key repeat can outrun React renders: advance the shared copy immediately.
        const radius = stepRadius(current.radius, action.direction);
        latest.current.options = { ...current, radius };
        setOptions(previous => ({ ...previous, radius })); setNotice(`Diamètre : ${Math.round(radius * 2000)} UV.`);
      } else if (action.type === 'compare') setOptions(previous => ({ ...previous, before: !previous.before, view: 'material' }));
      else if (action.type === 'freeCamera') toggleFreeCamera(!current.freeCamera);
      else { const next = nextView(angle); latest.current.viewAngle = next; studio.current?.view(next); setViewAngle(next); }
      event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent) => { if (isSpace(event)) studio.current?.setTemporaryOrbit(false); };
    const release = () => studio.current?.setTemporaryOrbit(false);
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', release);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', release); };
  }, []);

  const patchOptions = (patch: Partial<StudioOptions>) => setOptions(previous => ({ ...previous, ...patch }));
  // Reads no render state: also called from the keyboard handler, whose closure is created once.
  function toggleFreeCamera(free: boolean) {
    latest.current.options = { ...latest.current.options, freeCamera: free };
    setOptions(previous => ({ ...previous, freeCamera: free }));
    setNotice(free ? FREE_CAMERA_NOTICE : 'Caméra cadrée : retour à la dernière vue.');
  }
  const chooseTool = (tool: Tool) => patchOptions({ tool, before: false, view: 'material' });
  const applyKit = async (ids: string[]) => {
    try {
      await studio.current?.setKit(kitFrom(CATALOG, ids));
      const kit = studio.current?.getProducts() ?? products;
      rememberKit(ids); setProducts(kit); patchOptions({ productId: kit[0]!.id, tool: 'deposit', before: false, view: 'material', radius: defaultRadius(kit[0]!) });
      setLayerVersion(v => v + 1); setKitOpen(false);
      setNotice(`Nouvelle étude avec ${kit.length} produit${kit.length > 1 ? 's' : ''}. Touches 1 à ${kit.length} pour les choisir.`);
    } catch (error) { setNotice(`Trousse inchangée : ${error instanceof Error ? error.message : String(error)}`); }
  };
  const reset = () => {
    const instance = studio.current; if (!instance) return;
    if (!instance.clear()) { setNotice(`Gestes conservés. ${instance.refusal()}`); return; }
    patchOptions({ before: false }); setNotice('Tous les gestes ont été effacés. Le fichier enregistré reste disponible.');
  };
  const changeAvatar = async (avatar: StudioSnapshot['avatar']) => {
    setNotice('Préparation du visage. Votre maquillage est conservé.');
    const error = await studio.current?.switchAvatar(avatar);
    setNotice(error ? `${error} Le visage précédent et votre étude sont conservés.` : avatar === 'metahuman'
      ? 'Même étude sur le MetaHuman. Peau Epic ; correspondance expérimentale.'
      : 'Même étude sur le visage canonique. Calques et gestes conservés.');
  };
  const changeMetaHumanFace = async (face: MetaHumanFaceId) => {
    setNotice(`Préparation de ${metaHumanFaceLabel(face)}. Votre maquillage est conservé.`);
    const error = await studio.current?.switchAvatar('metahuman', face);
    if (!error) { rememberMetaHumanFace(face); patchOptions({ metahumanFace: face }); }
    setNotice(error ? `${error} Le visage précédent et votre étude sont conservés.` : `Même étude sur ${metaHumanFaceLabel(face)}. Correspondance expérimentale.`);
  };
  const ready = snapshot.interactive;
  // Synced after each commit, never during render (a render can be replayed or dropped); the radius and view
  // shortcuts also advance it themselves when key repeat outruns React.
  useLayoutEffect(() => { latest.current = { options, products, ready, viewAngle }; }, [options, products, ready, viewAngle]);
  const showView = (angle: ViewAngle) => { studio.current?.view(angle); setViewAngle(angle); };
  const toolNotice = snapshot.brushReserve === 0 && options.tool === 'deposit' ? 'Pinceau vide. Utilisez Recharger pour continuer.' : notice;
  const layers = studio.current?.getLayers() ?? [];
  void layerVersion;

  return <div className={`app-shell${focus ? ' is-focus' : ''}`}>
    <header className="topbar">
      <a className="brand" href="/" aria-label="Makeup Lab, accueil du studio"><span className="brand-symbol" aria-hidden="true">m.</span><span>Makeup <strong>Lab</strong><small>Studio de maquillage 3D</small></span></a>
      <div className="project-name"><span className="project-dot" />Étude de maquillage<span className="version-label">Prototype P0</span></div>
      <ProjectFiles studio={studio} ready={ready} canExportJSON={!!studio.current && (!!snapshot.error || snapshot.ready && !snapshot.busy)} notice={setNotice} onLoaded={look => {
        setProducts(look.products); patchOptions({ productId: look.products[0]!.id, before: false }); setLayerVersion(v => v + 1);
      }} />
    </header>

    <main className="studio-layout">
      <aside className="products-panel" aria-label="Produits et outils">
        <div className="panel-heading"><Paintbrush size={17} /><h2>La trousse</h2></div>
        <p className="panel-intro">{products.length} produit{products.length > 1 ? 's' : ''} dans la trousse. Composez-la pour le teint, les joues, les yeux et les lèvres.</p>
        <div className="product-list" role="group" aria-label="Choisir un produit">
          {products.map(product => <button key={product.id} disabled={!ready} className={`product ${product.id === options.productId ? 'selected' : ''}`} aria-pressed={product.id === options.productId} onClick={() => patchOptions({ productId: product.id, tool: 'deposit', before: false, view: 'material', radius: defaultRadius(product) })}>
            <span className={`product-swatch swatch-${product.family}`} style={{ background: productSwatch(product) }} aria-hidden="true">{product.family === 'gloss' && <Sparkles size={18} />}</span>
            <span><strong>{productKind(product)}</strong><small>{product.label}</small></span>
            {product.id === options.productId && <span className="selection-mark" aria-hidden="true" />}
          </button>)}
        </div>
        <button className="text-button kit-button" onClick={() => setKitOpen(open => !open)} aria-expanded={kitOpen} aria-controls="kit-editor"><Paintbrush size={15} />Composer la trousse</button>
        {kitOpen && <KitEditor products={products} canChange={snapshot.canChangeKit} busy={!ready} onApply={ids => { void applyKit(ids); }} onClose={() => setKitOpen(false)} />}
        <section className="tools-section">
          <h3>Le geste</h3>
          <div className="tool-grid" role="group" aria-label="Mode du pinceau">
            {([{ id: 'deposit', label: 'Déposer', icon: Brush }, { id: 'smudge', label: 'Estomper', icon: Hand }, { id: 'erase', label: 'Effacer', icon: RotateCcw }, { id: 'orbit', label: 'Rotation', icon: Focus }] as const).map(({ id, label, icon: Icon }) => <button key={id} disabled={!ready} aria-pressed={options.tool === id} title={`${label} (${TOOL_KEYS[id]})`} aria-keyshortcuts={TOOL_KEYS[id]} className={`tool ${options.tool === id ? 'active' : ''}`} onClick={() => chooseTool(id)}><Icon size={19} /><span>{label}</span></button>)}
          </div>
          <label className="range-label" htmlFor="brush-size"><span>Diamètre</span><output>{Math.round(options.radius * 2000)} <small>UV</small></output></label>
          <input id="brush-size" aria-label="Diamètre du pinceau" type="range" min=".006" max=".09" step=".002" value={options.radius} onChange={e => patchOptions({ radius: Number(e.target.value) })} disabled={!ready || options.tool === 'orbit'} />
          <label className="range-label" htmlFor="brush-pressure"><span>Pression souris</span><output>{Math.round(options.pressure * 100)} <small>%</small></output></label>
          <input id="brush-pressure" type="range" min=".05" max="1" step=".05" value={options.pressure} onChange={e => patchOptions({ pressure: Number(e.target.value) })} disabled={!ready || options.tool === 'orbit'} />
          <p className="microcopy">Au stylet, la pression vient directement du geste.</p>
        </section>
        {options.tool === 'smudge'
          ? <BlenderSupply ready={ready} reserve={snapshot.blenderReserve} onClean={() => { void studio.current?.cleanBlender().then(() => setNotice('Estompeur nettoyé. La matière déjà posée est conservée.')).catch(error => setNotice(`Nettoyage impossible : ${error instanceof Error ? error.message : String(error)}`)); }} />
          : <BrushSupply ready={ready} reserve={snapshot.brushReserve} options={options} onOptions={patchOptions} onRefill={() => { if (studio.current?.refillBrush()) setNotice('Pinceau rechargé. Le maquillage déjà posé est conservé.'); }} />}
        <SimulationControls ready={ready} snapshot={snapshot} onToggle={() => studio.current?.toggleSimulation()}
          onAdvance={() => { void studio.current?.advanceSimulation(30).catch(error => setNotice(`Évolution interrompue : ${error instanceof Error ? error.message : String(error)}`)); }}
          onFlow={enabled => { void studio.current?.setSurfaceFlow(enabled).catch(error => setNotice(`Étalement indisponible : ${error instanceof Error ? error.message : String(error)}`)); }} />
        <div className="material-note"><span className={`tiny-swatch swatch-${selectedProduct.family}`} style={{ background: productSwatch(selectedProduct) }} /><p>{selectedProduct.family === 'powder' ? 'Dépôt diffus et granuleux. L’estompe redistribue le pigment.' : selectedProduct.family === 'cream' ? 'Dépôt dense et plus lisse. Appliquez ensuite le gloss pour ajouter du reflet.' : 'Film transparent : le reflet se superpose à la couleur du rouge.'}</p></div>
        <button className="text-button help-button" onClick={() => setHelp(v => !v)} aria-expanded={help} aria-controls="studio-help"><CircleHelp size={16} />Prendre en main le studio</button>
      </aside>

      <section className="viewport-section" aria-label="Atelier 3D">
        <div className="viewport-heading"><div><p>Atelier</p><h1>La matière prend forme.</h1></div><button className={`compare-button ${options.before ? 'is-before' : ''}`} disabled={!ready} aria-pressed={options.before} onClick={() => patchOptions({ before: !options.before, view: 'material' })}><Eye size={16} />{options.before ? 'Voir le maquillage' : 'Avant / après'}</button><button className={`compare-button focus-button ${focus ? 'is-before' : ''}`} aria-pressed={focus} title="Mode focus (F)" aria-keyshortcuts="F" onClick={() => setFocus(open => !open)}>{focus ? <Minimize2 size={16} /> : <Maximize2 size={16} />}{focus ? 'Quitter le focus' : 'Focus'}</button></div>
        <div className="stage" ref={host} data-testid="stage" />
        {ready && snapshot.hover && options.tool !== 'orbit' && <div className={`zone-chip ${snapshot.hover.allowed ? 'is-allowed' : 'is-blocked'}`} aria-hidden="true">
          <span className="zone-dot" />{snapshot.hover.label}{!snapshot.hover.allowed && <small>hors zone · {selectedProduct.label}</small>}
        </div>}
        {focus && <FocusPalette ready={ready} products={products} options={options} onProduct={id => patchOptions({ productId: id, tool: options.tool === 'orbit' ? 'deposit' : options.tool, before: false, view: 'material' })}
          onTool={chooseTool} onExit={() => setFocus(false)} />}
        {!ready && !snapshot.error && <div className="stage-message" role="status"><span className="loading-dot" /><strong>Préparation du visage</strong><p>Chargement du maillage et vérification du GPU…</p></div>}
        {snapshot.error && <div className="stage-message error" role="alert"><strong>Le rendu est interrompu</strong><p>{snapshot.error}</p><button className="secondary-button" onClick={() => location.reload()}>Recharger le studio</button></div>}
        <div className="face-context"><span className="context-line" /><span>{snapshot.avatar === 'metahuman' ? `MetaHuman · ${metaHumanFaceLabel(snapshot.metahumanFace)}` : 'Visage canonique'}<span>{snapshot.avatar === 'metahuman' ? 'Correspondance expérimentale' : '468 repères · maillage de travail'}</span></span></div>
        <div className="view-toolbar">
          <div className="view-angles" role="group" aria-label="Vues du visage">
            <button disabled={!ready} onClick={() => showView('front')}>Face</button><button disabled={!ready} onClick={() => showView('right')}>¾ droit</button><button disabled={!ready} onClick={() => showView('left')}>¾ gauche</button><button disabled={!ready} onClick={() => showView('lips')}>Lèvres</button>
            <button className={`free-camera-button ${options.freeCamera ? 'active' : ''}`} disabled={!ready} aria-pressed={!!options.freeCamera} title="Caméra libre (C)" aria-keyshortcuts="C" onClick={() => toggleFreeCamera(!options.freeCamera)}><Move3d size={15} aria-hidden="true" /><span>Libre</span></button>
          </div>
          <div className="history-buttons"><IconButton label="Annuler la dernière action" onClick={() => { void studio.current?.undo().catch(error => setNotice(String(error))); }} disabled={!ready || !snapshot.canUndo}><Undo2 size={18} /></IconButton><IconButton label="Rétablir la dernière action" onClick={() => { void studio.current?.redo().catch(error => setNotice(String(error))); }} disabled={!ready || !snapshot.canRedo}><Redo2 size={18} /></IconButton></div>
        </div>
        {help && <section id="studio-help" className="help-popover" aria-label="Aide du studio"><button className="close-button" aria-label="Fermer l’aide" onClick={() => setHelp(false)}><X size={16} /></button><h2>Quelques gestes suffisent.</h2><p>Glissez sur une joue avec le blush, puis approchez les lèvres pour le rouge et le gloss. Au survol, la zone autorisée pour le produit s’éclaire.</p><p>Pour tourner sans changer d’outil : clic droit, Espace maintenu, ou deux doigts. La molette zoome. Les boutons Face et ¾ remettent le cadrage en place.</p><p>Caméra libre (bouton Libre ou C) : tour complet, dessus et arrière de la tête, zoom de très près vers le pointeur ; clic molette ou Maj + clic droit déplacent le point visé. Les vues restent disponibles ; quitter le mode revient à la dernière.</p>
          <dl className="shortcut-list">{SHORTCUTS.map(({ keys, label }) => <div key={label}><dt>{keys.map(key => <kbd key={key}>{key}</kbd>)}</dt><dd>{label}</dd></div>)}</dl>
          <p className="microcopy">Enregistrer conserve le look sur ce navigateur ; Exporter crée un fichier portable. Gauche et droite désignent celles du sujet. La correspondance anatomique du MetaHuman reste expérimentale.</p></section>}
      </section>

      <StudioInspector ready={ready} options={options} layers={layers} snapshot={snapshot} atlasCanvas={atlasCanvas} patchOptions={patchOptions} onAvatarChange={avatar => { void changeAvatar(avatar); }} onMetaHumanFaceChange={face => { void changeMetaHumanFace(face); }} reset={reset} onToggleLayer={id => { if (studio.current?.toggleLayer(id)) setLayerVersion(v => v + 1); }}
        onFaceChange={(profile, preview) => studio.current?.setFaceProfile(profile, preview)} onFaceCommit={() => studio.current?.commitFaceEdit()}
        onFaceUndo={() => studio.current?.undoFace()} onFaceRedo={() => studio.current?.redoFace()} />
    </main>

    <footer className="statusbar"><p role="status" aria-live="polite">{toolNotice}</p><div className="status-details"><span>{snapshot.strokes} geste{snapshot.strokes > 1 ? 's' : ''}</span><span className="backend-status"><i className={snapshot.backend === 'WebGPU' ? 'ok-dot' : ''} />{snapshot.backend}</span><span className="fps">{snapshot.fps ? `${Math.round(snapshot.fps)} FPS` : '— FPS'}</span><button aria-expanded={showDiagnostics} aria-controls="diagnostics" onClick={() => setShowDiagnostics(v => !v)}>Diagnostics</button></div></footer>
    {showDiagnostics && <StudioDiagnostics snapshot={snapshot} onClose={() => setShowDiagnostics(false)} onExport={() => download('makeup-lab-diagnostics.json', JSON.stringify(studio.current?.diagnostics(), null, 2))} />}
  </div>;
}
