import { useEffect, useRef, useState } from 'react';
import { Brush, CircleHelp, Eye, Focus, Hand, Paintbrush, Redo2, RotateCcw, Sparkles, Undo2, X } from 'lucide-react';
import { PRODUCTS } from '../../../packages/domain/src';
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
import { preferredHairMotion } from './hair-motion';
import { preferredLighting } from './lighting';
import './style.css';

function lightingOptions() {
  const { preset, ...settings } = preferredLighting();
  return { lighting: preset, ...settings };
}
const INITIAL_OPTIONS: StudioOptions = { tool: 'deposit', productId: PRODUCTS[0]!.id, radius: .045, pressure: .6, before: false, view: 'material', ...lightingOptions(), brushLoad: .65, flow: 1, hairStyle: preferredHair(), hairMotion: preferredHairMotion() };

declare global { interface Window { __makeupLab?: Studio } }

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
  const selectedProduct = products.find(p => p.id === options.productId) ?? products[0]!;

  useEffect(() => {
    let cancelled = false;
    const instance = new Studio(host.current!, atlasCanvas.current!, INITIAL_OPTIONS, setSnapshot);
    studio.current = instance;
    if (import.meta.env.DEV) window.__makeupLab = instance;
    void instance.init().then(async () => {
      if (!instance.diagnostics().ready) return;
      try {
        await instance.withProjectIO(async () => {
          const saved = await restoreLocalProject(); if (!saved || cancelled) return;
          await instance.loadProject(saved.project); if (cancelled) return;
          setProducts(saved.project.look.products);
          setOptions(previous => ({ ...previous, productId: saved.project.look.products[0]!.id }));
          setNotice(saved.legacy ? 'Votre ancien look JSON a été restauré. Enregistrer conservera aussi ses champs.' : 'Votre étude et ses champs enregistrés ont été restaurés.');
        });
      } catch { if (!cancelled) setNotice('Le brouillon local ne peut pas être restauré. Vous pouvez importer un autre look.'); }
    });
    return () => { cancelled = true; delete window.__makeupLab; instance.dispose(); studio.current = null; };
  }, []);
  useEffect(() => { studio.current?.setOptions(options); }, [options]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && (event.target.closest('input, select, textarea') || event.target.isContentEditable)) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && studio.current?.diagnostics().ready && !studio.current.diagnostics().busy) {
        event.preventDefault(); const operation = event.shiftKey ? studio.current.redo() : studio.current.undo();
        void operation.catch(error => setNotice(`Historique indisponible : ${error instanceof Error ? error.message : String(error)}`));
      }
      if (event.key === 'Escape') { setHelp(false); setShowDiagnostics(false); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, []);

  const patchOptions = (patch: Partial<StudioOptions>) => setOptions(previous => ({ ...previous, ...patch }));
  const chooseTool = (tool: Tool) => patchOptions({ tool, before: false, view: 'material' });
  const reset = () => { studio.current?.clear(); patchOptions({ before: false }); setNotice('Tous les gestes ont été effacés. Le fichier enregistré reste disponible.'); };
  const changeAvatar = async (avatar: StudioSnapshot['avatar']) => {
    setNotice('Préparation du visage. Votre maquillage est conservé.');
    const error = await studio.current?.switchAvatar(avatar);
    setNotice(error ? `${error} Le visage précédent et votre étude sont conservés.` : avatar === 'metahuman'
      ? 'Même étude sur le MetaHuman. Peau Epic ; correspondance expérimentale.'
      : 'Même étude sur le visage canonique. Calques et gestes conservés.');
  };
  const ready = snapshot.ready && !snapshot.busy;
  const toolNotice = snapshot.brushReserve === 0 && options.tool === 'deposit' ? 'Pinceau vide. Utilisez Recharger pour continuer.' : notice;
  const layers = studio.current?.getLayers() ?? [];
  void layerVersion;

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="/" aria-label="Makeup Lab, accueil du studio"><span className="brand-symbol" aria-hidden="true">m.</span><span>Makeup <strong>Lab</strong><small>Studio de maquillage 3D</small></span></a>
      <div className="project-name"><span className="project-dot" />Étude de maquillage<span className="version-label">Prototype P0</span></div>
      <ProjectFiles studio={studio} ready={ready} canExportJSON={!!studio.current && !snapshot.busy && (snapshot.ready || !!snapshot.error)} notice={setNotice} onLoaded={look => {
        setProducts(look.products); patchOptions({ productId: look.products[0]!.id, before: false }); setLayerVersion(v => v + 1);
      }} />
    </header>

    <main className="studio-layout">
      <aside className="products-panel" aria-label="Produits et outils">
        <div className="panel-heading"><Paintbrush size={17} /><h2>La trousse</h2></div>
        <p className="panel-intro">Trois matières, trois façons de poser la lumière.</p>
        <div className="product-list" role="group" aria-label="Choisir un produit">
          {products.map(product => <button key={product.id} disabled={!ready} className={`product ${product.id === options.productId ? 'selected' : ''}`} aria-pressed={product.id === options.productId} onClick={() => patchOptions({ productId: product.id, tool: 'deposit', before: false, view: 'material', radius: product.family === 'powder' ? .045 : .018 })}>
            <span className={`product-swatch swatch-${product.family}`} aria-hidden="true">{product.family === 'gloss' && <Sparkles size={18} />}</span>
            <span><strong>{{ powder: 'Blush poudre', cream: 'Rouge crème', gloss: 'Gloss transparent' }[product.family]}</strong><small>{product.label}</small></span>
            {product.id === options.productId && <span className="selection-mark" aria-hidden="true" />}
          </button>)}
        </div>
        <section className="tools-section">
          <h3>Le geste</h3>
          <div className="tool-grid" role="group" aria-label="Mode du pinceau">
            {([{ id: 'deposit', label: 'Déposer', icon: Brush }, { id: 'smudge', label: 'Estomper', icon: Hand }, { id: 'erase', label: 'Effacer', icon: RotateCcw }, { id: 'orbit', label: 'Rotation', icon: Focus }] as const).map(({ id, label, icon: Icon }) => <button key={id} disabled={!ready} aria-pressed={options.tool === id} className={`tool ${options.tool === id ? 'active' : ''}`} onClick={() => chooseTool(id)}><Icon size={19} /><span>{label}</span></button>)}
          </div>
          <label className="range-label" htmlFor="brush-size"><span>Diamètre</span><output>{Math.round(options.radius * 2000)} <small>UV</small></output></label>
          <input id="brush-size" aria-label="Diamètre du pinceau" type="range" min=".006" max=".09" step=".002" value={options.radius} onChange={e => patchOptions({ radius: Number(e.target.value) })} disabled={!ready || options.tool === 'orbit'} />
          <label className="range-label" htmlFor="brush-pressure"><span>Pression souris</span><output>{Math.round(options.pressure * 100)} <small>%</small></output></label>
          <input id="brush-pressure" type="range" min=".05" max="1" step=".05" value={options.pressure} onChange={e => patchOptions({ pressure: Number(e.target.value) })} disabled={!ready || options.tool === 'orbit'} />
          <p className="microcopy">Au stylet, la pression vient directement du geste.</p>
        </section>
        {options.tool === 'smudge'
          ? <BlenderSupply ready={ready} reserve={snapshot.blenderReserve} onClean={() => { void studio.current?.cleanBlender().then(() => setNotice('Estompeur nettoyé. La matière déjà posée est conservée.')).catch(error => setNotice(`Nettoyage impossible : ${error instanceof Error ? error.message : String(error)}`)); }} />
          : <BrushSupply ready={ready} reserve={snapshot.brushReserve} options={options} onOptions={patchOptions} onRefill={() => { studio.current?.refillBrush(); setNotice('Pinceau rechargé. Le maquillage déjà posé est conservé.'); }} />}
        <SimulationControls ready={ready} snapshot={snapshot} onToggle={() => studio.current?.toggleSimulation()}
          onAdvance={() => { void studio.current?.advanceSimulation(30).catch(error => setNotice(`Évolution interrompue : ${error instanceof Error ? error.message : String(error)}`)); }}
          onFlow={enabled => { void studio.current?.setSurfaceFlow(enabled).catch(error => setNotice(`Étalement indisponible : ${error instanceof Error ? error.message : String(error)}`)); }} />
        <div className="material-note"><span className={`tiny-swatch swatch-${selectedProduct.family}`} /><p>{selectedProduct.family === 'powder' ? 'Dépôt diffus et granuleux. L’estompe redistribue le pigment.' : selectedProduct.family === 'cream' ? 'Dépôt dense et plus lisse. Appliquez ensuite le gloss pour ajouter du reflet.' : 'Film transparent : le reflet se superpose à la couleur du rouge.'}</p></div>
        <button className="text-button help-button" onClick={() => setHelp(v => !v)} aria-expanded={help} aria-controls="studio-help"><CircleHelp size={16} />Prendre en main le studio</button>
      </aside>

      <section className="viewport-section" aria-label="Atelier 3D">
        <div className="viewport-heading"><div><p>Atelier</p><h1>La matière prend forme.</h1></div><button className={`compare-button ${options.before ? 'is-before' : ''}`} disabled={!ready} aria-pressed={options.before} onClick={() => patchOptions({ before: !options.before, view: 'material' })}><Eye size={16} />{options.before ? 'Voir le maquillage' : 'Avant / après'}</button></div>
        <div className="stage" ref={host} data-testid="stage" />
        {!ready && !snapshot.error && <div className="stage-message" role="status"><span className="loading-dot" /><strong>Préparation du visage</strong><p>Chargement du maillage et vérification du GPU…</p></div>}
        {snapshot.error && <div className="stage-message error" role="alert"><strong>Le rendu est interrompu</strong><p>{snapshot.error}</p><button className="secondary-button" onClick={() => location.reload()}>Recharger le studio</button></div>}
        <div className="face-context"><span className="context-line" /><span>{snapshot.avatar === 'metahuman' ? 'MetaHuman · peau' : 'Visage canonique'}<span>{snapshot.avatar === 'metahuman' ? 'Correspondance expérimentale' : '468 repères · maillage de travail'}</span></span></div>
        <div className="view-toolbar">
          <div className="view-angles" role="group" aria-label="Vues du visage">
            <button disabled={!ready} onClick={() => studio.current?.view('front')}>Face</button><button disabled={!ready} onClick={() => studio.current?.view('right')}>¾ droit</button><button disabled={!ready} onClick={() => studio.current?.view('left')}>¾ gauche</button><button disabled={!ready} onClick={() => studio.current?.view('lips')}>Lèvres</button>
          </div>
          <div className="history-buttons"><IconButton label="Annuler la dernière action" onClick={() => { void studio.current?.undo().catch(error => setNotice(String(error))); }} disabled={!ready || !snapshot.canUndo}><Undo2 size={18} /></IconButton><IconButton label="Rétablir la dernière action" onClick={() => { void studio.current?.redo().catch(error => setNotice(String(error))); }} disabled={!ready || !snapshot.canRedo}><Redo2 size={18} /></IconButton></div>
        </div>
        {help && <section id="studio-help" className="help-popover" aria-label="Aide du studio"><button className="close-button" aria-label="Fermer l’aide" onClick={() => setHelp(false)}><X size={16} /></button><h2>Quelques gestes suffisent.</h2><p>Glissez sur une joue avec le blush, puis approchez les lèvres pour le rouge et le gloss.</p><p>Choisissez Rotation pour tourner le visage. La molette permet de zoomer. Les boutons Face et ¾ remettent le cadrage en place.</p><p>Annuler : ⌘Z ou Ctrl+Z. Rétablir : ⇧⌘Z. Enregistrer conserve le look sur ce navigateur ; Exporter crée un fichier portable.</p><p className="microcopy">Gauche et droite désignent celles du sujet. Changez de visage dans Le rendu pour retrouver le même maquillage sur le MetaHuman. Sa correspondance anatomique reste expérimentale.</p></section>}
      </section>

      <StudioInspector ready={ready} options={options} layers={layers} snapshot={snapshot} atlasCanvas={atlasCanvas} patchOptions={patchOptions} onAvatarChange={avatar => { void changeAvatar(avatar); }} reset={reset} onToggleLayer={id => { studio.current?.toggleLayer(id); setLayerVersion(v => v + 1); }}
        onFaceChange={(profile, preview) => studio.current?.setFaceProfile(profile, preview)} onFaceCommit={() => studio.current?.commitFaceEdit()}
        onFaceUndo={() => studio.current?.undoFace()} onFaceRedo={() => studio.current?.redoFace()} />
    </main>

    <footer className="statusbar"><p role="status" aria-live="polite">{toolNotice}</p><div className="status-details"><span>{snapshot.strokes} geste{snapshot.strokes > 1 ? 's' : ''}</span><span className="backend-status"><i className={snapshot.backend === 'WebGPU' ? 'ok-dot' : ''} />{snapshot.backend}</span><span className="fps">{snapshot.fps ? `${Math.round(snapshot.fps)} FPS` : '— FPS'}</span><button aria-expanded={showDiagnostics} aria-controls="diagnostics" onClick={() => setShowDiagnostics(v => !v)}>Diagnostics</button></div></footer>
    {showDiagnostics && <StudioDiagnostics snapshot={snapshot} onClose={() => setShowDiagnostics(false)} onExport={() => download('makeup-lab-diagnostics.json', JSON.stringify(studio.current?.diagnostics(), null, 2))} />}
  </div>;
}
