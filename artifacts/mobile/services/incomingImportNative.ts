import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
export interface IncomingImportNative {
  setActiveOwner?(owner: string): void;
  releaseOwner?(owner: string): void;
  stageToOwner?(
    delivery: string,
    owner: string,
    sourceUri: string,
  ): Promise<string>;
  copyOwnedMedia?(
    owner: string,
    scope: string,
    record: string,
    attachment: string,
    sourceUri: string,
    mime: string,
  ): Promise<string>;
  prepareSharePackage?(
    owner: string,
    text: string,
    filesJson: string,
    operation: string,
  ): Promise<string>;
  cancelSharePackage?(operation: string): void;
  shareReviewedFiles?(
    owner: string,
    text: string,
    filesJson: string,
  ): Promise<void>;
  videoThumbnail?(owner: string, uri: string): Promise<string>;

  retryFailed?(id: string, owner: string): Promise<void>;
  pending(owner: string): Promise<string[]>;
  dismissCurrent(): Promise<void>;
  acknowledge(id: string): Promise<void>;
  recognize(
    uri: string,
    ownerDirectory: string,
  ): Promise<{ text: string; confidence: number }>;
  addListener(
    name: string,
    listener: (event: Record<string, unknown>) => void,
  ): { remove(): void };
}
// Old APK/Expo Go/web can still paste and review. Never crash at module import.
export const incomingImportNative =
  Platform.OS === "android"
    ? requireOptionalNativeModule<IncomingImportNative>("ViewStateImport")
    : null;
