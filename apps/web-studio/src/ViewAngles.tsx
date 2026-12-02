import { DETAIL_VIEWS, MOUTH_VIEWS, isMouthView, nextMouthView, type ViewAngle } from './shortcuts';

interface ViewAnglesProps {
  mobile: boolean;
  ready: boolean;
  viewAngle: ViewAngle;
  hasDetailViews: boolean;
  showView(angle: ViewAngle): void;
}

export function ViewAngles({ mobile, ready, viewAngle, hasDetailViews, showView }: ViewAnglesProps) {
  const detailViewOptions =
    hasDetailViews &&
    Object.entries(DETAIL_VIEWS).map(([id, label]) => (
      <option key={id} value={id}>
        {label}
      </option>
    ));
  return (
    <>
      {mobile && (
        <select
          aria-label="Vue du visage"
          disabled={!ready}
          value={viewAngle}
          onChange={e => showView(e.target.value as ViewAngle)}
        >
          <option value="front">Face</option>
          <option value="right">¾ droit</option>
          <option value="left">¾ gauche</option>
          <option value="lips">Lèvres</option>
          {Object.entries(MOUTH_VIEWS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
          <option value="eyes">Yeux</option>
          <option value="neck">Cou</option>
          {detailViewOptions}
        </select>
      )}
      <div className="view-angles" role="group" aria-label="Vues du visage">
        <button disabled={!ready} onClick={() => showView('front')}>
          Face
        </button>
        <button disabled={!ready} onClick={() => showView('right')}>
          ¾ droit
        </button>
        <button disabled={!ready} onClick={() => showView('left')}>
          ¾ gauche
        </button>
        <button disabled={!ready} onClick={() => showView('lips')}>
          Lèvres
        </button>
        <button
          disabled={!ready}
          aria-pressed={isMouthView(viewAngle)}
          aria-label={
            isMouthView(viewAngle)
              ? `${MOUTH_VIEWS[viewAngle]}. Angle suivant : ${MOUTH_VIEWS[nextMouthView(viewAngle)].replace('Bouche · ', '')}`
              : 'Bouche : face, puis ¾ gauche et ¾ droit'
          }
          title={
            isMouthView(viewAngle)
              ? `${MOUTH_VIEWS[viewAngle]} — appuyer pour l’angle suivant`
              : 'Bouche : face, puis ¾ gauche et ¾ droit'
          }
          onClick={() => showView(nextMouthView(viewAngle))}
        >
          Bouche
        </button>
        <button disabled={!ready} onClick={() => showView('eyes')}>
          Yeux
        </button>
        <button disabled={!ready} onClick={() => showView('neck')}>
          Cou
        </button>
        {!mobile && detailViewOptions && (
          <select
            aria-label="Cadrages de détail"
            className="view-detail"
            disabled={!ready}
            value={viewAngle in DETAIL_VIEWS ? viewAngle : ''}
            onChange={e => showView(e.target.value as ViewAngle)}
          >
            <option value="" disabled>
              Détails
            </option>
            {detailViewOptions}
          </select>
        )}
      </div>
    </>
  );
}
