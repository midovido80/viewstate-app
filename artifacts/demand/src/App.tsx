import { Tajawal_400Regular, Tajawal_500Medium, Tajawal_700Bold, useFonts } from "@expo-google-fonts/tajawal";
import type { DemandResponse } from "@workspace/demand";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Platform, Pressable, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { CONFIGURED, DEMO, requests } from "./device";
import type { Draft, SavedRequest } from "./requests";
import { Home } from "./screens/Home";
import { RequestForm } from "./screens/RequestForm";
import { RequestView } from "./screens/RequestView";
import { theme } from "./theme";
import { Text } from "./ui";

void SplashScreen.preventAutoHideAsync();
const demo = DEMO
  ? {
      Team: (require("./demo/Team") as typeof import("./demo/Team")).DemoTeam,
      subscribe: (require("./demo/server") as typeof import("./demo/server")).subscribeDemo,
    }
  : null;

type Screen = { name: "home" } | { name: "form" } | { name: "request"; id: string; justSent?: boolean };

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ Tajawal_400Regular, Tajawal_500Medium, Tajawal_700Bold });
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [items, setItems] = useState<SavedRequest[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [team, setTeam] = useState(false);

  const refresh = useCallback(async (visible: boolean) => {
    if (visible) setRefreshing(true);
    try {
      const result = await requests.refreshOpen();
      setItems(result.items);
      setFailed(result.failed);
    } catch {
      setFailed(true);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([requests.list(), requests.loadDraft()])
      .then(([saved, savedDraft]) => {
        setItems(saved);
        setDraft(savedDraft);
      })
      .catch(() => undefined)
      .finally(() => {
        setReady(true);
        void refresh(false);
      });
    const state = AppState.addEventListener("change", (value) => {
      if (value === "active") void refresh(false);
    });
    const stop = demo?.subscribe(() => void refresh(false));
    return () => {
      state.remove();
      stop?.();
    };
  }, [refresh]);

  const shown = ready && (fontsLoaded || Boolean(fontError));
  useEffect(() => {
    if (shown) void SplashScreen.hideAsync().catch(() => undefined);
  }, [shown]);

  const open = (next: Screen) => {
    // One history entry lets the phone's back button return home on the web.
    if (Platform.OS === "web" && screen.name === "home" && next.name !== "home")
      try {
        window.history.pushState(null, "");
      } catch {}
    setScreen(next);
  };
  const leave = useCallback(() => setScreen({ name: "home" }), []);
  const goHome = () => {
    if (Platform.OS === "web" && !DEMO) window.history.back();
    else leave();
  };
  const back = useRef<() => boolean>(() => false);
  const changeDraft = (next: Draft) => {
    setDraft(next);
    void requests.saveDraft(next).catch(() => undefined);
  };
  back.current = () => {
    if (screen.name === "home") return false;
    if (screen.name === "form" && draft && draft.step > 0) changeDraft({ ...draft, step: draft.step - 1 });
    else leave();
    return true;
  };
  useEffect(() => {
    if (Platform.OS === "web") {
      window.addEventListener("popstate", leave);
      return () => window.removeEventListener("popstate", leave);
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => back.current());
    return () => subscription.remove();
  }, [leave]);

  // Seeing the open request is what marks its reply as read.
  const current = screen.name === "request" ? items.find((item) => item.id === screen.id) : undefined;
  const unread = current && current.status.updated_at !== current.seenAt ? current.id : undefined;
  useEffect(() => {
    if (unread && !team) void requests.markSeen(unread).then(setItems).catch(() => undefined);
  }, [unread, team]);

  if (!shown) return null;
  const start = async () => {
    changeDraft(await requests.newDraft());
    open({ name: "form" });
  };
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.color.background, direction: "rtl" }}>
        <View style={{ flex: 1, width: "100%", maxWidth: 560, alignSelf: "center" }}>
          {demo ? <DemoSwitch team={team} onChange={setTeam} /> : null}
          {!CONFIGURED ? (
            <View style={{ padding: 24 }}>
              <Text variant="title">التطبيق غير موصول بالسيرفر</Text>
              <Text>أضف إعدادات الاتصال الموضحة في ملف ‎.env.example ثم أعد البناء.</Text>
            </View>
          ) : team && demo ? (
            <demo.Team />
          ) : screen.name === "form" && draft ? (
            <RequestForm
              draft={draft}
              onChange={changeDraft}
              onLeave={goHome}
              onSend={async () => {
                const saved = await requests.send(draft);
                setItems(await requests.list());
                setDraft(null);
                setScreen({ name: "request", id: saved.id, justSent: true });
              }}
            />
          ) : current && screen.name === "request" ? (
            <RequestView
              item={current}
              justSent={Boolean(screen.justSent)}
              refreshing={refreshing}
              failed={failed}
              onBack={goHome}
              onRefresh={() => void refresh(true)}
              onRespond={async (reply: string, response: DemandResponse) => setItems(await requests.respond(current.id, reply, response))}
              onCancel={async () => setItems(await requests.cancel(current.id))}
            />
          ) : (
            <Home
              items={items}
              draft={draft}
              refreshing={refreshing}
              failed={failed}
              onRefresh={() => void refresh(true)}
              onNew={() => void start()}
              onContinue={() => open({ name: "form" })}
              onOpen={(id) => open({ name: "request", id })}
            />
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function DemoSwitch({ team, onChange }: { team: boolean; onChange: (team: boolean) => void }) {
  return (
    <View style={{ backgroundColor: theme.color.text, padding: 8, flexDirection: "row", gap: 8, alignItems: "center" }}>
      <Text variant="caption" color="#FFFFFF" style={{ paddingHorizontal: 6 }}>تجربة</Text>
      {([[false, "شاشة الزبون"], [true, "فريق فيو ستيت"]] as const).map(([value, label]) => (
        <Pressable
          key={label}
          testID={value ? "demo-team" : "demo-customer"}
          accessibilityRole="tab"
          accessibilityState={{ selected: team === value }}
          onPress={() => onChange(value)}
          style={{ flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: team === value ? "#FFFFFF" : "transparent" }}
        >
          <Text variant="label" color={team === value ? theme.color.text : "#FFFFFF"} style={{ textAlign: "center" }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
