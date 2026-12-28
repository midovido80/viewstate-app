import { useEffect, useRef, useState } from "react";
import { AppState, Image, Pressable, View } from "react-native";
import { Text } from "./AppText";
import { useI18n } from "@/contexts/I18nContext";
import { useRealAccount } from "@/contexts/RealAccountContext";
import {
  clearCirclePhotoCaches,
  readCirclePhoto,
} from "@/services/circlePhotos";

/** loads thumbnails only after opening, and full images only after selecting one. */
export function CirclePhotoGallery({
  circleId,
  propertyId,
}: {
  circleId: string;
  propertyId: string;
}) {
  const account = useRealAccount();
  const { language } = useI18n();
  const ar = language === "ar";
  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [image, setImage] = useState<string>();
  const [opened, setOpened] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const generation = useRef(0);
  const identity = `${account?.profile.user_id}:${circleId}:${propertyId}`;
  const [loadedIdentity, setLoadedIdentity] = useState(identity);
  useEffect(() => {
    clearCirclePhotoCaches();
    const reset = () => {
      generation.current++;
      clearCirclePhotoCaches();
      setImage(undefined);
      setThumbnails([]);
      setOpened(false);
      setBusy(false);
      setEmpty(false);
      setError(false);
    };
    reset();
    setLoadedIdentity(identity);
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") reset();
    });
    return () => {
      generation.current++;
      clearCirclePhotoCaches();
      listener.remove();
    };
  }, [identity]);
  async function load(index?: number) {
    if (!account || AppState.currentState === "background") return;
    const run = ++generation.current;
    setBusy(true);
    setEmpty(false);
    setError(false);
    setImage(undefined);
    try {
      if (index === undefined) {
        setThumbnails([]);
        const first = await readCirclePhoto(
          account.request,
          circleId,
          propertyId,
          0,
          "thumbnail",
        );
        account.assertActive();
        if (generation.current !== run) return;
        setOpened(true);
        setThumbnails([first.uri]);
        for (let i = 1; i < first.count; i++) {
          const next = await readCirclePhoto(
            account.request,
            circleId,
            propertyId,
            i,
            "thumbnail",
          );
          account.assertActive();
          if (generation.current !== run) return;
          setThumbnails((current) => [...current, next.uri]);
        }
      } else {
        const photo = await readCirclePhoto(
          account.request,
          circleId,
          propertyId,
          index,
          "image",
        );
        account.assertActive();
        if (generation.current === run) setImage(photo.uri);
      }
    } catch (failure) {
      if (generation.current === run) {
        clearCirclePhotoCaches();
        setImage(undefined);
        setThumbnails([]);
        setOpened(false);
        const noPhotos =
          failure instanceof Error && failure.message === "CIRCLE_PHOTO_EMPTY";
        setEmpty(noPhotos);
        setError(!noPhotos);
      }
    } finally {
      if (generation.current === run) setBusy(false);
    }
  }
  if (loadedIdentity !== identity) return null;
  return (
    <View style={{ gap: 8 }} testID="circle-photo-gallery">
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void load()}
        style={{ minHeight: 48, justifyContent: "center" }}
        testID="circle-photos-open"
      >
        <Text>
          {busy
            ? ar
              ? "تحميل الصور…"
              : "Loading photos…"
            : opened
              ? ar
                ? "تحديث الصور"
                : "Refresh photos"
              : ar
                ? "عرض صور العقار"
                : "View property photos"}
        </Text>
      </Pressable>
      {empty && (
        <Text testID="circle-photos-empty">
          {ar
            ? "لا توجد صور مشاركة لهذا العقار."
            : "No photos have been shared for this property."}
        </Text>
      )}
      {error && (
        <Text accessibilityRole="alert">
          {ar
            ? "تعذّر تحميل الصور. أعد المحاولة."
            : "Could not load photos. Please retry."}
        </Text>
      )}
      <View
        style={{
          flexDirection: ar ? "row-reverse" : "row",
          flexWrap: "wrap",
          gap: 6,
        }}
      >
        {thumbnails.map((uri, index) => (
          <Pressable
            key={index}
            accessibilityRole="button"
            accessibilityLabel={
              ar ? `فتح الصورة ${index + 1}` : `Open photo ${index + 1}`
            }
            disabled={busy}
            onPress={() => void load(index)}
            testID={`circle-photo-${index + 1}`}
          >
            <Image
              source={{ uri }}
              style={{ width: 64, height: 64, borderRadius: 8 }}
            />
          </Pressable>
        ))}
      </View>
      {image && (
        <Image
          source={{ uri: image }}
          accessibilityLabel={ar ? "صورة العقار" : "Property photo"}
          style={{ height: 240, width: "100%", borderRadius: 12 }}
          resizeMode="contain"
          testID="circle-photo-full"
        />
      )}
    </View>
  );
}
