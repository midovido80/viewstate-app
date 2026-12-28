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
  const [busy, setBusy] = useState(true);
  const [approved, setApproved] = useState(false);
  const [error, setError] = useState(false);
  const [progress, setProgress] = useState("");
  const [retry, setRetry] = useState(0);
  const callbacks = useRef({ onChange, onBusy });
  callbacks.current = { onChange, onBusy };
  const propertyRef = useRef(property);
  propertyRef.current = property;
  const sourceKey = JSON.stringify([
    property.core.id,
    property.attachments
      ?.filter((a) => a.kind === "image")
      .map((a) => [a.id, a.managedUri, a.order]),
  ]);
  useEffect(() => {
    let live = true;
    setPhotos([]);
    setApproved(false);
    setError(false);
    setBusy(true);
    setProgress("");
    callbacks.current.onChange([]);
    callbacks.current.onBusy(true);
    void prepareCirclePhotos(
      propertyRef.current,
      media,
      () => {
        if (!live) throw Error("CANCELLED");
      },
      (done, total) => {
        if (live) setProgress(done + " / " + total);
      },
    )
      .then((result) => {
        if (live) setPhotos(result);
      })
      .catch(() => {
        if (live) setError(true);
      })
      .finally(() => {
        if (live) {
          setBusy(false);
          callbacks.current.onBusy(false);
        }
      });
    return () => {
      live = false;
      callbacks.current.onChange([]);
      callbacks.current.onBusy(false);
    };
  }, [sourceKey, media, retry]);

  return (
    <View style={{ gap: 10 }} testID="circle-photo-picker">
      <Text>
        {ar
          ? "نجهّز أصغر 5 صور ونضغط نسخًا منها تلقائيًا، دون الفيديوهات. راجع الصور قبل الموافقة؛ قد تكشف بيانات المالك أو العنوان. لن تُرفع الصور دون موافقتك."
          : "We automatically prepare compressed copies of the five smallest images, excluding videos. Review them for owner or address details. Photos upload only after your approval."}
      </Text>
      {busy && (
        <Text accessibilityRole="progressbar" testID="circle-photos-preparing">
          {ar
            ? "تجهيز الصور تلقائيًا " + progress
            : "Preparing photos automatically " + progress}
        </Text>
      )}
      {!busy && !error && photos.length === 0 && (
        <Text testID="circle-photos-source-empty">
          {ar
            ? "لا توجد صور في ملف العقار. يمكنك مشاركة المواصفات دون صور."
            : "This property has no images. You can share its facts without photos."}
        </Text>
      )}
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
        <View>
          <Text accessibilityRole="alert">
            {ar
              ? "تعذّر تجهيز الصور. أعد المحاولة أو شارك المواصفات دون صور."
              : "Could not prepare photos. Retry or share facts without photos."}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => setRetry((value) => value + 1)}
            testID="circle-photos-retry"
            style={{ minHeight: 48, justifyContent: "center" }}
          >
            <Text>{ar ? "إعادة المحاولة" : "Retry"}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
