import { createContext } from "react";

export const VisualThemeContext = createContext<"classic" | "pilot2">(
  "classic",
);
