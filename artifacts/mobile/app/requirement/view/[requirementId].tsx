import { Feather } from "@expo/vector-icons";
import { compactRequirementRows, requirementDisplayType } from "@/services/compactRequirementPresentation";
import { WorkspaceHeader } from "@/components/next/WorkspaceHeader";
import { Text } from "@/components/AppText";
import { TextInput } from "@/components/FormField";
import { CircleRequirementAction } from '@/components/CircleRequirementAction';
import { deleteRequirementRecord } from '@/services/requirementDeletion';
import { canOwnPropertyRequirement } from '@/services/people';
import { NextReadChips } from '@/components/next/NextSurfaces';
import { matchingTarget } from '@/services/matchingScope';
import { useUserData } from '@/contexts/UserDataContext';
import { matchingBackRoute, readMatchingReturn } from '@/services/matchingReturnSession';
import { ChoiceFact, ChoiceGrid } from '@/components/ChoiceTile';
import { getFloorTypeLabel } from '@/services/propertySectorSelection';
import { navigationButtonStyle, navigationButtonTextStyle } from '@/constants/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useScreenInsets } from '@/hooks/useScreenInsets';
import { hasOfficeRequirementServices, type SeekerRequirement } from '@workspace/property-domain';
import type { Person } from '@/services/people';
import { linkRequirementToSeeker } from '@/services/requirementOwnership';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { useI18n } from '@/contexts/I18nContext';
import { normalizeFlexibleSearchText } from '@/services/flexibleSearch';

import { canHydrateStudioRequirement, getStudioRequirementEditHref, isWantedStudio } from '@/services/propertyDetailPresentation';
import { getRequirementDetailIdentity, getRequirementDetailsRows, type RequirementDetailRow } from '@/services/requirementDetailsPresentation';
import { projectRequirementIntent } from '@/services/recordIntentPresentation';

type LoadState = 'loading' | 'ready' | 'missing' | 'error';
const sections = ['overview', 'location', 'specifications', 'preferences', 'budget', 'notes'] as const;

