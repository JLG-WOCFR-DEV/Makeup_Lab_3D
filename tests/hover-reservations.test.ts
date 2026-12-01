import { expect, it } from 'vitest';
import { HoverReservations } from '../apps/web-studio/src/hover-reservations';
import { applicationKit } from '../apps/web-studio/src/kit';
import { createStudyLook, deferredLayersLook, STUDY_CAPACITY_V1 } from '../packages/domain/src';

const [lipstick] = applicationKit(['lipstick-carmin']);
const study = () => deferredLayersLook(createStudyLook([lipstick!]));

it('retient une tentative par liste de calques et la renouvelle pour une étude restaurée', () => {
  const reservations = new HoverReservations(),
    look = study();
  const first = reservations.take(look, lipstick!, ['upperLip'], null);
  expect(first).toContain('upperLip');
  expect(reservations.take(look, lipstick!, ['upperLip'], null)).toBeUndefined();
  expect(reservations.take(structuredClone(look), lipstick!, ['upperLip'], null)).toEqual(first);
});

it('réserve seulement l’empreinte près du plafond et refuse le miroir si la paire ne tient plus', () => {
  const reservations = new HoverReservations(),
    look = study();
  const model = createStudyLook([lipstick!]).layers[0]!;
  look.layers = Array.from({ length: STUDY_CAPACITY_V1.layers - 1 }, (_, i) => ({
    ...model,
    id: 'layer-' + i,
    productId: 'autre-' + i,
    region: 'upperLip' as const,
  }));
  expect(reservations.take(look, lipstick!, ['upperLip'], 'lowerLip')).toBeUndefined();
  expect(reservations.take(look, lipstick!, ['upperLip'], null)).toEqual(['upperLip']);
  look.layers = look.layers.slice(1);
  expect(reservations.take(look, lipstick!, ['upperLip'], 'lowerLip')).toEqual(['upperLip', 'lowerLip']);
});
