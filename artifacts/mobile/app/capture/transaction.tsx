import { Text } from "@/components/AppText";
import { useVoiceCaptureScreen } from '@/hooks/useVoiceCaptureScreen';
import { useCallback, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useScreenInsets } from '@/hooks/useScreenInsets';
import { useI18n } from '@/contexts/I18nContext';
import { useColors } from '@/hooks/useColors';
import { CaptureHeader } from '@/components/CaptureHeader';
import { ChoiceCard as SelectCard, ChoiceGrid } from '@/components/ChoiceTile';
import { Button } from '@/components/Button';
import { Transaction } from '@workspace/property-domain';
import { getPropertyTypeSelectionRoute } from '@/services/propertyFormRoutes';

type OfferMode = 'offered' | 'wanted';

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

export default function TransactionScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    mode?: string | string[];
    entry?: string | string[];
    transaction?: string | string[];
    seekerId?: string | string[];
    linkPersonId?: string | string[];
    sourceRole?: string | string[];
  }>();
  const colors = useColors();
  const insets = useScreenInsets();
  const { t, fonts, isRTL, language } = useI18n();
  const initialMode = firstParam(params.mode);
  const listingEntry = firstParam(params.entry) === 'listing' && initialMode === 'offered';
  const seekerEntry = initialMode === 'wanted' && Boolean(firstParam(params.seekerId));
  const initialTransaction = firstParam(params.transaction);
  const [offerMode, setOfferMode] = useState<OfferMode | undefined>(
    initialMode === 'wanted' || initialMode === 'offered' ? initialMode : undefined,
  );
  const [transaction, setTransaction] = useState<Transaction | undefined>(
    initialTransaction === 'sale' || initialTransaction === 'rent'
      ? initialTransaction
      : undefined,
  );

  const [advancing, setAdvancing] = useState(false);
  useFocusEffect(useCallback(() => {
    setAdvancing(false);
  }, []));
  const advanceToPropertyTypes = (nextMode: OfferMode, nextTransaction: Transaction) => {
    if (advancing) return;
    setAdvancing(true);
    router.push(getPropertyTypeSelectionRoute({
      mode: nextMode,
      transaction: nextTransaction,
      ...(firstParam(params.seekerId) ? { seekerId: firstParam(params.seekerId) } : {}),
      ...(firstParam(params.linkPersonId) ? { linkPersonId: firstParam(params.linkPersonId) } : {}),
      ...(firstParam(params.sourceRole) ? { sourceRole: firstParam(params.sourceRole) } : {}),
    }) as never);
  };

  const handleNext = () => {
    if (!offerMode || !transaction) return;
    router.push(getPropertyTypeSelectionRoute({
      mode: offerMode,
      transaction,
      ...(firstParam(params.seekerId) ? { seekerId: firstParam(params.seekerId) } : {}),
      ...(firstParam(params.linkPersonId) ? { linkPersonId: firstParam(params.linkPersonId) } : {}),
      ...(firstParam(params.sourceRole) ? { sourceRole: firstParam(params.sourceRole) } : {}),
    }) as never);
  };

  const label = (english: string, arabic: string) => language === 'ar' ? arabic : english;

  useVoiceCaptureScreen({
    key: "capture-transaction",
    prompt: !offerMode
      ? "معروض أم مطلوب؟ قل معروض أو مطلوب، ثم للبيع أو للإيجار، ثم التالي."
      : "قل للبيع أو للإيجار، ثم التالي.",
    actions: [
      ...(!seekerEntry
        ? (["offered", "wanted"] as const).map((value) => ({
            phrases: value === "offered" ? ["معروض"] : ["مطلوب"],
            run: () => {
              setOfferMode(value);
              router.setParams({ mode: value });
              return (
                "تم اختيار " +
                (value === "offered" ? "معروض" : "مطلوب") +
                ". قل للبيع أو للإيجار."
              );
            },
          }))
        : []),
      ...(["sale", "rent"] as const).map((value) => ({
        phrases:
          value === "sale"
            ? ["للبيع", "بيع", "للشراء", "شراء"]
            : ["للإيجار", "إيجار", "ايجار"],
        run: () => {
          if (!offerMode) return "اختر معروض أو مطلوب أولًا.";
          setTransaction(value);
          router.setParams({ transaction: value });
          return (
            "تم اختيار " +
            (value === "sale" ? "البيع أو الشراء" : "الإيجار") +
            ". قل التالي للمتابعة."
          );
        },
      })),
      {
        phrases: ["التالي", "متابعة"],
        run: () => {
          if (!offerMode || !transaction)
            return "اختر معروض أو مطلوب ثم البيع أو الإيجار أولًا.";
          handleNext();
          return "انتقل إلى اختيار فئة العقار ونوعه.";
        },
      },
    ],
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <CaptureHeader step={1} totalSteps={4} />
      <View style={styles.content}>
        <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.bold, textAlign: isRTL ? 'right' : 'left' }]}>
          {listingEntry ? label('Add a property', 'إضافة عقار') : seekerEntry ? label('Add a client request', 'إضافة طلب للعميل') : t('transaction.title')}
        </Text>
        {!seekerEntry && <>
        <Text style={[styles.groupTitle, { color: colors.foreground, fontFamily: fonts.semiBold, textAlign: isRTL ? 'right' : 'left' }]}>
          {label('Offered or Wanted', 'معروض أم مطلوب')}
        </Text>
        <ChoiceGrid>
        <SelectCard
          title={label('Offered', 'معروض')}
          icon="home"
          selected={offerMode === 'offered'}
          onSelect={() => {
            setOfferMode('offered');
            router.setParams({ mode: 'offered' });
            if (transaction) advanceToPropertyTypes('offered', transaction);
          }}
          testID="select-offered"
        />
        <SelectCard
          title={label('Wanted', 'مطلوب')}
          icon="search"
          selected={offerMode === 'wanted'}
          onSelect={() => {
            setOfferMode('wanted');
            router.setParams({ mode: 'wanted' });
            if (transaction) advanceToPropertyTypes('wanted', transaction);
          }}
          testID="select-wanted"
        />
        </ChoiceGrid>
        </>}

        <Text style={[styles.groupTitle, styles.transactionHeading, { color: colors.foreground, fontFamily: fonts.semiBold, textAlign: isRTL ? 'right' : 'left' }]}>
          {offerMode === 'wanted' ? label('Purchase or Rent', 'شراء أم إيجار') : label('Sale or Rent', 'بيع أم إيجار')}
        </Text>
        <ChoiceGrid>
        <SelectCard
          title={offerMode === 'wanted' ? label('To buy', 'للشراء') : label('For sale', 'للبيع')}
          icon="tag"
          selected={transaction === 'sale'}
          onSelect={() => {
            setTransaction('sale');
            router.setParams({ transaction: 'sale' });
            if (offerMode) advanceToPropertyTypes(offerMode, 'sale');
          }}
          testID="select-sale"
        />
        <SelectCard
          title={label('For rent', 'للإيجار')}
          icon="key"
          selected={transaction === 'rent'}
          onSelect={() => {
            setTransaction('rent');
            router.setParams({ transaction: 'rent' });
            if (offerMode) advanceToPropertyTypes(offerMode, 'rent');
          }}
          testID="select-rent"
        />
        </ChoiceGrid>
      </View>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20), borderTopColor: colors.border }]}>
        <Button
          title={t('capture.next')}
          onPress={handleNext}
          disabled={!offerMode || !transaction}
          size="large"
          testID="btn-next"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, paddingHorizontal: 20, paddingTop: 24 },
  title: { fontSize: 28, marginBottom: 24 },
  groupTitle: { fontSize: 17, marginBottom: 8 },
  transactionHeading: { marginTop: 16 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    backgroundColor: 'transparent',
  },
});
