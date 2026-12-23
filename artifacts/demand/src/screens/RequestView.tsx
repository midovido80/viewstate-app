import {
  CUSTOMER_STATE,
  offerFacts,
  offerPrice,
  offerTitle,
  summaryRows,
  type DemandReply,
  type DemandResponse,
} from "@workspace/demand";
import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { areaName } from "../areas";
import type { SavedRequest } from "../requests";
import { theme } from "../theme";
import { Button, Card, ErrorText, Header, Icon, Rows, Text, Wrap } from "../ui";

export function RequestView({
  item,
  justSent,
  refreshing,
  failed,
  onBack,
  onRefresh,
  onRespond,
  onCancel,
}: {
  item: SavedRequest;
  justSent: boolean;
  refreshing: boolean;
  failed: boolean;
  onBack: () => void;
  onRefresh: () => void;
  onRespond: (reply: string, response: DemandResponse) => Promise<void>;
  onCancel: () => Promise<void>;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const { status, form } = item;
  const state = CUSTOMER_STATE[status.state];
  const finished = status.state === "closed" || status.state === "cancelled";
  const act = async (key: string, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    setError("");
    try {
      await work();
      setConfirming(false);
    } catch {
      setError("لم يصل ردك. تأكد من الإنترنت وحاول مرة ثانية.");
    } finally {
      setBusy("");
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <Header title="طلبك" onBack={onBack} />
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }}
      >
        <Card tone={status.state === "offered" ? "match" : "soft"}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }} testID={`state-${status.state}`}>
            <Icon
              name={status.state === "offered" ? "home-heart" : status.state === "interested" ? "phone-in-talk-outline" : finished ? "archive-outline" : justSent ? "check-circle-outline" : "progress-clock"}
              size={34}
              color={status.state === "offered" ? theme.color.onMatch : theme.color.primary}
            />
            <View style={{ flex: 1 }}>
              <Text variant="title">{state.title}</Text>
              <Text>{state.detail}</Text>
            </View>
          </View>
        </Card>
        {failed ? <ErrorText>تعذر التحديث. تأكد من الإنترنت واسحب الشاشة للأسفل.</ErrorText> : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
        {status.replies.map((reply) => (
          <Reply key={reply.id} reply={reply} busy={busy} finished={finished} onRespond={(response) => act(reply.id + response, () => onRespond(reply.id, response))} />
        ))}
        <Card>
          <Text variant="heading">تفاصيل الطلب</Text>
          <Rows rows={summaryRows(form, areaName)} />
        </Card>
        {finished ? null : confirming ? (
          <Card>
            <Text variant="heading">هل تريد إلغاء الطلب؟</Text>
            <Text color={theme.color.muted}>نوقف البحث عنه. تقدر ترسل طلبًا جديدًا في أي وقت.</Text>
            <Button testID="cancel-confirm" title="نعم، ألغِ الطلب" busy={busy === "cancel"} onPress={() => void act("cancel", onCancel)} />
            <Button kind="quiet" title="لا، أبقِ الطلب" onPress={() => setConfirming(false)} />
          </Card>
        ) : (
          <>
            <Button kind="secondary" icon="refresh" title="تحديث" busy={refreshing} onPress={onRefresh} />
            <Button testID="cancel" kind="quiet" title="إلغاء الطلب" onPress={() => setConfirming(true)} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Reply({ reply, busy, finished, onRespond }: { reply: DemandReply; busy: string; finished: boolean; onRespond: (response: DemandResponse) => void }) {
  const { offer } = reply;
  return (
    <Card>
      {offer ? (
        <View testID="offer" style={{ gap: 8 }}>
          <Text variant="title">{offerTitle(offer, areaName)}</Text>
          <Text variant="heading" color={theme.color.primary}>{offerPrice(offer)}</Text>
          <Wrap>
            {offerFacts(offer).map((fact) => (
              <View key={fact} style={{ backgroundColor: theme.color.primarySoft, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 }}>
                <Text variant="caption">{fact}</Text>
              </View>
            ))}
          </Wrap>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <Icon name="message-text-outline" size={20} color={theme.color.muted} />
        <Text style={{ flex: 1 }}>{reply.message}</Text>
      </View>
      {offer && reply.response ? (
        <Text variant="label" color={theme.color.primary}>{reply.response === "interested" ? "قلت إنه يناسبك." : "قلت إنه ما يناسبك. نكمل البحث."}</Text>
      ) : offer && !finished ? (
        <View style={{ gap: 8 }}>
          <Button testID="interested" icon="thumb-up-outline" title="يناسبني، تواصلوا معي" busy={busy === reply.id + "interested"} onPress={() => onRespond("interested")} />
          <Button testID="declined" kind="secondary" title="ما يناسبني، كمّلوا البحث" busy={busy === reply.id + "declined"} onPress={() => onRespond("declined")} />
        </View>
      ) : null}
    </Card>
  );
}
