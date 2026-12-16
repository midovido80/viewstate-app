import { useEffect, useRef, useState } from "react";
import { Image, Platform, Pressable, View } from "react-native";
import type { Property } from "@workspace/property-domain";
import { Text } from "./AppText";
import { useI18n } from "@/contexts/I18nContext";
import { useUserData } from "@/contexts/UserDataContext";
import type { PreparedCircleCover } from "@/services/circleCover";
export function CircleCoverPicker({
  property,
  onChange,
  disabled,
}: {
  property: Property;
  onChange: (cover: PreparedCircleCover | undefined) => void;
  disabled?: boolean;
}) {
  const { language } = useI18n(),
    { media } = useUserData(),
    ar = language === "ar";
  const [chosen, setChosen] = useState(""),
    [prepared, setPrepared] = useState<PreparedCircleCover>(),
    [approved, setApproved] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const callback = useRef(onChange);
  callback.current = onChange;
  const images = property.attachments?.filter((a) => a.kind === "image") ?? [];
  useEffect(() => {
    let live = true;
    setPrepared(undefined);
    setApproved(false);
    callback.current(undefined);
    setError("");
    if (!chosen) return;
    setBusy(true);
    let objectUrl: string | undefined;
    let generatedUri: string | undefined;
    const cleanup = () => {
      if (generatedUri && Platform.OS !== "web") {
        const uri = generatedUri;
        generatedUri = undefined;
        void import("expo-file-system").then(({ File }) => {
          try {
            new File(uri).delete();
          } catch {}
        });
      }
    };
    void (async () => {
      const source = images.find((a) => a.id === chosen);
      if (!source) throw Error("MISSING");
      let uri = source.managedUri;
      if (Platform.OS === "web") {
        const blob = await media
          .createIndexedDbWebAttachmentBlobStore()
          .get(uri);
        if (!blob) throw Error("MISSING");
        objectUrl = URL.createObjectURL(blob);
        uri = objectUrl;
      } else media.access?.assertUri(uri);
      const manip = await import("expo-image-manipulator");
      const image = await manip.manipulateAsync(
        uri,
        [{ resize: { width: 1280 } }],
        { format: manip.SaveFormat.JPEG, compress: 0.65 },
      );
      generatedUri = image.uri;
      let bytes: ArrayBuffer;
      if (Platform.OS === "web")
        bytes = await (await fetch(image.uri)).arrayBuffer();
      else {
        const { File } = await import("expo-file-system");
        bytes = await new File(image.uri).arrayBuffer();
      }
      if (bytes.byteLength > 2097152) throw Error("SIZE");
      const crypto = await import("expo-crypto");
      const hash = Array.from(
        new Uint8Array(
          await crypto.digest(crypto.CryptoDigestAlgorithm.SHA256, bytes),
        ),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      media.access?.assertActive();
      if (live)
        setPrepared({
          uri: image.uri,
          bytes,
          hash,
          attachmentId: source.id,
          sourceUri: source.managedUri,
        });
    })()
      .catch(() => {
        if (live)
          setError(
            ar
              ? "تعذّر تجهيز الصورة. يمكنك نشر المواصفات دون صورة."
              : "Could not prepare cover. You can publish facts without a photo.",
          );
      })
      .finally(() => {
        if (live) setBusy(false);
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        if (!live) cleanup();
      });
    return () => {
      live = false;
      cleanup();
    };
  }, [chosen, property.core.id, media]);
  return (
    <View
      style={{
        gap: 10,
        padding: 12,
        borderWidth: 1,
        borderColor: "#ccd9d5",
        borderRadius: 14,
      }}
    >
      <Text style={{ fontWeight: "bold" }}>
        {ar ? "صورة غلاف اختيارية للدائرة" : "Optional circle cover photo"}
      </Text>
      <Text>
        {ar
          ? "بدون صورة افتراضيًا. اختر صورة وراجعها؛ لا تشارك صورة تكشف عنوانًا دقيقًا أو بيانات المالك."
          : "No photo by default. Review your choice; avoid exact addresses or owner details in the image."}
      </Text>
      {images.map((image, index) => (
        <Pressable
          key={image.id}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityState={{ selected: chosen === image.id }}
          onPress={() => setChosen(image.id)}
          style={{
            minHeight: 44,
            padding: 10,
            backgroundColor: chosen === image.id ? "#d7efe5" : "#f3f5f3",
            borderRadius: 10,
          }}
        >
          <Text>
            {ar ? `اختيار الصورة ${index + 1}` : `Choose photo ${index + 1}`}
          </Text>
        </Pressable>
      ))}
      {busy && (
        <Text>
          {ar
            ? "تجهيز نسخة مصغرة دون بيانات موقع الصورة…"
            : "Preparing a resized copy without photo location metadata…"}
        </Text>
      )}
      {prepared && (
        <Image
          accessibilityLabel={ar ? "معاينة صورة الغلاف" : "Cover preview"}
          source={{ uri: prepared.uri }}
          style={{ height: 180, borderRadius: 12 }}
          resizeMode="contain"
        />
      )}
      <Pressable
        disabled={disabled || !prepared || busy}
        accessibilityRole="checkbox"
        accessibilityState={{
          checked: approved,
          disabled: disabled || !prepared || busy,
        }}
        onPress={() => {
          const next = !approved;
          setApproved(next);
          onChange(next ? prepared : undefined);
        }}
        style={{
          minHeight: 48,
          padding: 10,
          borderWidth: 1,
          borderColor: "#76998a",
          borderRadius: 10,
        }}
      >
        <Text>
          {approved ? "☑ " : "☐ "}
          {ar
            ? "أوافق على نشر هذه الصورة لأعضاء الدائرة المختارة"
            : "I approve sharing this photo with the selected circle members"}
        </Text>
      </Pressable>
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
    </View>
  );
}
