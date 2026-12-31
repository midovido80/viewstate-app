/** Exact palette of the approved ViewState Next interactive reference. */
export const nextDesign = {
  blue: "#155E63",
  navy: "#183A3D",
  ink: "#183A3D",
  red: "#A83B48",
  green: "#087F5B",
  background: "#F6F7F4",
  border: "#D5DEDA",
  muted: "#59686A",
  soft: "#E7F0EE",
  white: "#FFFFFF",
} as const;
/** Only numeric sets become grids. Preserve full labels for descriptive options. */
export function isNumericChoiceSet(values: readonly string[]): boolean {
  return (
    values.some((value) => /^\d+$/.test(value)) &&
    values.every(
      (value) => value === "" || value === "manual" || /^\d+$/.test(value),
    )
  );
}
