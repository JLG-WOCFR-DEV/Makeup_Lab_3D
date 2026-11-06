/** Cache exact de la géométrie et de la projection de l'ombre ; aucune dépendance à la caméra de portrait. */
export class HairShadowCache {
  private owner: object | null = null;
  private state: number[] = [];
  matches(owner: object, state: readonly number[]) {
    return owner === this.owner && state.length === this.state.length && state.every((value, i) => value === this.state[i]);
  }
  remember(owner: object, state: readonly number[]) { this.owner = owner; this.state = [...state]; }
  invalidate() { this.owner = null; }
}
