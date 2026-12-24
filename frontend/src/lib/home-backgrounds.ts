export const HOME_BACKGROUND_EFFECTS = [
  { id: 'current', label: 'Current' },
  { id: 'grain', label: 'Film grain' },
  { id: 'wash', label: 'Headliner wash' },
  { id: 'light', label: 'Top light' },
  { id: 'well', label: 'Column well' },
  { id: 'iris', label: 'Iris' },
  { id: 'projector', label: 'Projector' },
  { id: 'mosaic', label: 'Poster mosaic' },
  { id: 'gate', label: 'Film gate' },
  { id: 'leak', label: 'Light leak' },
] as const;

export type HomeBackgroundEffect =
  (typeof HOME_BACKGROUND_EFFECTS)[number]['id'];

export function isHomeBackgroundEffect(
  value: string | undefined,
): value is HomeBackgroundEffect {
  return HOME_BACKGROUND_EFFECTS.some((effect) => effect.id === value);
}
