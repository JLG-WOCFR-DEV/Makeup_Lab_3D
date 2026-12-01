interface Props {
  ready: boolean;
  reserve: number;
  productLabel?: string;
  onClean: () => void;
}
export function BlenderSupply({ ready, reserve, productLabel, onClean }: Props) {
  const percent = reserve > 0 && reserve < 0.005 ? '< 1' : String(Math.round(reserve * 100));
  return (
    <section className="brush-supply" aria-label="Matière sur l’estompeur">
      <div className="supply-heading">
        <h3>Sur l’estompeur</h3>
        <output aria-label="Charge de l’estompeur">
          {percent} <small>%</small>
        </output>
      </div>
      <progress className="brush-meter" max="1" value={reserve} aria-label="Charge de l’estompeur" />
      <button className="secondary-button refill-button" disabled={!ready || reserve <= 0} onClick={onClean}>
        Nettoyer l’estompeur
      </button>
      {productLabel && (
        <p className="microcopy">
          Produit estompé : <strong>{productLabel}</strong>.
        </p>
      )}
      <p className="microcopy">
        La matière prélevée se redépose au fil des gestes. Chaque produit garde son estompeur.
      </p>
    </section>
  );
}
