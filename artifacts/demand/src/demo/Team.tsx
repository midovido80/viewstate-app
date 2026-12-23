import { OPERATOR_STATE, offerFacts, offerFromProperty, offerPrice, offerTitle } from "@workspace/demand";
import { useSyncExternalStore } from "react";
import { ScrollView, View } from "react-native";
import { areaName } from "../areas";
import { theme } from "../theme";
import { Button, Card, Header, Text, Wrap } from "../ui";
import { demoClaim, demoInbox, demoMatches, demoReply, subscribeDemo } from "./server";

/** Trial only. The real team screen is inside the ViewState app. */
export function DemoTeam() {
  const rows = useSyncExternalStore(subscribeDemo, demoInbox, demoInbox);
  return (
    <View style={{ flex: 1 }}>
      <Header title="طلبات ديماند" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }}>
        <Text variant="caption" color={theme.color.muted}>محاكاة لما يراه فريقكم. العقارات هنا أمثلة، والمطابقة هي مطابقة فيو ستيت نفسها.</Text>
        {rows.length === 0 ? (
          <Card>
            <Text variant="heading">لا توجد طلبات بعد</Text>
            <Text color={theme.color.muted}>ارجع إلى شاشة الزبون وأرسل طلبًا، وسيظهر هنا.</Text>
          </Card>
        ) : null}
        {rows.map((row) => {
          const facts = row.facts;
          const { minimum, maximum } = facts.budget;
          const offered = new Set(row.replies.map((reply) => JSON.stringify(reply.offer)));
          const working = row.claimed && !["closed", "cancelled"].includes(row.state);
          return (
            <Card key={row.id}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Text variant="heading" style={{ flex: 1 }}>{row.customer_name}</Text>
                <Text variant="label" color={theme.color.primary}>{OPERATOR_STATE[row.state]}</Text>
              </View>
              <Text variant="caption" color={theme.color.muted}>
                {`${row.phone.replace("+965", "")} · ${facts.preferredAreaMode === "all_kuwait" ? "كل الكويت" : facts.preferredAreaIds.map(areaName).join("، ")} · ${maximum ? `${minimum ? `من ${minimum.toLocaleString("en-US")} ` : ""}حتى ${maximum.toLocaleString("en-US")} د.ك` : "السعر مفتوح"}`}
              </Text>
              {row.note ? <Text>{row.note}</Text> : null}
              {!row.claimed && row.state === "new" ? (
                <Button testID="demo-claim" title="استلم الطلب وابحث" onPress={() => demoClaim(row.id)} />
              ) : null}
              {working
                ? demoMatches(row).map(({ property, result }) => {
                    const offer = offerFromProperty(property);
                    const sent = offered.has(JSON.stringify(offer));
                    return (
                      <View key={property.core.id} style={{ borderTopWidth: 1, borderTopColor: theme.color.border, paddingTop: 12, gap: 8 }}>
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <Text variant="label" style={{ flex: 1 }}>{offerTitle(offer, areaName)}</Text>
                          <Text variant="label" color={theme.color.primary}>{`مطابقة ${Math.round(result.score)}٪`}</Text>
                        </View>
                        <Text variant="label" color={theme.color.primary}>{offerPrice(offer)}</Text>
                        <Wrap>{offerFacts(offer).map((fact) => <Text key={fact} variant="caption" color={theme.color.muted}>{fact}</Text>)}</Wrap>
                        <Button testID="demo-send" kind={sent ? "quiet" : "secondary"} disabled={sent} title={sent ? "أُرسل للزبون" : "أرسله للزبون"} onPress={() => demoReply(row, property)} />
                      </View>
                    );
                  })
                : null}
            </Card>
          );
        })}
      </ScrollView>
    </View>
  );
}
