import { Stack } from "expo-router";
import { VoiceCaptureExperiment } from "@/components/VoiceCaptureExperiment";

export default function CaptureLayout() {
  return (
    <VoiceCaptureExperiment>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="transaction" />
        <Stack.Screen name="property-type" />
        <Stack.Screen name="apartment-subtype" />
        <Stack.Screen name="price" />
        <Stack.Screen name="location" />
        <Stack.Screen name="summary" />
        <Stack.Screen name="success" />
        <Stack.Screen name="studio" />
      </Stack>
    </VoiceCaptureExperiment>
  );
}
