import colors from "@/constants/colors";
import { useContext } from "react";
import { VisualThemeContext } from "@/contexts/VisualThemeContext";
import { pilot2Colors } from "@/constants/pilot2Colors";

/**
 * Returns the design tokens.
 * ViewState Kuwait V001 strictly enforces the light palette. No dark mode.
 */
export function useColors() {
  const pilot2 = useContext(VisualThemeContext) === "pilot2";
  return {
    ...(pilot2 ? pilot2Colors : colors.light),
    pilot2,
    inputRadius: colors.inputRadius,
    cardRadius: colors.cardRadius,
    modalRadius: colors.modalRadius,
    spacing: colors.spacing,
  };
}
