import type { VoiceScreen } from "@/services/voiceCapture";

// The build-time flag is constant for the lifetime of the app.
export function useVoiceCaptureScreen(screen: VoiceScreen) {
  if (process.env.EXPO_PUBLIC_VOICE_EXPERIMENT !== "1") return;
  const integration: typeof import("@/components/VoiceCaptureExperiment") = require("@/components/VoiceCaptureExperiment");
  integration.useVoiceCaptureScreen(screen);
}
