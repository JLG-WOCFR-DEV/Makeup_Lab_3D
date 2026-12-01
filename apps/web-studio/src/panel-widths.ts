import { readJSONPreference, writeJSONPreference } from './preference-store';
// Largeurs choisies par l'utilisateur pour les panneaux du studio : préférence d'interface, hors look et hors projet.
export const PANEL_WIDTHS_KEY = 'makeup-lab.panels.v1';
export type PanelId = 'shelf' | 'products' | 'inspector';
export type PanelWidths = Partial<Record<PanelId, number>>;

const PANELS: PanelId[] = ['shelf', 'products', 'inspector'];
// Doivent rester égales aux bornes de style.css et shelf.css, qui réappliquent ces limites quand la fenêtre rétrécit.
export const MIN_FACE_WIDTH = 360;
const SIDE_SHARE = 0.3;

export function panelBounds(panel: PanelId, available: number): [number, number] {
  const [min, max] =
    panel === 'shelf'
      ? [340, available - MIN_FACE_WIDTH]
      : panel === 'products'
        ? [180, Math.min(420, available * SIDE_SHARE)]
        : [200, Math.min(480, available * SIDE_SHARE)];
  return [min, Math.max(min, Math.round(max))];
}
export const clampPanelWidth = (width: number, [min, max]: [number, number]) =>
  Math.round(Math.min(max, Math.max(min, width)));

export function parsePanelWidths(value: unknown): PanelWidths {
  const widths: PanelWidths = {};
  if (typeof value !== 'object' || !value) return widths;
  for (const panel of PANELS) {
    const width = (value as PanelWidths)[panel];
    if (typeof width === 'number' && Number.isFinite(width) && width > 0) widths[panel] = width;
  }
  return widths;
}

function saved(): PanelWidths {
  return readJSONPreference(PANEL_WIDTHS_KEY, parsePanelWidths, () => ({}));
}
// Des variables sur la racine : un glissement ne redessine pas tout le composant App à chaque déplacement.
export function applyPanelWidth(panel: PanelId, width?: number) {
  const root = document.documentElement,
    name = `--${panel}-width`;
  if (width === undefined) root.style.removeProperty(name);
  else root.style.setProperty(name, `${width}px`);
  if (panel === 'shelf') root.classList.toggle('has-shelf-width', width !== undefined);
}
export const restorePanelWidths = () => {
  const widths = saved();
  for (const panel of PANELS) applyPanelWidth(panel, widths[panel]);
};
export function rememberPanelWidth(panel: PanelId, width?: number) {
  const widths = saved();
  if (width === undefined) delete widths[panel];
  else widths[panel] = width;
  writeJSONPreference(PANEL_WIDTHS_KEY, widths);
}
