import colors from "./colors";
import { pilot2Theme as theme } from "./pilot2Theme";

export const pilot2Colors = {
  ...colors.light,
  text: theme.color.text,
  tint: theme.color.primary,
  background: theme.color.background,
  foreground: theme.color.text,
  card: theme.color.surface,
  cardForeground: theme.color.text,
  primary: theme.color.primary,
  primaryForeground: theme.color.onPrimary,
  turquoise: theme.color.primary,
  secondary: theme.color.primarySoft,
  secondaryForeground: theme.color.primary,
  muted: theme.color.primarySoft,
  mutedForeground: theme.color.muted,
  accent: theme.color.primary,
  border: theme.color.border,
  whatsapp: theme.color.contact,
  whatsappForeground: theme.color.onContact,
};
