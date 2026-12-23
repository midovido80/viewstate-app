import Animated from "react-native-reanimated";
import { useMatchPulse } from "../DiscoveryMotion";
import { Text } from "@/components/AppText";
import { AppUpdateAction } from "@/components/AppUpdateAction";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import type { Property } from "@workspace/property-domain";
import { useI18n } from "@/contexts/I18nContext";
import {
  pilot2Theme as theme,
  pilot2Typography,
} from "@/constants/pilot2Theme";
import { matchingTarget } from "@/services/matchingScope";
import type { HomeQuickAction } from "@/services/assistantHome";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { PropertyDraftCard } from "./PropertyDraftCard";

type Props = {
  ready: boolean;
  properties: readonly Property[];
  date: string;
  greeting: string;
  matches: number;
  matchStatus: "loading" | "ready" | "error";
  retryMatches: () => void;
  tasks: React.ReactNode;
  taskCount: number;
  todayTasks: React.ReactNode;
  completedTasks: React.ReactNode;
  todayCount: number;
  completedCount: number;
  onQuickAction: (action: HomeQuickAction) => void;
  openTasks: () => void;
  addTask: () => void;
  openCalendar: () => void;
  openRequests: () => void;
  notice?: React.ReactNode;
};
export function NextHomeCanvas({
  ready,
  properties,
  date,
  greeting,
  matches,
  matchStatus,
  retryMatches,
  tasks,
  taskCount,
  todayTasks,
  completedTasks,
  todayCount,
  completedCount,
  onQuickAction,
  openTasks,
  addTask,
  openCalendar,
  openRequests,
  notice,
}: Props) {
  const matchPulse = useMatchPulse(matches, matchStatus === "ready");
  const router = useRouter(),
    { language, fonts, isRTL } = useI18n();
  const [page, setPage] = useState<"home" | "today">("home");
  useFocusEffect(
    useCallback(() => {
      if (page !== "today") return;
      const listener = BackHandler.addEventListener("hardwareBackPress", () => {
        setPage("home");
        return true;
      });
      return () => listener.remove();
    }, [page]),
  );
  const ar = language === "ar",
    row = isRTL ? "row-reverse" : "row";
  const type = pilot2Typography(fonts);
  const text = {
    color: theme.color.text,
    textAlign: isRTL ? ("right" as const) : ("left" as const),
  };
  function action(
    label: string,
    icon: React.ComponentProps<typeof Feather>["name"],
    onPress: () => void,
    primary = false,
  ) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          s.action,
          { flexDirection: row },
          primary && s.primary,
          pressed && { opacity: 0.7 },
        ]}
      >
        <Feather
          name={icon}
          size={19}
          color={primary ? theme.color.onPrimary : theme.color.primary}
        />
        <Text
          style={[
            type.label,
            { color: primary ? theme.color.onPrimary : theme.color.text },
          ]}
        >
          {label}
        </Text>
      </Pressable>
    );
  }
  return (
    <View style={s.root}>
      <WorkspaceHeader
        onBack={page === "today" ? () => setPage("home") : undefined}
      />
      <ScrollView
        testID="assistant-page-scroll"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
      >
        <AppUpdateAction mode="banner" />
        <View style={s.intro}>
          <Text accessibilityRole="header" style={[type.title, text]}>
            {page === "today"
              ? ar
                ? "متابعة اليوم"
                : "Today’s follow-ups"
              : greeting}
          </Text>
          <Text style={[type.body, text, { color: theme.color.muted }]}>
            {page === "today"
              ? ar
                ? "مواعيدك ومهامك لهذا اليوم"
                : "Your appointments and tasks for today"
              : ar
                ? "نظرة سريعة على أعمالك وفرصك اليوم"
                : "A quick look at your work and opportunities"}
          </Text>
        </View>
        {notice}
        {page === "home" ? (
          <>
            <View style={[s.shortcuts, { flexDirection: row }]}>
              {(
                [
                  [
                    ar ? "فرص" : "Opportunities",
                    "star",
                    () =>
                      router.push(matchingTarget({ kind: "best" }) as never),
                  ],
                  [
                    ar ? "عقارات" : "Properties",
                    "grid",
                    () => router.push("/properties"),
                  ],
                  [ar ? "طلبات" : "Requests", "file-text", openRequests],
                  [
                    ar ? "أعضاء" : "Members",
                    "users",
                    () => router.push("/circle"),
                  ],
                ] as const
              ).map(([label, icon, onPress]) => (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  onPress={onPress}
                  style={s.shortcut}
                >
                  <View style={s.circle}>
                    <Feather
                      name={icon}
                      size={25}
                      color={theme.color.primary}
                    />
                  </View>
                  <Text style={[type.label, text, { textAlign: "center" }]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              testID="next-global-search"
              accessibilityRole="button"
              accessibilityLabel={
                ar
                  ? "ابحث عن عقار أو شخص أو طلب"
                  : "Search properties, people or requests"
              }
              onPress={() => router.push("/search")}
              style={[s.search, { flexDirection: row }]}
            >
              <Feather name="search" size={20} color={theme.color.muted} />
              <Text
                style={[type.body, text, { flex: 1, color: theme.color.muted }]}
              >
                {ar ? "ابحث عن عقار أو شخص" : "Search properties or people"}
              </Text>
            </Pressable>
            {!properties.length && (
              <Text style={text}>
                {ar
                  ? "عندك عقار؟ أضف بياناته. عندك عميل يبحث؟ أضف طلبه. وصلك إعلان؟ استورد الرسالة وراجع بياناتها. يُحفظ العقار عندك ولا يُنشر للزملاء إلا باختيارك. على آيفون يمكنك لصق الإعلان وإضافة الصور يدويًا."
                  : "Have a property? Add its details. Have a client looking? Add a request. Received a listing? Import the message and review its details. Properties stay private until you choose to publish. On iPhone, paste the listing and choose photos manually."}
              </Text>
            )}
            <PropertyDraftCard />
            <View style={[s.stats, { flexDirection: row }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/properties")}
                style={[
                  s.stat,
                  {
                    flexDirection: row,
                    backgroundColor: theme.color.primarySoft,
                  },
                ]}
              >
                <Feather name="grid" size={25} color={theme.color.primary} />
                <Text style={[type.heading, { color: theme.color.primary }]}>
                  {ready ? properties.length : "—"} {ar ? "عقار" : "properties"}
                </Text>
              </Pressable>
              <Pressable
                testID="next-home-open-matches"
                accessibilityRole="button"
                onPress={() => {
                  matchPulse.seen();
                  router.push(matchingTarget({ kind: "best" }) as never);
                }}
                style={[
                  s.stat,
                  { flexDirection: row, backgroundColor: theme.color.match },
                ]}
              >
                <Animated.View
                  style={[
                    matchPulse.style,
                    { flexDirection: row, alignItems: "center", gap: 8 },
                  ]}
                >
                  <Feather name="star" size={25} color={theme.color.onMatch} />
                  {matchStatus === "loading" ? (
                    <ActivityIndicator color={theme.color.onMatch} />
                  ) : (
                    <Text
                      style={[type.heading, { color: theme.color.onMatch }]}
                    >
                      {matchStatus === "error" ? "—" : matches}{" "}
                      {ar ? "فرص" : "opportunities"}
                    </Text>
                  )}
                </Animated.View>
              </Pressable>
            </View>
            {matchStatus === "error" && (
              <View>
                <Text accessibilityRole="alert" style={[type.caption, text]}>
                  {ar
                    ? "تعذر تحميل فرصك. بياناتك محفوظة."
                    : "Could not load opportunities. Your records are saved."}
                </Text>
                {action(
                  ar ? "إعادة محاولة" : "Retry",
                  "refresh-cw",
                  retryMatches,
                )}
              </View>
            )}
            <View style={[s.stats, { flexDirection: row }]}>
              {action(
                ar
                  ? properties.length
                    ? "+ عقار"
                    : "أضف أول عقار"
                  : properties.length
                    ? "+ Property"
                    : "Add your first property",
                "grid",
                () => onQuickAction("property"),
                true,
              )}
              {action(ar ? "+ طلب" : "+ Request", "file-text", () =>
                router.push("/capture/transaction?mode=wanted" as never),
              )}
              {action(
                ar ? "استورد من واتساب" : "Import from WhatsApp",
                "download",
                () => onQuickAction("import"),
              )}
            </View>
            <View style={[s.sectionTitle, { flexDirection: row }]}>
              <Text accessibilityRole="header" style={[type.heading, text]}>
                {ar ? "يحتاج متابعتك" : "Needs your follow-up"}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setPage("today")}
                style={s.link}
              >
                <Text style={[type.label, { color: theme.color.primary }]}>
                  {ar ? "متابعة اليوم" : "Today"}
                </Text>
              </Pressable>
            </View>
            <View testID="assistant-task-list" style={s.taskList}>
              {!ready ? (
                <ActivityIndicator color={theme.color.primary} />
              ) : taskCount ? (
                tasks
              ) : (
                <Text style={[type.body, text, s.empty]}>
                  {ar
                    ? "ما عندك متابعات قادمة. أضف موعدًا أو متابعة."
                    : "No upcoming follow-ups. Add an appointment or follow-up."}
                </Text>
              )}
            </View>
            <View style={[s.stats, { flexDirection: row }]}>
              {action(ar ? "+ متابعة" : "+ Follow-up", "plus", addTask)}
              {action(ar ? "متابعات" : "Follow-ups", "calendar", () =>
                setPage("today"),
              )}
            </View>
            <Text style={[type.caption, text, { color: theme.color.muted }]}>
              {date}
            </Text>
          </>
        ) : (
          <>
            <View style={[s.sectionTitle, { flexDirection: row }]}>
              <Text style={[type.heading, text]}>{date}</Text>
              <Pressable
                testID="home-compact-calendar"
                accessibilityRole="button"
                accessibilityLabel={ar ? "تقويم" : "Calendar"}
                onPress={openCalendar}
                style={s.link}
              >
                <Feather
                  name="calendar"
                  size={20}
                  color={theme.color.primary}
                />
              </Pressable>
            </View>
            <View testID="today-pending-list" style={s.timeline}>
              {!ready ? (
                <ActivityIndicator color={theme.color.primary} />
              ) : todayCount ? (
                todayTasks
              ) : (
                <Text style={[type.body, text, s.empty]}>
                  {ar
                    ? "ما عندك مواعيد معلّقة اليوم."
                    : "No pending appointments today."}
                </Text>
              )}
            </View>
            <Text accessibilityRole="header" style={[type.heading, text]}>
              {ar ? "مكتمل اليوم" : "Completed today"}
            </Text>
            <View testID="today-completed-list" style={s.timeline}>
              {!ready ? (
                <ActivityIndicator color={theme.color.primary} />
              ) : completedCount ? (
                completedTasks
              ) : (
                <Text style={[type.caption, text, s.empty]}>
                  {ar
                    ? "لا توجد متابعات مكتملة لهذا اليوم."
                    : "No completed follow-ups for today."}
                </Text>
              )}
            </View>
            <View style={[s.stats, { flexDirection: row }]}>
              {action(ar ? "+ متابعة" : "+ Follow-up", "plus", addTask, true)}
              {action(ar ? "كل متابعاتك" : "All follow-ups", "list", openTasks)}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.background },
  content: {
    padding: 16,
    paddingBottom: 24,
    gap: 16,
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
  },
  intro: { gap: 4 },
  shortcuts: { direction: "ltr", justifyContent: "space-between", gap: 8 },
  shortcut: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  circle: {
    width: 58,
    height: 58,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
  },
  search: {
    direction: "ltr",
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.color.controlBorder,
    borderRadius: theme.radius.control,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.color.surface,
  },
  stats: { direction: "ltr", gap: 10 },
  stat: {
    flex: 1,
    minWidth: 0,
    minHeight: 60,
    padding: 12,
    borderRadius: theme.radius.control,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  action: {
    direction: "ltr",
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: theme.radius.control,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    gap: 6,
  },
  primary: {
    backgroundColor: theme.color.primary,
    borderColor: theme.color.primary,
  },
  sectionTitle: {
    direction: "ltr",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  link: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  taskList: { gap: 2 },
  timeline: { gap: 12 },
  empty: {
    padding: 16,
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.control,
  },
});
