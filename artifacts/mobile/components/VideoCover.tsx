import { incomingImportNative } from "@/services/incomingImportNative";
import {
  Component,
  createElement,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Image,
  AppState,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { requireOptionalNativeModule } from "expo";
import { Feather } from "@expo/vector-icons";
import * as Sharing from "expo-sharing";
import type { Property } from "@workspace/property-domain";
import { useUserData } from "@/contexts/UserDataContext";
import { useI18n } from "@/contexts/I18nContext";
import { Text } from "./AppText";
const Player = lazy(() => import("./InlineVideoPlayer"));
class PlayerBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
export function VideoCover({
  property,
  video,
  style,
}: {
  property: Property;
  video: NonNullable<Property["attachments"]>[number];
  style?: StyleProp<ViewStyle>;
}) {
  const { media } = useUserData(),
    { language, fonts } = useI18n(),
    ar = language === "ar";
  const key =
    (media.access?.cacheDirectory ?? "local") +
    ":" +
    property.core.id +
    ":" +
    video.id +
    ":" +
    video.managedUri;
  const [poster, setPoster] = useState<{ key: string; uri: string }>();
  const [source, setSource] = useState<{ key: string; uri: string }>(),
    [playing, setPlaying] = useState(false),
    [failed, setFailed] = useState(false),
    [opening, setOpening] = useState(false);
  useEffect(() => {
    let live = true,
      url: string | undefined;
    setPlaying(false);
    setFailed(false);
    setSource(undefined);
    setPoster(undefined);
    void (async () => {
      media.access?.assertActive();
      if (Platform.OS === "web") {
        const blob = await media
          .createIndexedDbWebAttachmentBlobStore()
          .get(video.managedUri);
        if (!blob) throw Error("MISSING");
        if (!live) return;
        url = URL.createObjectURL(blob);
        setSource({ key, uri: url });
      } else {
        media.access?.assertUri(video.managedUri);
        if (live) setSource({ key, uri: video.managedUri });
        if (
          Platform.OS === "android" &&
          media.access &&
          incomingImportNative?.videoThumbnail
        ) {
          try {
            const thumb = await incomingImportNative.videoThumbnail(
              media.access.cacheDirectory,
              video.managedUri,
            );
            media.access.assertActive();
            if (live && thumb) setPoster({ key, uri: thumb });
          } catch {
            /* A missing thumbnail must not prevent playback. */
          }
        }
      }
    })().catch(() => {
      if (live) setFailed(true);
    });
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") setPlaying(false);
    });
    return () => {
      live = false;
      listener.remove();
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, media]);
  const openingFlight = useRef(false);
  const uri = source?.key === key ? source.uri : undefined;
  const play = async () => {
    if (!uri || openingFlight.current) return;
    openingFlight.current = true;
    setFailed(false);
    setOpening(true);
    try {
      media.access?.assertActive();
      if (Platform.OS === "web" || requireOptionalNativeModule("ExpoVideo"))
        setPlaying(true);
      else
        await media.openAttachment(
          {
            id: video.id,
            uri: video.managedUri,
            originalName: video.originalName,
            mimeType: video.mimeType,
            kind: "video",
            order: 0,
          },
          Sharing,
        );
    } catch {
      setFailed(true);
    } finally {
      openingFlight.current = false;
      setOpening(false);
    }
  };
  return (
    <View
      testID="saved-property-cover"
      style={[{ backgroundColor: "#EAF0F8", overflow: "hidden" }, style]}
    >
      {poster?.key === key ? (
        <Image
          source={{ uri: poster.uri }}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {Platform.OS === "web" && uri ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {/* First frame only; playback requires the explicit tap below. */}
          {createElement("video", {
            src: uri,
            muted: true,
            playsInline: true,
            preload: "metadata",
            style: { width: "100%", height: "100%", objectFit: "cover" },
          })}
        </View>
      ) : null}
      <Pressable
        testID="saved-property-video-cover"
        accessibilityRole="button"
        accessibilityLabel={ar ? "تشغيل فيديو العقار" : "Play property video"}
        disabled={!uri || opening}
        onPress={(event) => {
          event.stopPropagation();
          void play();
        }}
        style={{
          flex: 1,
          minHeight: 76,
          alignItems: "center",
          justifyContent: "center",
          padding: 6,
          gap: 5,
        }}
      >
        {opening ? (
          <ActivityIndicator />
        ) : (
          <Feather
            name={failed ? "alert-circle" : "play-circle"}
            size={36}
            color="#185B63"
          />
        )}
        <Text
          style={{
            fontFamily: fonts.regular,
            color: "#185B63",
            fontSize: 11,
            textAlign: "center",
            backgroundColor: "#FFFFFFDC",
          }}
        >
          {failed
            ? ar
              ? "تعذر تشغيل الفيديو؛ حاول ثانية"
              : "Video unavailable; try again"
            : ar
              ? "فيديو"
              : "Video"}
        </Text>
      </Pressable>
      <Modal
        visible={playing && !!uri}
        animationType="none"
        onRequestClose={() => setPlaying(false)}
      >
        <View style={{ flex: 1, backgroundColor: "#000", paddingTop: 55 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "إغلاق الفيديو" : "Close video"}
            onPress={() => setPlaying(false)}
            style={{ padding: 14, zIndex: 2, alignSelf: "flex-end" }}
          >
            <Text style={{ color: "#FFF" }}>{ar ? "إغلاق" : "Close"}</Text>
          </Pressable>
          {playing && uri ? (
            <View style={{ flex: 1 }}>
              <PlayerBoundary
                key={key}
                onError={() => {
                  setPlaying(false);
                  setFailed(true);
                }}
              >
                <Suspense fallback={<ActivityIndicator color="#FFF" />}>
                  <Player
                    uri={uri}
                    onError={() => {
                      setPlaying(false);
                      setFailed(true);
                    }}
                  />
                </Suspense>
              </PlayerBoundary>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}
