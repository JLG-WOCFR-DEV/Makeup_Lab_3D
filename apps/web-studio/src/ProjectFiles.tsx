import { lazy, Suspense, useRef, useState, type ChangeEvent, type ReactNode, type RefObject } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Folders, Save } from 'lucide-react';
import type { MakeupLook } from '../../../packages/domain/src';
import type { Studio } from './studio';
import type { ReelExportOptions } from './timelapse-render';
import type { ImportInspection } from './import-summary';
import { writeLocalProject } from './project-storage';
import { IconButton } from './controls';
import { drawLookSheet, encodeLookPNG } from './look-images';

interface Props {
  exampleId?: string;
  studio: RefObject<Studio | null>;
  ready: boolean;
  canExportJSON: boolean;
  notice: (text: string) => void;
  onLoaded: (look: MakeupLook) => void;
  onLibrary: () => void;
  /** Déclenchement d'un export Reel 9:16 depuis le mode Shooting. */
  reelRequest?: ReelExportOptions | null;
  onReelDone?: () => void;
  /** Bouton placé en tête des actions (accueil). */ leading?: ReactNode;
  /** Champ de fichier partagé avec le menu Plus du plein écran mobile (lot 40e). */
  importInput?: RefObject<HTMLInputElement | null>;
  currentTitle?: string;
  currentStrokes?: number;
  hasUnsavedDraft?: boolean;
}
const TimelapseExport = lazy(() => import('./TimelapseExport'));
const ImportPreviewDialog = lazy(() => import('./ImportPreviewDialog'));
function downloadFile(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Gestes JSON : lus dans le journal, sans GPU ni IndexedDB, donc encore possibles après une perte du rendu. */
export function downloadLookJSON(instance: Studio) {
  const look = instance.exportLook();
  downloadFile('makeup-lab.look.json', new Blob([JSON.stringify(look, null, 2)], { type: 'application/json' }));
}

/** Télécharge le projet .makeup exact (visage, gestes, temps, champs), sans passer par le stockage du navigateur. */
export async function downloadProjectFile(instance: Studio, name = 'makeup-lab.makeup') {
  await instance.withProjectIO(async () => {
    const { encodeProject } = await import('../../../packages/project-io/src/archive');
    const bytes = await encodeProject(await instance.captureProject());
    downloadFile(name, new Blob([bytes.slice().buffer], { type: 'application/zip' }));
  });
}

export function ProjectFiles({
  exampleId,
  studio,
  ready,
  canExportJSON,
  notice,
  onLoaded,
  onLibrary,
  reelRequest,
  onReelDone,
  leading,
  importInput,
  currentTitle = 'Étude de maquillage',
  currentStrokes = 0,
  hasUnsavedDraft = false,
}: Props) {
  const ownInput = useRef<HTMLInputElement>(null),
    input = importInput ?? ownInput;
  const exportButton = useRef<HTMLButtonElement>(null);
  const [video, setVideo] = useState<'timelapse' | 'reel' | null>(null);
  const [pendingImport, setPendingImport] = useState<ImportInspection | null>(null);
  const [importing, setImporting] = useState(false);
  const activeVideo = reelRequest ? 'reel' : video;
  const exportJSON = () => {
    downloadLookJSON(studio.current!);
    notice('Gestes JSON exportés. Pour conserver la forme du visage et les champs exacts, utilisez Projet .makeup.');
  };
  const preserve = async (destination: 'local' | 'file') => {
    const instance = studio.current;
    if (!instance) return;
    notice(destination === 'local' ? 'Enregistrement de l’étude…' : 'Préparation du projet .makeup…');
    try {
      if (destination === 'file') {
        await downloadProjectFile(instance, exampleId ? `${exampleId}.makeup` : undefined);
        notice('Projet .makeup exporté : visage, gestes, temps et champs conservés.');
        return;
      }
      await instance.withProjectIO(async () => {
        const { encodeProject } = await import('../../../packages/project-io/src/archive');
        await writeLocalProject(await encodeProject(await instance.captureProject()));
        notice('Étude et champs enregistrés sur ce navigateur. Ils seront restaurés à la prochaine ouverture.');
      });
    } catch (error) {
      notice(
        `Enregistrement impossible : ${error instanceof Error ? error.message : String(error)} Utilisez Gestes JSON pour garder les gestes.`,
      );
    }
  };
  const exportImage = async (mode: 'photo' | 'sheet') => {
    const instance = studio.current;
    if (!instance) return;
    notice('Préparation de l’image PNG…');
    try {
      let canvas: HTMLCanvasElement;
      if (mode === 'photo') canvas = await instance.captureLookImages('photo');
      else {
        const sheet = await instance.captureLookImages('sheet');
        canvas = drawLookSheet(sheet, sheet.title, sheet.products);
      }
      downloadFile(
        mode === 'photo' ? 'makeup-lab-photo.png' : 'makeup-lab-fiche-look.png',
        await encodeLookPNG(canvas),
      );
      notice(mode === 'photo' ? 'Photo PNG exportée.' : 'Fiche look PNG exportée.');
    } catch (error) {
      notice(`Image indisponible. ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !studio.current) return;
    const instance = studio.current;
    if (!instance.canMutate()) {
      notice(`Import impossible : ${instance.refusal()}`);
      return;
    }
    try {
      if (file.size > 96 * 1024 * 1024) {
        setPendingImport({
          ok: false,
          fileName: file.name,
          fileBytes: file.size,
          error: 'Le fichier dépasse 96 Mio.',
        });
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { inspectImportedProject } = await import('./import-summary');
      const inspection = await inspectImportedProject({
        fileName: file.name,
        bytes,
        current: { title: currentTitle, strokes: currentStrokes, hasUnsavedDraft },
        checkCompatibility: project => instance.checkProjectCompatibility(project),
      });
      setPendingImport(inspection);
    } catch (error) {
      notice(`Import impossible : ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const confirmImport = async () => {
    if (!pendingImport || !pendingImport.ok || !pendingImport.canImport || !studio.current) return;
    const instance = studio.current;
    if (!instance.canMutate()) {
      setPendingImport(null);
      notice(`Import impossible : ${instance.refusal()}`);
      return;
    }
    const { project } = pendingImport;
    setImporting(true);
    try {
      await instance.withProjectIO(() => instance.loadProject(project));
      setPendingImport(null);
      onLoaded(project.look);
      notice(
        `« ${project.look.title} » importé : ${project.look.strokes.length} gestes${project.checkpoint ? ', champs restaurés sans rejeu' : ' rejoués'}.`,
      );
    } catch (error) {
      setPendingImport(null);
      notice(`Import impossible : ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setImporting(false);
    }
  };
  return (
    <div className="top-actions">
      {leading}
      <button
        type="button"
        className="secondary-button"
        aria-label="Mes looks"
        aria-haspopup="dialog"
        onClick={onLibrary}
      >
        <Folders size={16} aria-hidden="true" />
        <span>Mes looks</span>
      </button>
      <IconButton label="Importer un look" onClick={() => input.current?.click()} disabled={!ready}>
        <ArrowUpFromLine size={17} />
      </IconButton>
      <button
        ref={exportButton}
        className="secondary-button"
        aria-label="Exporter"
        popoverTarget="export-options"
        disabled={!canExportJSON}
      >
        <ArrowDownToLine size={16} />
        <span>Exporter</span>
      </button>
      <div
        id="export-options"
        popover="auto"
        className="export-options"
        aria-label="Formats d’export"
        onClickCapture={event => {
          if (event.target instanceof Element && event.target.closest('button:enabled'))
            event.currentTarget.hidePopover();
        }}
      >
        <p>Conserver l’étude</p>
        <button
          disabled={!ready}
          onClick={() => {
            void preserve('file');
          }}
        >
          <strong>Projet .makeup</strong>
          <small>Visage, gestes et champs exacts</small>
        </button>
        <button disabled={!canExportJSON} onClick={exportJSON}>
          <strong>Gestes JSON</strong>
          <small>Reconstruction par rejeu</small>
        </button>
        <p>Partager le look</p>
        <button
          disabled={!ready}
          onClick={() => {
            void exportImage('photo');
          }}
        >
          <strong>Photo PNG</strong>
          <small>Vue actuelle · jusqu’à 1 920 px</small>
        </button>
        <button
          disabled={!ready}
          onClick={() => {
            void exportImage('sheet');
          }}
        >
          <strong>Fiche look PNG</strong>
          <small>Avant, après et produits visibles</small>
        </button>
        <button disabled={!ready} onClick={() => setVideo('timelapse')}>
          <strong>Timelapse WebM</strong>
          <small>Du visage nu au look final · 576 × 720 px</small>
        </button>
        <button disabled={!ready} onClick={() => setVideo('reel')}>
          <strong>Reel / Story 9:16 WebM</strong>
          <small>Visage nu, étapes, flash et tour de tête · 720 × 1 280 px</small>
        </button>
      </div>
      {activeVideo && studio.current && (
        <Suspense fallback={null}>
          <TimelapseExport
            studio={studio.current}
            mode={activeVideo}
            reelOptions={reelRequest ?? undefined}
            finish={file => {
              const kind = activeVideo;
              setVideo(null);
              onReelDone?.();
              if (file) {
                downloadFile(kind === 'reel' ? 'makeup-lab-reel-9x16.webm' : 'makeup-lab-timelapse.webm', file);
                notice(kind === 'reel' ? 'Reel 9:16 WebM exporté.' : 'Timelapse WebM exporté.');
              }
              if (!reelRequest) requestAnimationFrame(() => exportButton.current?.focus({ preventScroll: true }));
            }}
          />
        </Suspense>
      )}
      <button
        className="primary-button"
        aria-label={exampleId ? 'Enregistrer une copie .makeup' : 'Enregistrer'}
        onClick={() => {
          void preserve(exampleId ? 'file' : 'local');
        }}
        disabled={!ready}
      >
        <Save size={16} />
        <span>{exampleId ? 'Enregistrer une copie' : 'Enregistrer'}</span>
      </button>
      <input
        ref={input}
        className="sr-only"
        tabIndex={-1}
        type="file"
        accept=".makeup,.json,application/zip,application/json"
        aria-label="Fichier de look à importer"
        onChange={event => {
          void importFile(event);
        }}
      />
      {pendingImport && (
        <Suspense fallback={null}>
          <ImportPreviewDialog
            inspection={pendingImport}
            busy={importing}
            onConfirm={() => {
              void confirmImport();
            }}
            onClose={() => {
              if (!importing) setPendingImport(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
