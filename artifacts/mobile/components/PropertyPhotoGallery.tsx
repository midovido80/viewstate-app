import { useEffect, useMemo, useRef, useState } from "react";
import {
  ScrollView,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { Text } from "./AppText";
import { useAppMotion } from "@/hooks/useAppMotion";
import {
  adjacentPhotoId,
  photoIndex,
  photoPageIndex,
} from "@/services/photoGallery";

export interface GalleryPhoto {
  id: string;
  uri?: string;
  name: string;
}
type Props = {
  photos: readonly GalleryPhoto[];
  language: string;
  fontFamily: string;
  expandLabel: string;
  error?: string;
  backgroundColor: string;
};

/** Each expand button belongs to its own image; no interpretation of RTL scroll offsets. */
export function PropertyPhotoGallery(props: Props) {
  const { photos, language, fontFamily, expandLabel, error, backgroundColor } =
    props;
  const ar = language === "ar";
  const [width, setWidth] = useState(0);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const compact = useRef<ScrollView>(null);
  const [compactIndex, setCompactIndex] = useState(0);
  const closeTarget = useRef<string | null>(null);
  const expandButtons = useRef(new Map<string, View>());
  const close = (lastId: string) => {
    closeTarget.current = lastId;
    setOpenedId(null);
  };
  useEffect(() => {
    if (openedId !== null || !closeTarget.current) return;
    // Wait for Modal's focus restoration before returning to the last viewed page.
    // Otherwise the browser focuses the old expand button and scrolls back to it.
    const frame = requestAnimationFrame(() => {
      const id = closeTarget.current;
      closeTarget.current = null;
      const index = photoIndex(photos, id);
      if (index < 0) return;
      if (id) expandButtons.current.get(id)?.focus();
      setCompactIndex(index);
      compact.current?.scrollTo({ x: index * width, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [openedId, photos, width]);
  return (
    <>
      <View
        style={{
          height: 240,
          borderRadius: 19,
          overflow: "hidden",
          backgroundColor,
          direction: "ltr",
        }}
        onLayout={(e) => {
          if (e.nativeEvent.layout.width !== width) {
            setCompactIndex(0);
            setWidth(e.nativeEvent.layout.width);
          }
        }}
      >
        {width > 0 && (
          <ScrollView
            ref={compact}
            key={width}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            style={{ direction: "ltr" }}
            contentContainerStyle={{ direction: "ltr", flexDirection: "row" }}
            scrollEventThrottle={16}
            onScroll={(e) =>
              setCompactIndex(
                photoPageIndex(
                  e.nativeEvent.contentOffset.x,
                  width,
                  photos.length,
                ),
              )
            }
            testID="property-gallery-pager"
          >
            {photos.map((item, index) => (
              <View key={item.id} style={{ width, height: 240 }}>
                {Math.abs(index - compactIndex) <= 1 && (
                  <Photo
                    photo={item}
                    width={width}
                    height={240}
                    fit="cover"
                    error={error}
                    ar={ar}
                    fontFamily={fontFamily}
                  />
                )}
                <View pointerEvents="none" style={styles.counter}>
                  <Text
                    testID="property-gallery-counter"
                    style={[styles.white, { fontFamily }]}
                  >
                    {index + 1} / {photos.length}
                  </Text>
                </View>
                <Pressable
                  ref={(node) => {
                    if (node) expandButtons.current.set(item.id, node);
                    else expandButtons.current.delete(item.id);
                  }}
                  onPress={() => setOpenedId(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={expandLabel}
                  testID={"property-gallery-expand-" + item.id}
                  style={styles.expand}
                >
                  <Feather name="maximize" size={22} color="#fff" />
                </Pressable>
              </View>
            ))}
          </ScrollView>
        )}
      </View>
      {photoIndex(photos, openedId) >= 0 && openedId && (
        <FullScreenPhotos
          key={openedId}
          {...props}
          initialId={openedId}
          onClose={close}
        />
      )}
    </>
  );
}

function Photo({
  photo,
  width,
  height,
  fit,
  error,
  ar,
  fontFamily,
}: {
  photo: GalleryPhoto;
  width: number;
  height: number;
  fit: "cover" | "contain";
  error?: string;
  ar: boolean;
  fontFamily: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photo.uri]);
  return photo.uri && !failed ? (
    <Image
      source={{ uri: photo.uri }}
      resizeMode={fit}
      style={{ width, height }}
      accessibilityLabel={photo.name}
      testID={`gallery-photo-${photo.id}`}
      onError={() => setFailed(true)}
    />
  ) : (
    <View
      style={{
        width,
        height,
        justifyContent: "center",
        alignItems: "center",
        padding: 24,
      }}
    >
      <Text
        testID={
          failed || error ? "property-gallery-resolution-error" : undefined
        }
        style={[
          styles.white,
          {
            fontFamily,
            textAlign: "center",
            color: fit === "cover" ? "#40575b" : "#fff",
          },
        ]}
        accessibilityRole={failed || error ? "alert" : undefined}
      >
        {failed
          ? ar
            ? "تعذر عرض الصورة؛ يمكنك الانتقال لباقي الصور."
            : "Could not display this photo. You can still browse the others."
          : error || (ar ? "جارٍ تحميل الصورة…" : "Loading photo…")}
      </Text>
    </View>
  );
}

function FullScreenPhotos({
  photos,
  initialId,
  language,
  fontFamily,
  error,
  onClose,
}: Props & {
  initialId: string;
  onClose: (lastId: string) => void;
}) {
  const ar = language === "ar";
  const insets = useSafeAreaInsets();
  const animated = useAppMotion();
  const pager = useRef<ScrollView>(null);
  const positioned = useRef(false);
  const [selectedId, setSelectedId] = useState(initialId);
  const selectedRef = useRef(initialId);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const initialOffset = useMemo(
    () => ({
      x: Math.max(0, photoIndex(photos, selectedRef.current)) * viewport.width,
      y: 0,
    }),
    [viewport.width, viewport.height],
  );
  const move = (step: -1 | 1) => {
    const next = adjacentPhotoId(photos, selectedRef.current, step);
    if (!next) return;
    selectedRef.current = next;
    setSelectedId(next);
    pager.current?.scrollTo({
      x: photoIndex(photos, next) * viewport.width,
      animated,
    });
  };
  const index = photoIndex(photos, selectedId);
  useEffect(() => {
    if (index < 0) onClose(selectedRef.current);
  }, [index, onClose]);
  return (
    <Modal
      visible
      animationType="none"
      presentationStyle="fullScreen"
      onRequestClose={() => onClose(selectedRef.current)}
    >
      <View
        accessibilityViewIsModal
        style={{
          flex: 1,
          backgroundColor: "#080d0e",
          direction: "ltr",
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}
        testID="property-photo-viewer"
      >
        <View style={styles.toolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "إغلاق عرض الصور" : "Close photo viewer"}
            testID="property-photo-close"
            onPress={() => onClose(selectedRef.current)}
            style={styles.action}
          >
            <Feather name="x" size={25} color="#fff" />
          </Pressable>
          <Text
            style={[styles.white, { fontFamily }]}
            testID="property-photo-counter"
            accessibilityLiveRegion="polite"
          >
            {index + 1} / {photos.length}
          </Text>
        </View>
        <View
          style={{ flex: 1 }}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (width !== viewport.width || height !== viewport.height) {
              positioned.current = false;
              setViewport({ width, height });
            }
          }}
        >
          {viewport.width > 0 && viewport.height > 0 && (
            <ScrollView
              ref={pager}
              key={viewport.width + ":" + viewport.height}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              contentOffset={initialOffset}
              style={{ direction: "ltr" }}
              contentContainerStyle={{ direction: "ltr", flexDirection: "row" }}
              onContentSizeChange={() => {
                if (!positioned.current) {
                  pager.current?.scrollTo({
                    ...initialOffset,
                    animated: false,
                  });
                  positioned.current = true;
                }
              }}
              scrollEventThrottle={16}
              onScroll={(event) => {
                if (!positioned.current) return;
                const current =
                  photos[
                    photoPageIndex(
                      event.nativeEvent.contentOffset.x,
                      viewport.width,
                      photos.length,
                    )
                  ];
                if (current) {
                  selectedRef.current = current.id;
                  setSelectedId(current.id);
                }
              }}
              testID="property-photo-fullscreen-pager"
            >
              {photos.map((item, i) => (
                <View
                  key={item.id}
                  style={{ width: viewport.width, height: viewport.height }}
                >
                  {Math.abs(i - index) <= 1 && (
                    <Photo
                      photo={item}
                      {...viewport}
                      fit="contain"
                      error={error}
                      ar={ar}
                      fontFamily={fontFamily}
                    />
                  )}
                </View>
              ))}
            </ScrollView>
          )}
        </View>
        <View style={styles.toolbar}>
          <Pressable
            style={styles.action}
            accessibilityRole="button"
            accessibilityLabel={ar ? "الصورة السابقة" : "Previous photo"}
            disabled={index <= 0}
            testID="property-photo-previous"
            onPress={() => move(-1)}
          >
            <Feather
              name="chevron-left"
              size={28}
              color={index <= 0 ? "#607073" : "#fff"}
            />
          </Pressable>
          <Text
            style={[styles.white, { fontFamily, flex: 1, textAlign: "center" }]}
          >
            {ar
              ? "اسحب يمينًا أو يسارًا لعرض الصور"
              : "Swipe left or right to browse photos"}
          </Text>
          <Pressable
            style={styles.action}
            accessibilityRole="button"
            accessibilityLabel={ar ? "الصورة التالية" : "Next photo"}
            disabled={index < 0 || index >= photos.length - 1}
            testID="property-photo-next"
            onPress={() => move(1)}
          >
            <Feather
              name="chevron-right"
              size={28}
              color={index >= photos.length - 1 ? "#607073" : "#fff"}
            />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  white: { color: "#fff", fontSize: 13 },
  toolbar: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    gap: 4,
  },
  action: {
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  counter: {
    position: "absolute",
    bottom: 16,
    left: 16,
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
  },
  expand: {
    position: "absolute",
    bottom: 8,
    right: 8,
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.65)",
    borderRadius: 24,
  },
});
