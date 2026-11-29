import { useColors } from "@/hooks/useColors";
import { pilot2Theme } from "@/constants/pilot2Theme";

export function useAccountColors() {
  const colors = useColors();
  const c = pilot2Theme.color;
  return {
    ...colors,
    background: c.background,
    text: c.text,
    foreground: c.text,
    card: c.surface,
    primary: c.primary,
    accent: c.text,
    mutedForeground: c.muted,
    border: c.border,
    destructive: c.danger,
  };
}

export const accountColors = {
  background: pilot2Theme.color.background,
  white: pilot2Theme.color.surface,
  ink: pilot2Theme.color.text,
  navy: pilot2Theme.color.text,
  muted: pilot2Theme.color.muted,
  blue: pilot2Theme.color.primary,
  soft: pilot2Theme.color.primarySoft,
  border: pilot2Theme.color.border,
  red: pilot2Theme.color.danger,
  green: pilot2Theme.color.primary,
};
