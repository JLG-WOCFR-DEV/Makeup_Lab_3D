export function TryOnIntensity({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <label className="photo-tryon-intensity">
      <span>Intensité du maquillage</span>
      <input
        type="range"
        min={0}
        max={100}
        value={value}
        aria-valuetext={`${value} %`}
        onChange={event => onChange(event.currentTarget.valueAsNumber)}
      />
      <span aria-hidden="true">{value} %</span>
    </label>
  );
}
