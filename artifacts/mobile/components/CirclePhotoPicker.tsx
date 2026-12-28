import { useEffect, useRef, useState } from "react";
import { Image, Pressable, View } from "react-native";
import type { Property } from "@workspace/property-domain";
import { Text } from "./AppText";
import { useI18n } from "@/contexts/I18nContext";
import { useUserData } from "@/contexts/UserDataContext";
import { prepareCirclePhotos } from "@/services/circlePhotoPreparation";
import type { PreparedCirclePhoto } from "@/services/circlePhotos";

/** optional automatic selection, with review before any network upload. */
export function CirclePhotoPicker({
  property,
  onChange,
  onBusy,
  disabled,
}: {
  property: Property;
  onChange: (photos: PreparedCirclePhoto[]) => void;
  onBusy: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const { language } = useI18n();
  const { media } = useUserData();
  const ar = language === "ar";
  const [photos, setPhotos] = useState<PreparedCirclePhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [approved, setApproved] = useState(false);
  const [error, setError] = useState(false);
  const [progress, setProgress] = useState("");
  const generation = useRef(0);
  const callbacks = useRef({ onChange, onBusy });
  callbacks.current = { onChange, onBusy };
  useEffect(() => {
    generation.current++;
    setPhotos([]);
    setApproved(false);
    setBusy(false);
    setError(false);
    callbacks.current.onChange([]);
    callbacks.current.onBusy(false);
    return () => {
      generation.current++;
      callbacks.current.onChange([]);
      callbacks.current.onBusy(false);
    };
  }, [property.core.id, media]);
  const count = Math.min(
    5,
    property.attachments?.filter((a) => a.kind === "image").length ?? 0,
  );
  async function prepare() {
    const run = ++generation.current;
    setBusy(true);
    onBusy(true);
    onChange([]);
    setApproved(false);
    setPhotos([]);
    setError(false);
    try {
      const result = await prepareCirclePhotos(
        property,
        media,
        () => {
          if (generation.current !== run) throw Error("CANCELLED");
        },
        (done, total) => setProgress(`${done} / ${total}`),
      );
      if (run === generation.current) setPhotos(result);
    } catch {
      if (run === generation.current) setError(true);
    } finally {
      if (run === generation.current) {
        setBusy(false);
        onBusy(false);
      }
    }
  }
  return (
    <View style={{ gap: 10 }} testID="circle-photo-picker">
      <Text>
        {ar
          ? "مشاركة الصور اختيارية. نختار أصغر 5 صور تلقائيًا ونضغط نسخًا منها، دون الفيديوهات. راجع الصور قبل الموافقة؛ قد تكشف بيانات المالك أو العنوان."
          : "Photos are optional. We select the five smallest images and compress copies, excluding videos. Review them for owner or address details before approval."}
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={disabled || busy || count === 0}
        onPress={() => void prepare()}
        testID="circle-photos-prepare"
        style={{ minHeight: 48, justifyContent: "center" }}
      >
        <Text>
          {busy
            ? ar
              ? `تجهيز الصور ${progress}`
              : `Preparing photos ${progress}`
            : ar
              ? `تجهيز ${count} صور تلقائيًا`
              : `Prepare ${count} photos automatically`}
        </Text>
      </Pressable>
      <View
        style={{
          flexDirection: ar ? "row-reverse" : "row",
          flexWrap: "wrap",
          gap: 6,
        }}
      >
        {photos.map((photo, index) => (
          <Image
            key={photo.attachmentId}
            source={{ uri: photo.preview }}
            accessibilityLabel={
              ar
                ? `الصورة المختارة ${index + 1}`
                : `Selected photo ${index + 1}`
            }
            style={{ width: 84, height: 84, borderRadius: 8 }}
          />
        ))}
      </View>
      {photos.length > 0 && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{
            checked: approved,
            disabled: Boolean(disabled || busy),
          }}
          disabled={disabled || busy}
          onPress={() => {
            setApproved(!approved);
            onChange(approved ? [] : photos);
          }}
          testID="circle-photos-approve"
          style={{ minHeight: 48, justifyContent: "center" }}
        >
          <Text>
            {approved ? "☑ " : "☐ "}
            {ar
              ? `أوافق على مشاركة هذه الصور (${photos.length}) مع أعضاء الدائرة المختارة`
              : `I approve sharing these ${photos.length} photos with the selected circle members`}
          </Text>
        </Pressable>
      )}
      {error && (
        <Text accessibilityRole="alert">
          {ar
            ? "تعذّر تجهيز الصور. أعد المحاولة أو شارك المواصفات دون صور."
            : "Could not prepare photos. Retry or share facts without photos."}
        </Text>
      )}
    </View>
  );
}
