import { offerFacts, offerFromProperty, offerMessage, offerPrice, offerTitle, type DemandOffer, type IncomingDemand } from '@workspace/demand';
import type { MatchResult, Property } from '@workspace/property-domain';
import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { Text } from '@/components/AppText';
import { AccountScreen, Badge, Btn, Card, ErrorText, Field, Note, Row, useL } from '@/components/account/ui';
import { getAreaById } from '@/constants/kuwait-areas';
import { pilot2Theme as theme } from '@/constants/pilot2Theme';
import { useI18n } from '@/contexts/I18nContext';
import { useRealAccount } from '@/contexts/RealAccountContext';
import { useUserData } from '@/contexts/UserDataContext';
import { useSyncedFocusEffect } from '@/hooks/useSyncedFocusEffect';
import { BrokerInitiatedMatching } from '@/services/brokerInitiatedMatching';
import { compactRequirementRows, requirementDisplayType } from '@/services/compactRequirementPresentation';
import { claimDemand, closeDemand, demandErrorText, demandInbox, replyToDemand, saveDemandLocally } from '@/services/demandRequests';
import { matchingCategoryLabel } from '@/services/matchingPresentation';
import { matchingTarget } from '@/services/matchingScope';
import { MyPropertiesMatchingSource } from '@/services/myPropertiesMatchingSource';
import { openWhatsAppComposeWithOpener } from '@/services/whatsappCompose';
import { demandRequirement, demandStateLabel } from './DemandInbox';

/** Customers read Arabic in Demand, whatever language the team uses. */
const areaAr = (id: string) => getAreaById(id)?.ar ?? 'الكويت';
interface Match { readonly result: MatchResult; readonly property: Property; readonly offer: DemandOffer }
interface Composer { readonly replyId: string; readonly message: string; readonly offer: DemandOffer | null }

