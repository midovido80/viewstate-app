import { useContext } from "react";
import { WorkspaceBannerContext } from "@/contexts/WorkspaceBannerContext";
import { useAppChrome } from "@/components/AppChrome";
import { Platform, StatusBar, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { screenInsets } from "@/services/screenInsets";
import { DeviceInsetsContext } from "@/contexts/DeviceInsetsContext";

export function useScreenInsets(surface: "screen" | "modal" = "screen") {
  const chrome = useAppChrome();
  const banner = useContext(WorkspaceBannerContext);
  const insets = useSafeAreaInsets();
  const deviceInsets = useContext(DeviceInsetsContext);
  const { width } = useWindowDimensions();
  const result = screenInsets(
    surface === "modal" ? (deviceInsets ?? insets) : insets,
    Platform.OS,
    width,
    StatusBar.currentHeight ?? 0,
    surface === "screen" && (chrome || banner),
  );
  return result;
}
