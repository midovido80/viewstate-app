import { createContext, useContext } from "react";
import type { SyncProblem } from "@/services/workspaceSyncStatus";

export interface WorkspaceSyncDetails {
  status: "local" | "synced" | "offline" | "error" | "conflict";
  busy: boolean;
  lastSuccess: string | null;
  problem: SyncProblem;
  supportCode: string | null;
  phase: string | null;
  retry(): void;
  review(): void;
}
export const WorkspaceSyncContext = createContext<WorkspaceSyncDetails | null>(
  null,
);
export const useWorkspaceSync = () => useContext(WorkspaceSyncContext);