export default function RequirementDetailsScreen() {
  const { store } = useUserData();
  const params = useLocalSearchParams<{
    requirementId?: string | string[];
    matchingReturn?: string | string[];
    link?: string | string[];
    postSave?: string | string[];
    unconfirmedCircle?: string;
  }>();
  const id = getRequirementDetailIdentity(params.requirementId);
  const router = useRouter();
  const colors = useColors();
  const insets = useScreenInsets();
  const { t, language, isRTL, fonts } = useI18n();
  const [record, setRecord] = useState<SeekerRequirement | null>(null);
  const [state, setState] = useState<LoadState>('loading');
  const [attempt, setAttempt] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [deleteOpen,setDeleteOpen]=useState(false),[deleting,setDeleting]=useState(false),[deleteError,setDeleteError]=useState('');
  const [seekers, setSeekers] = useState<Person[]>([]);
  const [seekerSearch, setSeekerSearch] = useState('');
  const [selectedSeekerId, setSelectedSeekerId] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [linkedPerson, setLinkedPerson] = useState<Person | null>(null);
  const [ownerState, setOwnerState] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle');
  const linkRequested = (Array.isArray(params.link) ? params.link[0] : params.link) === '1';
  const postSave = (Array.isArray(params.postSave) ? params.postSave[0] : params.postSave) === '1';
  const autoLinkOpened = useRef(false);
  useEffect(() => { autoLinkOpened.current = false; setLinkOpen(false); }, [id]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setRecord(null);
    setLinkedPerson(null);
    setOwnerState('idle');
    if (!id) {
      setState('missing');
      return () => { active = false; };
    }
    setState('loading');
    void store.getRequirement(id).then(async saved => {
      if (!active) return;
      if (saved?.id !== id) {
        setRecord(null);
        setState('missing');
        return;
      }
      setRecord(saved);
      setState('ready');
      if (!saved.seekerId) return;
      setOwnerState('loading');
      try {
        const person = await store.getPerson(saved.seekerId);
        if (!active) return;
        setLinkedPerson(person?.id === saved.seekerId ? person : null);
        setOwnerState(person?.id === saved.seekerId ? 'ready' : 'missing');
      } catch {
        if (active) {
          setLinkedPerson(null);
          setOwnerState('error');
        }
      }
    }).catch(() => { if (active) { setRecord(null); setState('error'); } });
    return () => { active = false; };
  }, [id, attempt]));

  const matchingReturnToken = Array.isArray(params.matchingReturn) ? params.matchingReturn[0] : params.matchingReturn;
  const back = () => router.canGoBack() ? router.back() : readMatchingReturn(matchingReturnToken)
    ? router.replace(matchingBackRoute(matchingReturnToken) as never)
    : record?.seekerId
    ? router.replace(`/person/${encodeURIComponent(record.seekerId)}` as never)
    : router.replace('/properties' as never);
  const home = () => router.replace('/' as never);
  const openLink = useCallback(async () => {
    if (!record || record.seekerId) return;
    setLinkError('');
    try {
      const people = await store.getPeople();
      setSeekers(people.filter(person => canOwnPropertyRequirement(person)));
      setSeekerSearch('');
      setSelectedSeekerId('');
      setLinkOpen(true);
    } catch {
      setLinkError(language === 'ar' ? 'تعذر تحميل الأشخاص.' : 'People could not be loaded.');
    }
  }, [language, record]);
  useEffect(() => {
    if (state !== 'ready' || !record || record.seekerId || !linkRequested || autoLinkOpened.current) return;
    autoLinkOpened.current = true;
    void openLink();
  }, [linkRequested, openLink, record, state]);
  const confirmLink = async () => {
    if (!record || !selectedSeekerId || linkBusy) return;
    setLinkBusy(true);
    setLinkError('');
    const outcome = await linkRequirementToSeeker({ expected: record, seekerId: selectedSeekerId, store });
    setLinkBusy(false);
    if (outcome.status === 'linked' || outcome.status === 'already_linked') {
      setRecord(outcome.requirement);
      const person = seekers.find(candidate => candidate.id === outcome.requirement.seekerId) ?? null;
      setLinkedPerson(person);
      setOwnerState(person ? 'ready' : 'missing');
      setLinkOpen(false);
      router.setParams({ link: undefined, postSave: undefined });
      return;
    }
    setLinkError(language === 'ar' ? 'تعذر ربط الطلب بالشخص. أعد فتح الطلب وحاول مرة أخرى.' : 'The Requirement could not be linked. Reopen it and try again.');
  };
  const filteredSeekers = seekers.filter(person => {
    const query = normalizeFlexibleSearchText(seekerSearch);
    if (!query) return true;
    return normalizeFlexibleSearchText(`${person.name} ${person.normalizedPhone ?? ''}`).includes(query);
  });
  const edit = () => {
    if (!record) return;
    const href = isWantedStudio(record) && canHydrateStudioRequirement(record)
      ? getStudioRequirementEditHref(record.id)
      : record.seekerId
        ? `/requirement/${encodeURIComponent(record.id)}?seekerId=${encodeURIComponent(record.seekerId)}`
        : `/requirement/${encodeURIComponent(record.id)}`;
    router.push(href as never);
  };
  const requirementIntent = record ? projectRequirementIntent(record, language) : undefined;
  const rows = record && state === 'ready'
    ? compactRequirementRows(record, language, t).map(row => row.field === 'purpose'
      ? { ...row, value: requirementIntent!.label }
      : row)
    : [];
  const direction = isRTL ? 'row-reverse' as const : 'row' as const;
  const align = isRTL ? 'right' as const : 'left' as const;
  const caption = (en: string, ar: string) => language === 'ar' ? ar : en;
  const renderOwnerState = () => {
    if (!record?.seekerId) {
      return (
        <Text testID="requirement-owner-state" style={[styles.identifier, { color: colors.mutedForeground, fontFamily: fonts.medium, textAlign: align }]}>
          {caption('Not linked to a Person yet', 'غير مرتبط بشخص حتى الآن')}
        </Text>
      );
    }
    if (ownerState === 'idle' || ownerState === 'loading') {
      return (
        <Text testID="requirement-owner-loading" style={[styles.identifier, { color: colors.mutedForeground, fontFamily: fonts.medium, textAlign: align }]}>
          {caption('Loading linked Person…', 'جارٍ تحميل الشخص المرتبط…')}
        </Text>
      );
    }
    if (ownerState === 'ready' && linkedPerson) {
      return (
        <TouchableOpacity
          testID="requirement-linked-person"
          accessibilityRole="button"
          onPress={() => router.push(`/person/${encodeURIComponent(linkedPerson.id)}` as never)}
        >
          <Text style={[styles.identifier, { color: colors.primary, fontFamily: fonts.medium, textAlign: align }]}>
            {caption(`From: ${linkedPerson.name}`, `من: ${linkedPerson.name}`)}
          </Text>
        </TouchableOpacity>
      );
    }
    return (
      <Text testID="requirement-owner-state" style={[styles.identifier, { color: colors.destructive, fontFamily: fonts.medium, textAlign: align }]}>
        {ownerState === 'missing'
          ? caption('The linked Person could not be found.', 'تعذر العثور على الشخص المرتبط.')
          : caption('The linked Person could not be loaded.', 'تعذر تحميل الشخص المرتبط.')}
      </Text>
    );
  };
  const sectionLabels: Record<RequirementDetailRow['section'], string> = {
    overview: caption('THE REQUEST', 'الطلب'),
    location: caption('LOCATION', 'الموقع'),
    specifications: caption('SPECIFICATIONS', 'المواصفات'),
    preferences: record && hasOfficeRequirementServices(record.propertyType, record.floorUse) ? caption('PROPERTY SERVICES', 'خدمات العقار') : caption('PREFERENCES', 'التفضيلات'),
    budget: caption('BUDGET', 'الميزانية'),
    notes: caption('NOTES', 'ملاحظات'),
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: 0 }]} >
      <WorkspaceHeader showHome={false} />
      <View style={[styles.header, { flexDirection: direction, borderBottomColor: colors.border }]}>
        <TouchableOpacity testID="requirement-details-back" accessibilityRole="button" accessibilityLabel={t('capture.back')}
          onPress={back} style={[styles.headerAction, { minWidth: 48, minHeight: 48 }]}>
          <Feather name={isRTL ? "corner-up-right" : "corner-up-left"} size={23} color={colors.primary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.foreground, fontFamily: fonts.semiBold }]}>{t('requirements.view')}</Text>
        <TouchableOpacity testID="requirement-details-home" accessibilityRole="button" accessibilityLabel={t('home.title')} onPress={home} style={[styles.headerAction, { minWidth: 48, minHeight: 48 }]}>
          <Feather name="home" size={23} color={colors.primary} />
        </TouchableOpacity>
      </View>
      {state !== 'ready' || !record ? (
        <View style={styles.message} testID={`requirement-details-${state}`}>
          {state === 'loading' ? (
            <>
              <View style={[styles.skeletonTitle, { backgroundColor: colors.border }]} />
              <View style={[styles.skeletonLine, { backgroundColor: colors.border }]} />
              <View style={[styles.skeletonLine, { backgroundColor: colors.border, width: '68%' }]} />
            </>
          ) : (
            <>
              <Text style={[styles.messageTitle, { color: colors.foreground, fontFamily: fonts.bold, textAlign: align }]}>
                {state === 'missing' ? t('requirements.not_found') : caption('Requirement could not be loaded.', 'تعذر تحميل الطلب.')}
              </Text>
              {state === 'error' ? <Button title={t('search.retry')} onPress={() => setAttempt(value => value + 1)} testID="requirement-details-retry" /> : null}
            </>
          )}
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 42 }]}
          testID={`requirement-details-record-${record.id}`}>
          <View style={[styles.hero, { backgroundColor: colors.card, borderColor: colors.primary }]}>
            <Text style={[styles.heroTitle, { color: colors.foreground, fontFamily: fonts.bold, textAlign: align }]}>
                {requirementIntent?.label} · {requirementDisplayType(record, language, key => t(key as Parameters<typeof t>[0]))}
            </Text>
            {renderOwnerState()}
          </View>
          {sections.map(section => {
            const group = rows.filter(row => row.section === section);
            if (!group.length) return null;
            return (
              <View key={section} style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.primary, fontFamily: fonts.semiBold, textAlign: align }]}>
                  {sectionLabels[section]}
                </Text>
                {section === 'preferences' ? <View style={{ gap: 12 }}>
                  <NextReadChips values={group.filter(row => row.field !== 'preferredNearbyServices').flatMap(row =>
                    row.field === 'preferredAmenities'
                      ? row.value.split(language === 'ar' ? '، ' : ', ').map((label, index) => ({ label, testID: index === 0 ? `requirement-details-row-${row.field}` : undefined }))
                      : [{ label: `${row.label} · ${row.value}`, testID: `requirement-details-row-${row.field}` }]
                  )} />
                  {group.filter(row => row.field === 'preferredNearbyServices').map(row => <View key={row.field} testID={`requirement-details-row-${row.field}`} style={{ gap: 8 }}>
                    <Text style={{ color: colors.accent, fontFamily: fonts.semiBold, textAlign: align }}>{row.label}</Text>
                    <NextReadChips values={row.value.split(' · ').map(label => ({ label }))} />
                  </View>)}
                </View> : <View style={[styles.rowGroup, { backgroundColor: colors.card, borderColor: colors.primary, flexDirection: direction, flexWrap: 'wrap' }]}>
                  {group.map((row, index) => (
                    <View key={row.field} testID={`requirement-details-row-${row.field}`}
                      style={[styles.row, { width: section === 'notes' || row.field === 'budget' ? '100%' : '50%', minWidth: 0, paddingVertical: 10, paddingHorizontal: 12 }]}>
                      {section !== 'notes' && <Text style={[styles.rowLabel, { color: colors.mutedForeground, fontFamily: fonts.medium, textAlign: align }]}>{row.label}</Text>}
                      <Text selectable style={[styles.rowValue, { color: colors.foreground, fontFamily: fonts.semiBold, textAlign: align }]}>{row.value}</Text>
                    </View>
                  ))}
                </View>}
              </View>
            );
          })}
          <Modal visible={deleteOpen} transparent animationType="none" onRequestClose={()=>!deleting&&setDeleteOpen(false)}>
            <View style={{flex:1,justifyContent:'center',padding:24,paddingTop:insets.top+24,paddingBottom:insets.bottom+24,backgroundColor:'#00000066'}}>
              <View style={{backgroundColor:colors.card,borderRadius:16,padding:24,gap:16}} accessibilityViewIsModal>
                <Text style={{fontFamily:fonts.bold,fontSize:20,color:colors.foreground,textAlign:align}}>{language==='ar'?'حذف هذا الطلب؟':'Delete this request?'}</Text>
                <Text style={{fontFamily:fonts.regular,color:colors.foreground,textAlign:align}}>{language==='ar'?'بينحذف هذا الطلب من سجلاتك. الشخص والعقارات والطلبات الثانية تبقى محفوظة.':'This request will be removed. Contacts, properties and other requests stay saved.'}</Text>
                {!!deleteError&&<Text accessibilityRole="alert" style={{color:colors.destructive}}>{deleteError}</Text>}
                <Button title={language==='ar'?'رجوع':'Back'} variant="outline" disabled={deleting} onPress={()=>setDeleteOpen(false)}/>
                <Button title={language==='ar'?'حذف الطلب':'Delete request'} testID="requirement-delete-confirm" style={{backgroundColor:colors.destructive,borderColor:colors.destructive}} loading={deleting} disabled={deleting} onPress={()=>void(async()=>{
                  if(deleting)return;setDeleting(true);setDeleteError('');
                  try {
                    const result = await deleteRequirementRecord(store, record);
                    if (result === "stale") {
                      setDeleteError(
                        language === "ar"
                          ? "الطلب تغيّر. أعد فتح التفاصيل وراجع النسخة الحالية قبل الحذف."
                          : "The request changed. Reopen its details before deleting.",
                      );
                      return;
                    }
                    setDeleteOpen(false);
                    router.replace({
                      pathname: "/properties",
                      params: { tab: "requests" },
                    } as never);
                  } catch {
                    setDeleteError(
                      language === "ar"
                        ? "ما اكتمل الحذف. الطلب ما زال محفوظًا؛ حاول مرة ثانية."
                        : "Could not finish deletion. The request is retained; retry.",
                    );
                  } finally {
                    setDeleting(false);
                  }
                })()}/>
              </View>
            </View>
          </Modal>
          {!record.seekerId ? (
            <View style={styles.linkActions}>
              {linkError ? <Text style={{ color: colors.destructive, fontFamily: fonts.medium }}>{linkError}</Text> : null}
              <View style={styles.linkRow}>
              <Button
                title={caption('Request owner', 'صاحب الطلب')}
                onPress={() => void openLink()}
                variant="outline"
                style={{ flex: 1 }}
                testID="requirement-add-person"
              />
                <Button
                  title={caption('Skip', 'تخطي')}
                  onPress={() => router.replace({ pathname: '/properties', params: { tab: 'requests' } } as never)}
                  variant="outline"
                  style={{ flex: 1 }}
                  testID="requirement-link-later"
                />
              </View>
            </View>
          ) : null}
          <View style={[styles.linkRow, {direction:"ltr"}]}>
            <View style={{ flex: 1 }}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={caption('Delete request', 'حذف الطلب')} testID="requirement-delete-action" disabled={deleting||linkBusy} onPress={()=>{setDeleteError('');setDeleteOpen(true);}} style={{width:48,height:48,borderRadius:10,borderWidth:1,borderColor:colors.destructive,alignItems:"center",justifyContent:"center",alignSelf:"flex-start"}}><Feather name="trash-2" size={21} color={colors.destructive}/></TouchableOpacity>
            </View>
            <View style={{ flex: 1 }} />
          </View>
          <CircleRequirementAction key={record.id} requirement={record} unconfirmedCircle={params.unconfirmedCircle} />
          <Button title={caption('Match now', 'مطابقة الآن')} onPress={() => router.push(matchingTarget({ kind: 'requirement', id: record.id }) as never)} testID="requirement-match-now" />
          {!postSave || record.seekerId ? (
            <Button title={t('requirements.edit')} onPress={edit} testID="requirement-details-edit" />
          ) : null}
        </ScrollView>
      )}
      <Modal visible={linkOpen} transparent animationType="fade" onRequestClose={() => setLinkOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.linkSheet, { backgroundColor: colors.card, borderColor: colors.primary }]}>
            <Text style={[styles.messageTitle, { color: colors.foreground, fontFamily: fonts.bold, textAlign: align }]}>
              {caption('Choose a Seeker', 'اختر باحثاً')}
            </Text>
            {seekers.length === 0 ? (
              <Text style={{ color: colors.mutedForeground, fontFamily: fonts.regular, textAlign: align }}>
                {caption('No Seeker Person is available.', 'لا يوجد شخص مصنف كباحث.')}
              </Text>
            ) : (
              <>
                <TextInput
                  value={seekerSearch}
                  onChangeText={setSeekerSearch}
                  placeholder={caption('Search by name or phone', 'ابحث بالاسم أو الرقم')}
                  placeholderTextColor={colors.mutedForeground}
                  accessibilityLabel={caption('Search registered clients', 'بحث العملاء المسجلين')}
                  style={{ minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, color: colors.foreground, textAlign: align }}
                />
                {filteredSeekers.map(person => (
              <TouchableOpacity key={person.id} onPress={() => setSelectedSeekerId(person.id)}
                accessibilityRole="radio" accessibilityState={{ checked: selectedSeekerId === person.id }}
                style={[styles.seekerChoice, { borderColor: selectedSeekerId === person.id ? colors.primary : colors.border }]}>
                <Text style={{ color: colors.foreground, fontFamily: fonts.medium }}>{person.name}</Text>
              </TouchableOpacity>
                ))}
              </>
            )}
            {linkError ? <Text style={{ color: colors.destructive, fontFamily: fonts.medium }}>{linkError}</Text> : null}
            <Button title={caption('Link', 'ربط')} onPress={() => void confirmLink()} disabled={!selectedSeekerId || linkBusy} loading={linkBusy} testID="requirement-confirm-link" />
            <Button title={caption('From phone contacts', 'من جهات الهاتف')} onPress={() => router.push({ pathname: '/person/new', params: { returnRequirementId: record?.id, returnSource: 'phone' } } as never)} variant="outline" testID="requirement-link-phone" />
            <Button title={caption('New client', 'عميل جديد')} onPress={() => router.push({ pathname: '/person/new', params: { returnRequirementId: record?.id } } as never)} variant="outline" testID="requirement-new-person" />
            <Button title={t('capture.cancel')} onPress={() => setLinkOpen(false)} variant="outline" />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, height: 58, borderBottomWidth: StyleSheet.hairlineWidth },
  headerAction: { minWidth: 64, paddingVertical: 12 },
  headerTitle: { fontSize: 15, flex: 1, textAlign: 'center' },
  content: { paddingHorizontal: 18, paddingTop: 14, gap: 16 },
  hero: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 22, paddingVertical: 14, gap: 8 },
  eyebrow: { fontSize: 11, letterSpacing: 1.4 },
  heroTitle: { fontSize: 25, lineHeight: 31 },
  identifier: { fontSize: 14, marginTop: 4 },
  section: { gap: 10 },
  sectionTitle: { fontSize: 11, letterSpacing: 1.2, marginHorizontal: 4 },
  rowGroup: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  row: { paddingHorizontal: 18, paddingVertical: 8, gap: 3 },
  rowLabel: { fontSize: 12 },
  rowValue: { fontSize: 15, lineHeight: 22 },
  message: { paddingHorizontal: 24, paddingTop: 60, gap: 18 },
  messageTitle: { fontSize: 21, lineHeight: 29 },
  skeletonTitle: { width: '50%', height: 26, borderRadius: 6 },
  skeletonLine: { width: '100%', height: 72, borderRadius: 12 },
  linkActions: { gap: 10 },
  linkRow: { flexDirection: 'row', gap: 10 },
  modalBackdrop: { flex: 1, backgroundColor: '#00000066', justifyContent: 'center', padding: 20 },
  linkSheet: { borderWidth: 1, borderRadius: 16, padding: 18, gap: 12 },
  seekerChoice: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, justifyContent: 'center' },
});
