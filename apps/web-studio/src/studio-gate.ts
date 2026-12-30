/**
 * Ce qu'il advient d'un appui : posé tout de suite, mis en file (`hold`, la zone se prépare), retenu entier puis rejoué
 * (`retain`), ou refusé.
 */
export type PressVerdict = 'paint' | 'hold' | 'retain' | 'refuse';

const STARTING = 'Le personnage termine sa préparation ; réessayez dans un instant.',
  BUSY = 'Une opération est en cours ; réessayez lorsqu’elle sera terminée.';

/**
 * Tableau unique : qui bloque, qui retient, qui refuse. Aucune de ces lignes active : l'étude peut changer. Plusieurs à
 * la fois : la première de la liste décide de l'appui. `waits` : l'interface se montre occupée. `refusal` : ce qu'on dit
 * d'une action refusée. Toute attente qui retient ou met en file finit par `PressIntake.settle()`.
 */
export const GATE_RULES = {
  error: {
    press: 'refuse',
    waits: false,
    refusal: 'Le rendu est interrompu : exportez les gestes JSON puis rechargez le studio.',
  },
  closed: { press: 'refuse', waits: false },
  /** Aucun visage à l'écran : chargement ou changement de personnage. */
  absent: { press: 'refuse', waits: false },
  /** L'interface cherche l'étude enregistrée : l'appui se posera sur elle. */
  study: { press: 'retain', waits: true, refusal: STARTING },
  /** Lecture du brouillon automatique, que l'utilisateur n'a pas demandée. */
  draft: { press: 'retain', waits: true, refusal: BUSY },
  /** Annulation, ouverture, enregistrement… : l'étude visée par l'appui n'existera peut-être plus. */
  operation: { press: 'refuse', waits: true, refusal: BUSY },
  /** Première image présentée, coiffure et sourcils encore en préparation. */
  startup: { press: 'retain', waits: true, refusal: STARTING },
  shaders: { press: 'retain', waits: true },
  /** Tracé guidé du liner : un appui direct se mêlerait à ses gestes. */
  guide: { press: 'retain', waits: false },
  /** Zone en préparation (layer-allocation-v1) : verrou invisible, le pinceau continue. */
  layer: { press: 'hold', waits: false, refusal: BUSY },
} as const satisfies Record<string, { press: PressVerdict; waits: boolean; refusal?: string }>;
export type GateReason = keyof typeof GATE_RULES;
const REASONS = Object.keys(GATE_RULES) as GateReason[];

/** État du rendu, tenu par le studio. */
export interface GateState {
  ready: boolean;
  error: string | null | undefined;
  preparing: boolean;
  closed: boolean;
}

/** Verrous du studio : une seule réponse pour l'appui, l'interface et les actions. */
export class StudioGate {
  startup = false;
  study = false;
  draft = false;
  guide = false;
  /** Opérations en cours sur l'étude, zones en préparation exclues. */
  operations = 0;
  layer: Promise<void> | null = null;

  constructor(private state: () => GateState) {}

  private active(reason: GateReason): boolean {
    switch (reason) {
      case 'error':
        return !!this.state().error;
      case 'closed':
        return this.state().closed;
      case 'absent':
        return !this.state().ready;
      case 'shaders':
        return this.state().preparing;
      case 'draft':
        return this.draft && this.operations === 1;
      case 'operation':
        return this.operations > (this.draft ? 1 : 0);
      case 'layer':
        return !!this.layer;
      default:
        return this[reason];
    }
  }
  /** Première raison active, dans l'ordre du tableau. */
  get reason(): GateReason | null {
    return REASONS.find(reason => this.active(reason)) ?? null;
  }
  get press(): PressVerdict {
    const { reason } = this;
    return reason ? GATE_RULES[reason].press : 'paint';
  }
  /** L'étude peut changer. */
  get open() {
    return this.reason === null;
  }
  /** L'interface attend. */
  get waits() {
    return REASONS.some(reason => GATE_RULES[reason].waits && this.active(reason));
  }
  /** Seule la lecture du brouillon fait attendre l'interface : elle ne dépend ni de l'outil ni de sa taille. */
  get onlyDraft() {
    return REASONS.every(reason => this.active(reason) === (reason === 'draft'));
  }
  /** L'étude est figée par une opération ou une zone en préparation. */
  get locks() {
    return this.operations + (this.layer ? 1 : 0);
  }
  get refusal(): string {
    for (const reason of REASONS) {
      const rule = GATE_RULES[reason];
      if ('refusal' in rule && this.active(reason)) return rule.refusal;
    }
    return 'Le studio n’est pas prêt.';
  }
}
