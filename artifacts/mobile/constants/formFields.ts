import { pilot2Theme } from './pilot2Theme';

/** Approved field states. These tokens deliberately do not recolor cards or action buttons. */
export const formFieldColors = {
    background: '#FFFFFF', border: '#81928F', text: '#183A3D', placeholder: '#59686A',
    activeBackground: '#E7F0EE', activeBorder: '#155E63',
  errorBackground: '#FFF1F0', errorBorder: '#D92D20',
  disabledBackground: '#EEF1F5', disabledBorder: '#A4ADBA',
} as const;

export const pilot2FormFieldColors = {
  ...formFieldColors,
  border: pilot2Theme.color.controlBorder,
  text: pilot2Theme.color.text,
  placeholder: pilot2Theme.color.muted,
  activeBackground: pilot2Theme.color.primarySoft,
  activeBorder: pilot2Theme.color.focus,
};

const errorBorders = new Set(['#c62828', '#e11d48', '#c52f3b', '#e0a3a3', '#bc2525', '#c33434', '#d92d20', '#d64545', '#d32f2f']);
export function isFieldErrorBorder(color: unknown): boolean {
  return typeof color === 'string' && errorBorders.has(color.toLowerCase());
}
export function fieldSurface({ active = false, invalid = false, disabled = false } = {}, palette: Record<keyof typeof formFieldColors, string> = formFieldColors) {
  return {
    borderWidth: 1,
    outlineWidth: 0,
    outlineStyle: 'solid',
    borderRadius: 12,
    borderColor: invalid ? palette.errorBorder : disabled ? palette.disabledBorder : active ? palette.activeBorder : palette.border,
    backgroundColor: invalid ? palette.errorBackground : disabled ? palette.disabledBackground : active ? palette.activeBackground : palette.background,
  } as const;
}
