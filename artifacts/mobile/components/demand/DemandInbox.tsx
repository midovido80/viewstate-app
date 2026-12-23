import { OPERATOR_STATE, type IncomingDemand } from '@workspace/demand';
import type { SeekerRequirement } from '@workspace/property-domain';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/components/AppText';
import { AccountScreen, Badge, Btn, Card, Note, Row, useL } from '@/components/account/ui';
import { pilot2Theme as theme } from '@/constants/pilot2Theme';
import { useI18n } from '@/contexts/I18nContext';
import { useRealAccount } from '@/contexts/RealAccountContext';
import { requirementChoiceTitle } from '@/services/compactRequirementPresentation';
import { demandInbox } from '@/services/demandRequests';
import { formatMatchingBudget } from '@/services/matchingPresentation';

const STATE_EN = { new: 'New', reviewing: 'Searching', offered: 'Awaiting customer', interested: 'Interested', closed: 'Closed', cancelled: 'Cancelled' } as const;
export const demandStateLabel = (state: IncomingDemand['state'], ar: boolean) => ar ? OPERATOR_STATE[state] : STATE_EN[state];
export const demandRequirement = (demand: IncomingDemand) => ({ ...demand.facts, id: demand.id } as SeekerRequirement);

export function DemandInbox() {
  const account = useRealAccount();
  const router = useRouter();
  const { L, language, fonts, align } = useL();
  const { t } = useI18n();
  const [data, setData] = useState<{ items: IncomingDemand[]; unreadable: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const request = account?.request;
  const load = useCallback(() => {
    if (!request) return;
    let active = true;
    void demandInbox(request)
      .then(value => { if (active) { setData(value); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [request]);
  useFocusEffect(load);

  const open = (item: IncomingDemand) => router.push(`/demand/${item.id}` as never);
  const groups = [
    { title: L('تحتاج إجراء منك', 'Needs you'), states: ['new', 'interested'] },
    { title: L('قيد المتابعة', 'In progress'), states: ['reviewing', 'offered'] },
    { title: L('منتهية', 'Finished'), states: ['closed', 'cancelled'] },
  ].map(group => ({ ...group, items: data?.items.filter(item => group.states.includes(item.state)) ?? [] })).filter(group => group.items.length);
  return (
    <AccountScreen title={L('طلبات ديماند', 'Demand requests')} subtitle={L('طلبات أرسلها الزبائن من تطبيق ViewState Demand.', 'Requests customers sent from ViewState Demand.')}>
      <View style={{ gap: 14 }}>
        {!request ? <Note warn>{L('سجّل الدخول بحساب فيو ستيت لعرض الطلبات.', 'Sign in to your ViewState account to see requests.')}</Note> : null}
        {failed ? <><Note warn>{L('تعذر تحميل الطلبات. تأكد من الإنترنت.', 'Could not load requests. Check your connection.')}</Note><Btn kind="secondary" label={L('إعادة المحاولة', 'Retry')} onPress={() => void load()} /></> : null}
        {request && !data && !failed ? <ActivityIndicator color={theme.color.primary} /> : null}
        {data && !data.items.length ? <Note>{L('لا توجد طلبات بعد. يظهر هنا كل طلب يرسله زبون.', 'No requests yet. Each customer request appears here.')}</Note> : null}
        {data?.unreadable ? <Note warn>{L(`${data.unreadable} طلب لا يمكن عرضه. حدّث التطبيق.`, `${data.unreadable} request(s) cannot be shown. Update the app.`)}</Note> : null}
        {groups.map(group => (
          <View key={group.title} style={{ gap: 8 }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: theme.color.text, textAlign: align }}>{`${group.title} (${group.items.length})`}</Text>
            <Card>
              {group.items.map((item, index) => (
                <Row
                  key={item.id}
                  first={index === 0}
                  testID={`demand-${item.id}`}
                  title={`${item.customer_name} · ${item.facts.purpose === 'buy' ? L('شراء', 'Buy') : L('إيجار', 'Rent')}`}
                  sub={`${requirementChoiceTitle(demandRequirement(item), language, key => t(key as never))} · ${formatMatchingBudget(demandRequirement(item), language)}`}
                  right={<Badge text={demandStateLabel(item.state, language === 'ar')} kind={group.states.includes('new') ? 'warn' : group.states.includes('closed') ? 'off' : 'ok'} />}
                  onPress={() => open(item)}
                />
              ))}
            </Card>
          </View>
        ))}
      </View>
    </AccountScreen>
  );
}
