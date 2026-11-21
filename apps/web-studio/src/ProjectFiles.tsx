import { useRef, type ChangeEvent, type RefObject } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Save } from 'lucide-react';
import type { MakeupLook } from '../../../packages/domain/src';
import type { Studio } from './studio';
import { writeLocalProject } from './project-storage';
import { IconButton } from './controls';

interface Props { exampleId?: string; studio: RefObject<Studio | null>; ready: boolean; canExportJSON: boolean; notice: (text: string) => void; onLoaded: (look: MakeupLook) => void }
function downloadFile(name: string, bytes: Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type })), link = document.createElement('a');
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ProjectFiles({ exampleId, studio, ready, canExportJSON, notice, onLoaded }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const exportJSON = () => {
    const look = studio.current!.exportLook();
    downloadFile('makeup-lab.look.json', new TextEncoder().encode(JSON.stringify(look, null, 2)), 'application/json');
    notice('Gestes JSON exportés. Pour conserver la forme du visage et les champs exacts, utilisez Projet .makeup.');
  };
  const preserve = async (destination: 'local' | 'file') => {
    const instance = studio.current; if (!instance) return;
    notice(destination === 'local' ? 'Enregistrement de l’étude…' : 'Préparation du projet .makeup…');
    try {
      await instance.withProjectIO(async () => {
        const { encodeProject } = await import('../../../packages/project-io/src/archive');
        const bytes = await encodeProject(await instance.captureProject());
        if (destination === 'local') { await writeLocalProject(bytes); notice('Étude et champs enregistrés sur ce navigateur. Ils seront restaurés à la prochaine ouverture.'); }
        else { downloadFile(exampleId ? `${exampleId}.makeup` : 'makeup-lab.makeup', bytes, 'application/zip'); notice('Projet .makeup exporté : visage, gestes, temps et champs conservés.'); }
      });
    } catch (error) { notice(`Enregistrement impossible : ${error instanceof Error ? error.message : String(error)} Utilisez Gestes JSON pour garder les gestes.`); }
  };
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file || !studio.current) return;
    const instance = studio.current;
    if (!instance.canMutate()) { notice(`Import impossible : ${instance.refusal()}`); return; }
    try {
      await instance.withProjectIO(async () => {
        const { openProject, MAX_PROJECT_BYTES } = await import('../../../packages/project-io/src/archive');
        if (file.size > MAX_PROJECT_BYTES) throw new Error('Le fichier dépasse 32 Mio.');
        const project = await openProject(new Uint8Array(await file.arrayBuffer()));
        await instance.loadProject(project); onLoaded(project.look);
        notice(`« ${project.look.title} » importé : ${project.look.strokes.length} gestes${project.checkpoint ? ', champs restaurés sans rejeu' : ' rejoués'}.`);
      });
    } catch (error) { notice(`Import impossible : ${error instanceof Error ? error.message : String(error)}`); }
  };
  return <div className="top-actions">
    <IconButton label="Importer un look" onClick={() => input.current?.click()} disabled={!ready}><ArrowUpFromLine size={17} /></IconButton>
    <button className="secondary-button" aria-label="Exporter" popoverTarget="export-options" disabled={!canExportJSON}><ArrowDownToLine size={16} /><span>Exporter</span></button>
    <div id="export-options" popover="auto" className="export-options" aria-label="Formats d’export">
      <p>Conserver l’étude</p>
      <button disabled={!ready} popoverTarget="export-options" popoverTargetAction="hide" onClick={() => { void preserve('file'); }}><strong>Projet .makeup</strong><small>Visage, gestes et champs exacts</small></button>
      <button disabled={!canExportJSON} popoverTarget="export-options" popoverTargetAction="hide" onClick={exportJSON}><strong>Gestes JSON</strong><small>Reconstruction par rejeu</small></button>
    </div>
    <button className="primary-button" aria-label={exampleId ? 'Enregistrer une copie .makeup' : 'Enregistrer'} onClick={() => { void preserve(exampleId ? 'file' : 'local'); }} disabled={!ready}><Save size={16} /><span>{exampleId ? 'Enregistrer une copie' : 'Enregistrer'}</span></button>
    <input ref={input} className="sr-only" tabIndex={-1} type="file" accept=".makeup,.json,application/zip,application/json" aria-label="Fichier de look à importer" onChange={event => { void importFile(event); }} />
  </div>;
}
