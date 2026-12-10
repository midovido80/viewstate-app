import { createContext } from "react";
import type { ScreenInsets } from "@/services/screenInsets";

export const DeviceInsetsContext = createContext<ScreenInsets | null>(null);
