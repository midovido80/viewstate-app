import { CUSTOMER_STATE, budgetText, demandTitle } from "@workspace/demand";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { areaName } from "../areas";
import { isUnseen, type Draft, type SavedRequest } from "../requests";
import { font, theme } from "../theme";
import { Button, Card, ErrorText, Header, Icon, Text, type IconName } from "../ui";

const steps: [IconName, string, string][] = [
  ["home-search-outline", "اكتب طلبك", "النوع والمنطقة والسعر، في دقيقة أو دقيقتين."],
  ["magnify-scan", "نبحث لك", "فريق فيو ستيت يطابق طلبك مع العقارات المتوفرة."],
  ["message-reply-text-outline", "يوصلك الرد هنا", "تشوف العقار وتقول لنا إذا كان يناسبك."],
];

export function Home({
  items,
  draft,
  refreshing,
  failed,
  onRefresh,
  onNew,
  onContinue,
  onOpen,
}: {
  items: readonly SavedRequest[];
  draft: Draft | null;
  refreshing: boolean;
  failed: boolean;
  onRefresh: () => void;
  onNew: () => void;
  onContinue: () => void;
  onOpen: (id: string) => void;
}) {
  return (
    <View style={{ flex: 1 }}>
      <Header />
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }}
      >
        {items.length === 0 ? (
          <>
            <View style={{ backgroundColor: theme.color.primary, borderRadius: 28, padding: 24, gap: 12 }}>
              <Text variant="display" color="#FFFFFF">قل لنا ماذا تريد، ونحن نبحث لك</Text>
              <Text color="#DCEBE8">شقة أو بيت أو محل، للإيجار أو للشراء. ترسل الطلب مرة واحدة، والبحث علينا.</Text>
              <Pressable
                testID={draft ? "continue-draft" : "new-request"}
                accessibilityRole="button"
                onPress={draft ? onContinue : onNew}
                style={({ pressed }) => ({ marginTop: 8, minHeight: 54, borderRadius: 14, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}
              >
                <Text variant="heading" color={theme.color.primary} style={{ textAlign: "center" }}>{draft ? "أكمل طلبك" : "ابدأ طلبك"}</Text>
              </Pressable>
            </View>
            <Card>
              {steps.map(([icon, title, detail]) => (
                <View key={title} style={{ flexDirection: "row", gap: 14, alignItems: "center", paddingVertical: 6 }}>
                  <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: theme.color.primarySoft, alignItems: "center", justifyContent: "center" }}>
                    <Icon name={icon} size={24} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="heading">{title}</Text>
                    <Text variant="caption" color={theme.color.muted}>{detail}</Text>
                  </View>
                </View>
              ))}
            </Card>
          </>
        ) : (
          <>
            <Text variant="title" accessibilityRole="header">طلباتك</Text>
            {failed ? <ErrorText>تعذر تحديث الطلبات. تأكد من الإنترنت واسحب الشاشة للأسفل.</ErrorText> : null}
            {items.map((item) => (
              <RequestCard key={item.id} item={item} onPress={() => onOpen(item.id)} />
            ))}
            {draft ? (
              <Button testID="continue-draft" kind="secondary" title="أكمل الطلب الذي بدأته" onPress={onContinue} />
            ) : (
              <Button testID="new-request" icon="plus" title="طلب جديد" onPress={onNew} />
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function RequestCard({ item, onPress }: { item: SavedRequest; onPress: () => void }) {
  const state = CUSTOMER_STATE[item.status.state];
  const fresh = isUnseen(item);
  const areas = item.form.allKuwait
    ? "كل الكويت"
    : item.form.areaIds.slice(0, 3).map(areaName).join("، ") + (item.form.areaIds.length > 3 ? "…" : "");
  return (
    <Pressable testID={`request-${item.id}`} accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <Card tone={fresh ? "match" : undefined}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <Text variant="heading" style={{ flex: 1 }}>{demandTitle(item.form)}</Text>
          <Icon name="chevron-left" color={theme.color.muted} />
        </View>
        <Text variant="caption" color={theme.color.muted}>{areas} · {budgetText(item.form)}</Text>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Icon name={fresh ? "home-heart" : "progress-clock"} size={20} color={fresh ? theme.color.onMatch : theme.color.primary} />
          <Text variant="label" color={fresh ? theme.color.onMatch : theme.color.primary} style={{ fontFamily: font.bold }}>{state.title}</Text>
        </View>
      </Card>
    </Pressable>
  );
}