export function DemandDetail({ id }: { id: string }) {
  const account = useRealAccount();
  const request = account?.request;
  const { store } = useUserData();
  const router = useRouter();
  const { L, language, fonts, align, row } = useL();
  const { t } = useI18n();
  const ar = language === 'ar';
  const [demand, setDemand] = useState<IncomingDemand | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [saved, setSaved] = useState(false);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [composer, setComposer] = useState<Composer | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const working = useRef(false);

  const match = useCallback(async () => {
    const [run, properties] = await Promise.all([
      new BrokerInitiatedMatching(store, new MyPropertiesMatchingSource(store)).runForRequirement(id),
      store.getProperties(),
    ]);
    const byId = new Map(properties.map(item => [item.core.id, item]));
    return [...run.matches, ...run.needsConfirmation].flatMap(result => {
      const property = byId.get(result.propertyId);
      return property ? [{ result, property, offer: offerFromProperty(property) }] : [];
    });
  }, [id, store]);
  const load = useCallback(() => {
    if (!request) return;
    let active = true;
    void (async () => {
      try {
        const found = (await demandInbox(request)).items.find(item => item.id === id) ?? null;
        const local = found?.mine ? await store.getRequirement(id) : null;
        const results = local ? await match() : null;
        if (!active) return;
        setDemand(found); setSaved(!!local); setMatches(results); setState(found ? 'ready' : 'missing');
      } catch {
        if (active) setState(current => current === 'ready' ? current : 'error');
      }
    })();
    return () => { active = false; };
  }, [id, match, request, store]);
  useSyncedFocusEffect(load);

  const act = async (key: string, work: () => Promise<void>) => {
    if (working.current) return;
    working.current = true; setBusy(key); setError('');
    try { await work(); } catch (reason) { setError(demandErrorText(reason, ar)); }
    finally { working.current = false; setBusy(''); }
  };
  const take = () => act('take', async () => {
    const claimed = await claimDemand(request!, id);
    setDemand(claimed);
    await saveDemandLocally(store, claimed, () => Crypto.randomUUID());
    setSaved(true);
    setMatches(await match());
  });
  const send = () => act('send', async () => {
    if (!composer?.message.trim()) return;
    setDemand(await replyToDemand(request!, id, composer.replyId, composer.message.trim(), composer.offer));
    setComposer(null);
  });
  const whatsapp = (message: string) => act('whatsapp', () => openWhatsAppComposeWithOpener(
    `phone=${encodeURIComponent(demand!.phone.slice(1))}&text=${encodeURIComponent(message)}`, Linking));
  const compose = (offer: DemandOffer | null) => {
    setError('');
    setComposer({ replyId: Crypto.randomUUID(), offer, message: offer ? offerMessage(demand!.customer_name, offer, areaAr) : '' });
  };

  const title = L('طلب ديماند', 'Demand request');
  if (state !== 'ready' || !demand) return (
    <AccountScreen title={title}>
      {!request ? <Note warn>{L('سجّل الدخول بحساب فيو ستيت لعرض الطلب.', 'Sign in to your ViewState account to see this request.')}</Note>
        : state === 'loading' ? <ActivityIndicator color={theme.color.primary} />
        : <><Note warn>{state === 'missing' ? L('لم نجد هذا الطلب.', 'This request was not found.') : L('تعذر تحميل الطلب. تأكد من الإنترنت.', 'Could not load the request. Check your connection.')}</Note><Btn kind="secondary" label={L('إعادة المحاولة', 'Retry')} onPress={() => void load()} /></>}
    </AccountScreen>
  );
  const requirement = demandRequirement(demand);
  const finished = demand.state === 'closed' || demand.state === 'cancelled';
  const sentOffers = new Set(demand.replies.map(reply => reply.offer && offerTitle(reply.offer, areaAr) + reply.offer.priceAmount));
  const heading = (text: string) => <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: theme.color.text, textAlign: align }}>{text}</Text>;
  const body = (text: string, muted = false) => <Text style={{ fontFamily: fonts.regular, fontSize: 14, lineHeight: 23, color: muted ? theme.color.muted : theme.color.text, textAlign: align }}>{text}</Text>;
  const editor = composer ? (
    <Card padded>
      <View style={{ gap: 12 }}>
        {composer.offer ? body(`${offerTitle(composer.offer, areaAr)} · ${offerPrice(composer.offer)}`, true) : null}
        <Field testID="demand-message" label={L('الرسالة التي تصل للزبون', 'Message to the customer')} multiline maxLength={1000} value={composer.message} onChangeText={message => setComposer({ ...composer, message })} />
        {body(L('يصل للزبون نوع العقار والمنطقة والسعر والمواصفات. لا يصله رقم صاحب العقار ولا العنوان ولا ملاحظاتك.', 'The customer receives the type, area, price and specs. Never the owner, address or your notes.'), true)}
        <Btn testID="demand-send" label={L('إرسال للزبون', 'Send to customer')} busy={busy === 'send'} disabled={!composer.message.trim()} onPress={() => void send()} />
        <Btn kind="quiet" label={L('رجوع', 'Back')} disabled={busy === 'send'} onPress={() => setComposer(null)} />
      </View>
    </Card>
  ) : null;
  return (
    <AccountScreen title={title}>
      <View style={{ gap: 16 }}>
        <Card padded hero>
          <View style={{ gap: 6 }}>
            <View style={{ direction: 'ltr', flexDirection: row, justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>{heading(demand.customer_name)}</View>
              <Badge text={demandStateLabel(demand.state, ar)} kind={finished ? 'off' : demand.state === 'new' || demand.state === 'interested' ? 'warn' : 'ok'} />
            </View>
            {body(`${requirementDisplayType(requirement, language, key => t(key as never))} · ${demand.facts.purpose === 'buy' ? L('شراء', 'Buy') : L('إيجار', 'Rent')}`)}
            <Text selectable style={{ fontFamily: fonts.medium, color: theme.color.primary, textAlign: align, writingDirection: 'ltr' }}>{demand.phone}</Text>
          </View>
        </Card>
        <ErrorText>{error}</ErrorText>
        <Card>
          {compactRequirementRows(requirement, language, key => t(key as never)).filter(item => item.field !== 'notes').map((item, index) => (
            <Row key={item.field} first={index === 0} title={item.value} sub={item.label} />
          ))}
          {demand.note ? <Row title={demand.note} sub={L('ملاحظة الزبون', 'Customer note')} /> : null}
        </Card>
        {finished ? null : !demand.claimed || (demand.mine && !saved) ? (
          <Btn testID="demand-take" icon="download" busy={busy === 'take'} label={demand.claimed ? L('احفظ الطلب وابحث', 'Save and search') : L('استلم الطلب وابحث', 'Take request and search')} onPress={() => void take()} />
        ) : !demand.mine ? (
          <Note>{L('زميل آخر يعمل على هذا الطلب.', 'A colleague is working on this request.')}</Note>
        ) : null}

        {demand.mine && saved && !finished ? (
          <View style={{ gap: 10 }}>
            {heading(L('عقارات مناسبة عندك', 'Matching properties you have'))}
            {matches?.length ? matches.map(({ result, property, offer }) => {
              const sent = sentOffers.has(offerTitle(offer, areaAr) + offer.priceAmount);
              const editing = composer?.offer && composer.offer === offer;
              return (
                <View key={property.core.id} style={{ gap: 8 }}>
                  <Card padded>
                    <View style={{ gap: 6 }}>
                      {heading(offerTitle(offer, areaAr))}
                      {body(`${offerPrice(offer)} · ${L('مطابقة', 'Match')} ${Math.round(result.score)}%`)}
                      {body([matchingCategoryLabel(result.category, language), ...offerFacts(offer)].join(' · '), true)}
                      {editing ? null : <>
                        <Btn testID={`demand-offer-${property.core.id}`} label={sent ? L('أُرسل للزبون. إرسال مرة ثانية', 'Sent. Send again') : L('أرسله للزبون', 'Send to customer')} kind={sent ? 'secondary' : 'primary'} onPress={() => compose(offer)} />
                        <Btn kind="quiet" label={L('افتح العقار', 'Open property')} onPress={() => router.push(`/property/${encodeURIComponent(property.core.id)}` as never)} />
                      </>}
                    </View>
                  </Card>
                  {editing ? editor : null}
                </View>
              );
            }) : <Note>{L('لا يوجد عقار مناسب بين عقاراتك الآن. الطلب محفوظ في طلباتك، وتقدر تبحث في الدائرة.', 'None of your properties fit yet. The request is saved, and you can search your circle.')}</Note>}
            <Btn kind="secondary" icon="layers" label={L('المطابقة الكاملة والدائرة', 'Full matching and circle')} onPress={() => router.push(matchingTarget({ kind: 'requirement', id }) as never)} />
            {composer && !composer.offer ? editor : <Btn testID="demand-text" kind="secondary" icon="message-square" label={L('رسالة بدون عقار', 'Message without a property')} onPress={() => compose(null)} />}
          </View>
        ) : null}

        {demand.replies.length ? (
          <View style={{ gap: 10 }}>
            {heading(L('ما وصل للزبون', 'Sent to the customer'))}
            {demand.replies.map(reply => (
              <Card key={reply.id} padded>
                <View style={{ gap: 8 }}>
                  {body(reply.message)}
                  {reply.offer ? body(reply.response === 'interested' ? L('رد الزبون: يناسبني', 'Customer: interested') : reply.response === 'declined' ? L('رد الزبون: لا يناسبني', 'Customer: not suitable') : L('لم يرد الزبون بعد', 'No answer yet'), true) : null}
                  {finished ? null : <Btn kind="quiet" icon="message-circle" label={L('أبلغه على واتساب أيضًا', 'Also tell them on WhatsApp')} onPress={() => void whatsapp(reply.message)} />}
                </View>
              </Card>
            ))}
          </View>
        ) : null}
        {demand.mine && !finished ? <>
          <Btn kind={demand.state === 'interested' ? 'primary' : 'secondary'} icon="phone" label={L('اتصل بالزبون', 'Call customer')} onPress={() => void act('call', async () => { await Linking.openURL(`tel:${demand.phone}`); })} />
          {confirmClose ? <Card padded><View style={{ gap: 10 }}>
            {body(L('إغلاق الطلب ينهيه عند الزبون أيضًا، ولا يمكن فتحه من جديد. يبقى محفوظًا في طلباتك.', 'Closing also ends it for the customer and cannot be undone. Your saved copy stays.'))}
            <Btn testID="demand-close-confirm" kind="danger" busy={busy === 'close'} label={L('إغلاق الطلب', 'Close request')} onPress={() => void act('close', async () => { setDemand(await closeDemand(request!, id)); setConfirmClose(false); })} />
            <Btn kind="quiet" label={L('رجوع', 'Back')} onPress={() => setConfirmClose(false)} />
          </View></Card> : <Btn kind="quiet" label={L('إغلاق الطلب', 'Close request')} onPress={() => setConfirmClose(true)} />}
        </> : null}
      </View>
    </AccountScreen>
  );
}
