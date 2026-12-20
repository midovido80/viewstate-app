import { importReceivedPackage } from "@/services/nativePackageDelivery";
import { receiveImportDelivery } from "@/services/receiveImportDelivery";
import { drainIncomingDeliveries } from "@/services/drainIncomingDeliveries";
import { Text } from "@/components/AppText";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Feather } from "@expo/vector-icons";
import { AppState, Pressable, View } from "react-native";
import * as FileSystem from "expo-file-system";
import { usePathname, useRouter } from "expo-router";
import {
  isRequirementEditorPath,
  isCircleWorkspacePath,
} from "@/services/screenInsets";
import { isNotificationScreen } from "@/services/notificationFeed";
import { useUserData } from "@/contexts/UserDataContext";
import { useI18n } from "@/contexts/I18nContext";
import {
  createImportInbox,
  parseNativeDelivery,
  type ImportEntry,
} from "@/services/importInbox";
import { incomingImportNative } from "@/services/incomingImportNative";
import { nextDesign as n } from "@/constants/nextDesign";

/** Mounted only inside the active account gate. No automatic navigation over an open form. */
export function IncomingImportBanner() {
  const { storage, media } = useUserData(),
    router = useRouter(),
    { language, fonts } = useI18n();
  const [progress, setProgress] = useState<{
    name: string;
    bytes: number;
  } | null>(null);
  const owner = media.access?.cacheDirectory ?? "legacy";
  useEffect(() => {
    incomingImportNative?.setActiveOwner?.(owner);
    return () => incomingImportNative?.releaseOwner?.(owner);
  }, [owner]);
  useEffect(() => {
    const listener = incomingImportNative?.addListener(
      "incomingProgress",
      (event) => {
        if (typeof event.name === "string" && typeof event.bytes === "number")
          setProgress({ name: event.name, bytes: event.bytes });
      },
    );
    return () => listener?.remove();
  }, []);
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const routed = useRef(new Set<string>());
  const [latestId, setLatestId] = useState<string>();
  const inbox = useMemo(() => createImportInbox(storage), [storage]);
  const [count, setCount] = useState(0),
    [error, setError] = useState(false);
  const drain = useRef(false);
  const [canDismiss, setCanDismiss] = useState(false);
  const running = useRef(false),
    active = useRef(true);
  const read = useCallback(async () => {
    const entries = await inbox.read();
    if (active.current)
      setLatestId(
        [...entries]
          .reverse()
          .find(
            (e) =>
              !e.personDraft &&
              e.status !== "transferred" &&
              !e.mergedInto &&
              !e.splitIds?.length,
          )?.id,
      );
    if (active.current)
      setCount(
        entries.filter(
          (e) =>
            e.status !== "transferred" && !e.splitIds?.length && !e.mergedInto,
        ).length,
      );
  }, [inbox]);
  const receive = useCallback(
    async function receivePending(): Promise<void> {
      if (!incomingImportNative) return;
      const receiver = incomingImportNative;
      if (running.current) {
        drain.current = true;
        return;
      }
      running.current = true;
      try {
        const deliveries = await receiver.pending(
          media.access?.cacheDirectory ?? "legacy",
        );
        const failed = await drainIncomingDeliveries(
          deliveries,
          async (raw) => {
            if (!active.current) return;
            const delivery = parseNativeDelivery(JSON.parse(raw));
            if (await inbox.isCancelled(delivery.id)) {
              await receiver.acknowledge(delivery.id);
              return;
            }
            const existing = (await inbox.read()).find(
              (e) => e.id === delivery.id,
            );
            const result = await receiveImportDelivery(
              storage,
              media.createExpoFileStore(FileSystem),
              delivery,
              receiver.stageToOwner
                ? {
                    stage: (uri: string) =>
                      receiver.stageToOwner!(delivery.id, owner, uri),
                    importPackage: (uri: string) =>
                      importReceivedPackage(
                        storage,
                        media.access,
                        media.createExpoFileStore(FileSystem),
                        uri,
                      ),
                  }
                : undefined,
            );
            if (result.complete) await receiver.acknowledge(delivery.id);
            if (
              !result.ignored &&
              !existing &&
              active.current &&
              !routed.current.has(delivery.id) &&
              ["/", "/properties"].includes(pathRef.current)
            ) {
              routed.current.add(delivery.id);
              router.push(
                `/intake-link/${result.targetId ?? delivery.id}` as never,
              );
            }
          },
          () => active.current,
        );
        if (active.current) {
          setError(failed > 0);
          // Hiding the error never discards the failed native receipt.
          setCanDismiss(failed > 0);
        }
        await read();
      } catch {
        if (active.current) {
          setError(true);
          setCanDismiss(true);
        }
      } finally {
        if (active.current) setProgress(null);
        running.current = false;
        if (drain.current && active.current) {
          drain.current = false;
          void receivePending();
        }
      }
    },
    [inbox, media, read, owner],
  );
  useEffect(() => {
    active.current = true;
    void read().catch(() => setError(true));
    void receive();
    const unsubscribe = inbox.subscribe(() => {
      void read().catch(() => setError(true));
    });
    const share = incomingImportNative?.addListener("incomingShare", () => {
      void receive();
    });
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") void receive();
    });
    return () => {
      active.current = false;
      unsubscribe();
      share?.remove();
      app.remove();
    };
  }, [inbox, read, receive]);
  if (progress)
    return (
      <View style={{ backgroundColor: n.soft, padding: 10 }}>
        <Text
          accessibilityLiveRegion="polite"
          style={{
            fontFamily: fonts.regular,
            color: n.ink,
            textAlign: language === "ar" ? "right" : "left",
          }}
        >
          {language === "ar"
            ? "جارٍ استقبال المرفق في الخلفية…"
            : "Receiving attachment in the background…"}{" "}
          {progress.name} ({(progress.bytes / 1048576).toFixed(1)} MB)
        </Text>
      </View>
    );
  if (
    isNotificationScreen(pathname) ||
    isRequirementEditorPath(pathname) ||
    isCircleWorkspacePath(pathname) ||
    pathname === "/intake" ||
    pathname.startsWith("/intake-review/") ||
    pathname.startsWith("/intake-link/") ||
    (!count && !error)
  )
    return null;
  return (
    <View style={{ backgroundColor: n.soft, paddingHorizontal: 14, gap: 4 }}>
      <Pressable
        accessibilityRole="button"
        testID="incoming-import-review"
        onPress={() =>
          error
            ? void receive()
                .then(() => setError(false))
                .then(receive)
                .catch(() => setError(true))
            : router.push(
                (latestId ? `/intake-link/${latestId}` : "/intake") as never,
              )
        }
        style={{
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          direction: language === "ar" ? "rtl" : "ltr",
        }}
      >
        <Feather
          name={error ? "alert-circle" : "inbox"}
          size={18}
          color={n.navy}
        />
        <Text
          style={{
            color: n.navy,
            textAlign: language === "ar" ? "right" : "left",
            fontFamily: fonts.medium,
            flex: 1,
          }}
        >
          {error
            ? language === "ar"
              ? "تعذر استقبال المشاركة — اضغط لإعادة المحاولة"
              : "Could not receive share — tap to retry"
            : language === "ar"
              ? `راجع الوارد (${count})`
              : `${count} imports to review`}
        </Text>
        <Feather
          name={language === "ar" ? "chevron-left" : "chevron-right"}
          size={16}
          color={n.navy}
        />
      </Pressable>
      {error && canDismiss && incomingImportNative ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void incomingImportNative
              ?.dismissCurrent()
              .then(() => setError(false));
          }}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text style={{ color: n.red }}>
            {language === "ar"
              ? "تجاهل المشاركة التي تعذر استقبالها"
              : "Dismiss failed incoming share"}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
