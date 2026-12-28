import { useEffect, useRef, useState } from "react";
import { AppState, Image, Pressable, View } from "react-native";
import { Text } from "./AppText";
import { useRealAccount } from "@/contexts/RealAccountContext";
import { useI18n } from "@/contexts/I18nContext";
import {
  readCirclePhoto,
  clearCirclePhotoCaches,
} from "@/services/circlePhotos";

/** list cards fetch a single thumbnail only when requested, never a full album. */
export function CircleCoverImage({
  circleId,
  propertyId,
}: {
  circleId: string;
  propertyId: string;
}) {
  const account = useRealAccount();
  const { language } = useI18n();
  const ar = language === "ar";
  const [image, setImage] = useState<{
    key: string;
    uri: string;
    count: number;
  }>();
  const [failed, setFailed] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const key = `${account?.profile.user_id}:${circleId}:${propertyId}`;
  useEffect(() => {
    clearCirclePhotoCaches();
    generation.current++;
    setImage(undefined);
    setFailed(false);
    setBusy(false);
    setEmpty(false);
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        generation.current++;
        clearCirclePhotoCaches();
        setImage(undefined);
        setBusy(false);
        setEmpty(false);
      }
    });
    return () => {
      generation.current++;
      listener.remove();
    };
  }, [key]);
  async function load() {
    if (!account || busy) return;
    const run = ++generation.current;
    setBusy(true);
    setEmpty(false);
    setFailed(false);
    try {
      const result = await readCirclePhoto(
        account.request,
        circleId,
        propertyId,
        0,
        "thumbnail",
      );
      account.assertActive();
      if (run === generation.current)
        setImage({ key, uri: result.uri, count: result.count });
    } catch (failure) {
      if (run === generation.current) {
        setImage(undefined);
        const noPhotos =
          failure instanceof Error && failure.message === "CIRCLE_PHOTO_EMPTY";
        setEmpty(noPhotos);
        setFailed(!noPhotos);
      }
    } finally {
      if (run === generation.current) setBusy(false);
    }
  }
  return (
    <View>
      {image?.key === key ? (
        <View>
          <Image
            source={{ uri: image.uri }}
            style={{ height: 160, borderRadius: 14 }}
            resizeMode="cover"
            accessibilityLabel={ar ? "صورة غلاف العقار" : "Property cover"}
          />
          <Text>{ar ? `${image.count} صور` : `${image.count} photos`}</Text>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void load()}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text>
            {busy
              ? ar
                ? "تحميل الصورة…"
                : "Loading photo…"
              : ar
                ? "عرض صورة الغلاف"
                : "View cover photo"}
          </Text>
        </Pressable>
      )}
      {empty && (
        <Text testID="circle-photos-empty">
          {ar
            ? "لا توجد صور مشاركة لهذا العقار."
            : "No photos have been shared for this property."}
        </Text>
      )}
      {failed && (
        <Text accessibilityRole="alert">
          {ar
            ? "تعذّر تحميل صورة الغلاف. أعد المحاولة."
            : "Could not load the cover photo. Please retry."}
        </Text>
      )}
    </View>
  );
}
