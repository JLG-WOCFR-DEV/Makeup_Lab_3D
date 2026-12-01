/** Cache exact de la géométrie et de la projection de l'ombre ; aucune dépendance à la caméra de portrait. */
export class HairShadowCache {
  private owner: object | null = null;
  private state: number[] = [];
  /** Les `exact` premières valeurs sont des identités ; les suivantes, des matrices recalculées. */
  matches(owner: object, state: readonly number[], exact = state.length) {
    return (
      owner === this.owner &&
      state.length === this.state.length &&
      state.every((value, i) => Math.abs(value - this.state[i]!) <= (i < exact ? 0 : 1e-7))
    );
  }
  remember(owner: object, state: readonly number[]) {
    this.owner = owner;
    this.state = [...state];
  }
  invalidate() {
    this.owner = null;
  }
}
