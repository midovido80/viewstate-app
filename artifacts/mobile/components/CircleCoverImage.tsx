import { useEffect, useState } from "react";
import { AppState, Image, View } from "react-native";
import { Text } from "./AppText";
import { useRealAccount } from "@/contexts/RealAccountContext";
import { readCircleCover } from "@/services/circleCover";
export function CircleCoverImage({
  circleId,
  propertyId,
}: {
  circleId: string;
  propertyId: string;
}) {
  const account = useRealAccount(),
    [image, setImage] = useState<{ key: string; uri: string }>(),
    [failed, setFailed] = useState(false);
  const key = `${account?.profile.user_id}:${circleId}:${propertyId}`;
  const uri = image?.key === key ? image.uri : undefined;
  useEffect(() => {
    let live = true;
    setImage(undefined);
    setFailed(false);
    if (!account) return;
    const load = () => {
      setImage(undefined);
      void readCircleCover(account.request, circleId, propertyId)
        .then((v) => {
          account.assertActive();
          if (live) {
            setImage(v ? { key, uri: v } : undefined);
            setFailed(false);
          }
        })
        .catch(() => {
          if (live) {
            setImage(undefined);
            setFailed(true);
          }
        });
    };
    load();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
      else setImage(undefined);
    });
    return () => {
      live = false;
      listener.remove();
    };
  }, [account?.profile.user_id, circleId, propertyId]);
  if (failed) return <Text>تعذّر تحميل صورة الغلاف · Cover unavailable</Text>;
  return uri ? (
    <View>
      <Image
        source={{ uri }}
        style={{ height: 200, borderRadius: 14 }}
        resizeMode="cover"
        accessibilityLabel="صورة غلاف العقار · Property cover"
      />
    </View>
  ) : null;
}
