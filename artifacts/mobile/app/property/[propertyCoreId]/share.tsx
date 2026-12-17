import { incomingImportNative } from '@/services/incomingImportNative';
import * as Crypto from 'expo-crypto';
import { HomeButton } from "@/components/navigation/HomeButton";
import { Text } from "@/components/AppText";
import { StudioShareCard } from '@/components/studio/StudioShareCard';
import { VisualThemeContext } from '@/contexts/VisualThemeContext';
import { pilot2Colors } from '@/constants/pilot2Colors';
import { useGuestAccount } from '@/contexts/GuestAccountContext';
import { useRealAccount } from '@/contexts/RealAccountContext';
import { accountShareSignature } from '@/services/accountOnboarding';
import { propertyMessageStyle, propertyMessageFooter, propertyMessageDetailValue, propertyMessageSelectableDetails, isPropertyDownloadUrl } from '@/services/propertyShareMessage';
import { useUserData } from '@/contexts/UserDataContext';
import { useMatchNotifications } from '@/contexts/MatchNotificationsContext';
import { viewStateTextCard } from '@/services/matchNoticePresentation';
import { Action, AssistantField, AssistantSheet, AssistantText } from '@/components/assistant/ui';
import { formatPropertyDetailValue } from '@/services/propertyDetailPresentation';
import { useScreenInsets } from '@/hooks/useScreenInsets';
import { navigationButtonStyle, navigationButtonTextStyle } from '@/constants/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Share, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Feather } from '@expo/vector-icons';
import { PROPERTY_SHARE_NORMAL_FIELDS, getPropertyShareDetails, PropertyDetailField, Property, PropertyShareSelection, buildPropertySharePreview, createPropertyShareSelection } from '@workspace/property-domain';
import { Button } from '@/components/Button';
import { propertyDetailLabels } from '@/components/PropertyEnrichmentFields';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { useColors } from '@/hooks/useColors';
import { useI18n } from '@/contexts/I18nContext';
import { getAreaById } from '@/constants/kuwait-areas';

import {
  sharePropertyPreview,
} from '@/services/propertySharing';
import { createPropertyPackageShareAdapter } from '@/services/propertySharePackage';
import { Person, personMatchesSearch } from '@/services/people';
import { formatPrice, formatRentalCadence, toEnglishDigits } from '@/constants/market';
import { openAndroidPropertyShareCompose } from '@/services/propertyShareIntent';

function CheckRow({
  checked,
  title,
  subtitle,
  onPress,
  testID,
  isRTL,
  colors,
  fonts,
  forceLTR = false,
  disabled = false,
}: {
  checked: boolean;
  title: string;
  subtitle?: string;
  onPress: () => void;
  testID: string;
  isRTL: boolean;
  colors: ReturnType<typeof useColors>;
  fonts: ReturnType<typeof useI18n>['fonts'];
  forceLTR?: boolean;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityState={{ checked, disabled }}
      testID={testID}
      style={[styles.row, { borderColor: colors.border, flexDirection: isRTL ? 'row-reverse' : 'row' }]}
    >
      <View style={[styles.checkIndicator, { borderColor: checked ? colors.primary : colors.border, backgroundColor: checked ? colors.primary : colors.card }]}>
        {checked ? <Feather name="check" size={15} color={colors.primaryForeground} /> : null}
      </View>
      <View style={styles.rowLabel}>
        <Text style={{
          color: colors.foreground,
          fontFamily: fonts.medium,
          textAlign: forceLTR ? 'left' : isRTL ? 'right' : 'left',
          writingDirection: forceLTR ? 'ltr' : isRTL ? 'rtl' : 'ltr',
        }}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, {
            color: colors.mutedForeground,
            fontFamily: fonts.regular,
            textAlign: 'left',
            writingDirection: 'ltr',
          }]}>{subtitle}</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export default function PropertyShareScreen() {
  const { store, media } = useUserData();
  const { access } = media;
  const account = useRealAccount(), guest = useGuestAccount();
  const signature = (include: boolean) => account ? accountShareSignature(account.profile, include, language) : include && guest ? '\n\n' + [language === 'ar' ? 'للتواصل' : 'Contact', guest.identity.name, guest.identity.phone].filter(Boolean).join('\n') : '';
  const [includeMyDetails, setIncludeMyDetails] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [excludedDetails, setExcludedDetails] = useState<PropertyDetailField[]>([]);
  const [recipientPicker, setRecipientPicker] = useState(false);
  const [recipientQuery, setRecipientQuery] = useState('');
  const [recipientOptions, setRecipientOptions] = useState<Person[]>([]);
  const [recipientError, setRecipientError] = useState(false);
  const params = useLocalSearchParams<{ propertyCoreId?: string | string[]; matchNoticeId?: string; recipientId?: string }>();
  const rawId = params.propertyCoreId;
  const recipientId = typeof params.recipientId === 'string' ? params.recipientId : undefined;
  const noticeId = typeof params.matchNoticeId === 'string' ? params.matchNoticeId : undefined;
  const notifications = useMatchNotifications(), notificationsRef = useRef(notifications); notificationsRef.current = notifications;
  const [recipient, setRecipient] = useState<Person | null>(null);
  const [matchReady, setMatchReady] = useState(!noticeId && !recipientId);
  const [followupPrompt, setFollowupPrompt] = useState(false);
  const [shareFormat, setShareFormat] = useState<'viewstate' | 'message'>('message');
  const shareFlight = useRef(false);
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter(); const baseColors = useColors(); const insets = useScreenInsets(); const { t, language, fonts, isRTL } = useI18n();
  const [property, setProperty] = useState<Property | null>(null);
  const studio = property?.typeDetails?.propertyType === 'apartment' && property.typeDetails.apartmentSubtype === 'studio';
  const colors = studio ? { ...baseColors, ...pilot2Colors } : baseColors;
  const [selection, setSelection] = useState<PropertyShareSelection | null>(null);
  const [error, setError] = useState('');
  const [contacts, setContacts] = useState<Person[]>([]);
  const [sharing, setSharing] = useState(false);
  const [shareOpened, setShareOpened] = useState(false);
  const [packageProgress,setPackageProgress]=useState<{stage:'reading'|'packaging'|'opening';percent:number}|null>(null);
  const packageCancelled=useRef(false);
  const nativeOperation=useRef('');
  useFocusEffect(useCallback(()=>()=>{packageCancelled.current=true;if(nativeOperation.current)incomingImportNative?.cancelSharePackage?.(nativeOperation.current)},[access]));
  const [fileTransport,setFileTransport]=useState<'files'|'zip'>('files');
  const directAvailable=Platform.OS==='android'&&!!incomingImportNative?.shareReviewedFiles&&!!access;
  useEffect(()=>{const listener=incomingImportNative?.addListener('sharePackageProgress',event=>{if(event.operation===nativeOperation.current&&['reading','packaging'].includes(String(event.stage))&&typeof event.percent==='number')setPackageProgress({stage:event.stage as 'reading'|'packaging',percent:event.percent})});return()=>{listener?.remove();if(nativeOperation.current)incomingImportNative?.cancelSharePackage?.(nativeOperation.current)}},[access]);
  useEffect(()=>()=>{packageCancelled.current=true},[access]);
  const shareT = (key: string) => t(key as any);
  useEffect(() => {
    let active = true; setMatchReady(!noticeId && !recipientId); setRecipient(null); setRecipientPicker(false); setRecipientOptions([]);
    if (noticeId) void notificationsRef.current.resolve(noticeId).then(({ match }) => {
      if (!active) return;
      if (match.result.propertyId !== id) throw new Error('MATCH_PROPERTY_MISMATCH');
      setRecipient(match.person); setMatchReady(true);
    }).catch(() => { if (active) setError(language === 'ar' ? 'تعذر تأكيد المطابقة؛ ارجع للإشعارات وحدّثها.' : 'Match could not be confirmed. Return to Notifications and refresh.'); });
    if (!noticeId && recipientId) void store.getPeople().then(people => {
      if (!active) return;
      const person = people.find(person => person.id === recipientId);
      if (!person) throw Error('RECIPIENT_UNAVAILABLE');
      setRecipient(person); setMatchReady(true);
    }).catch(() => { if (active) setError(language === 'ar' ? 'تعذر تحميل العميل. ارجع للمطابقة وأعد المحاولة.' : 'The client could not load. Return to Matching and retry.'); });
    return () => { active = false; };
  }, [id, noticeId, recipientId, language, store]);

  useEffect(() => {
    let active = true;
    if (id) void store.getProperty(id).then(value => {
      if (!active) return;
      if (!value) throw new Error('missing');
      setProperty(value);
      setSelection(createPropertyShareSelection(value));
      setExcludedDetails([]);
    }).catch(() => { if (active) setError(t('edit.not_found')); });
    return () => { active = false; };
  }, [id, store, t]);
  useEffect(() => {
    if (!property) return;
    void Promise.all([
      store.getLinksForProperty(property.core.id),
      store.getPeople(),
    ])
      .then(([links, people]) => {
        setContacts(people.filter(person =>
          links.some(link => link.personId === person.id && !!person.displayPhone),
        ));
      })
      .catch(() => setContacts([]));
  }, [property]);
  const previewResult = useMemo(() => {
    if (!property || !selection) return { preview: null, failed: false };
    try {
      const area = getAreaById(property.core.locationArea.id);
      const areaName = area?.[language] ?? property.core.locationArea.id;
      const typeName = t(`propertyType.${property.core.propertyType}` as any);
      const builtPreview = buildPropertySharePreview({
        property, selection,
        availableAttachments: (property.attachments ?? []).map(item => ({ id: item.id, propertyCoreId: property.core.id })),
        privateLocation: { paci: property.locationEnrichment?.paciNumber?.value, mapsLink: property.locationEnrichment?.mapsLink?.value },
        contacts: contacts.filter(person => !!person.displayPhone).map(person => ({ id: person.id, name: person.name, phone: toEnglishDigits(person.displayPhone) })),
        labels: { propertyType: t('detail.type'), transaction: t('detail.transaction'), price: t('detail.price'), area: t('detail.area'), typeDetails: shareT('share.property_details'), description: t('enrich.description'), ownerSource: shareT('share.owner_source'), exactLocation: shareT('share.exact_location'), paci: t('enrich.paci'), mapsLink: t('enrich.maps_link'), personContact: shareT('share.contact') },
        detailLabels: Object.fromEntries(Object.entries(propertyDetailLabels).map(([field, labels]) => [field, labels[language === 'ar' ? 1 : 0]])),
        formattedDetailValues: Object.fromEntries(getPropertyShareDetails(property).map(({ field, value }) => {
          const formatted = formatPropertyDetailValue(field, value, language);
          return [field, shareFormat === 'message' ? propertyMessageDetailValue(field, formatted, language) : formatted];
        })),
        detailValueLabels: {
          true: t('enrich.yes'),
          false: t('enrich.no'),
          residential: t('enrich.residential'),
          commercial: t('enrich.commercial'),
          unfurnished: t('enrich.furnishing.unfurnished'),
          semi_furnished: t('enrich.furnishing.semi_furnished'),
          furnished: t('enrich.furnishing.furnished'),
          studio: shareT('share.apartment_subtype.studio'),
          standard_apartment: shareT('share.apartment_subtype.standard_apartment'),
          duplex: shareT('share.apartment_subtype.duplex'),
        },
        normalValueLabels: {
          [property.core.propertyType]: t(`propertyType.${property.core.propertyType}` as any),
          [property.activeOffer.transaction]: t(`transaction.${property.activeOffer.transaction}` as any),
          [property.core.locationArea.id]: area?.[language] ?? property.core.locationArea.id,
        },
        formattedPrice: formatPrice(
          property.activeOffer.transaction === 'sale' ? property.activeOffer.salePrice.amount : property.activeOffer.rentalPrice.amount,
          property.activeOffer.transaction === 'sale' ? property.activeOffer.salePrice.currencyCode : property.activeOffer.rentalPrice.currencyCode,
          language,
        ),
        rentalCadence: property.activeOffer.transaction === 'rent'
          ? formatRentalCadence(property.activeOffer.rentalPeriodId, t as (key: string) => string)
          : t('price.cadence.monthly'),
        attribution: shareFormat === 'viewstate' ? shareT('share.attribution') : '',
        messageStyle: shareFormat === 'message' || studio
          ? propertyMessageStyle(property, selection, language, typeName, areaName, excludedDetails)
          : undefined,
      });
      const sender = includeMyDetails ? account?.profile ?? guest?.identity : undefined;
      const body = toEnglishDigits(builtPreview.text);
      const text = shareFormat === 'viewstate'
        ? viewStateTextCard(toEnglishDigits(builtPreview.text + signature(includeMyDetails)), language)
        : body ? body + propertyMessageFooter(
          language,
          sender && { name: 'display_name' in sender ? sender.display_name : sender.name, phone: sender.phone ? toEnglishDigits(sender.phone) : undefined },
          recipient?.classifications.includes('broker') ?? false,
          process.env.EXPO_PUBLIC_VIEWSTATE_DOWNLOAD_URL,
        ) : '';
      return {
        preview: { ...builtPreview, text },
        failed: false,
      };
    } catch {
      return { preview: null, failed: true };
    }
  }, [property, selection, t, language, contacts, shareFormat, account?.profile, guest?.identity, includeMyDetails, recipient, excludedDetails]);
  const preview = previewResult.preview;
  const fileAdapter = useMemo(() => {
    if (!property || !selection) return undefined;
    const selectedCover = (property.attachments ?? []).find(item =>
      item.isCover && item.kind === 'image' && selection.attachmentIds.includes(item.id));
    return createPropertyPackageShareAdapter(
      property.attachments ?? [],
      async uri => {
        if (!await Sharing.isAvailableAsync()) throw new Error('LOCAL_FILE_SHARING_UNAVAILABLE');
        account?.assertActive();
        await Sharing.shareAsync(uri, { mimeType: 'application/zip', dialogTitle: t('share.send') });
      },
      Platform.OS === 'ios' && selectedCover ? {
        attachmentId: selectedCover.id,
        shareWithText: async ({ uri, text }) => {
          account?.assertActive();
          await Share.share({ message: text, url: uri });
        },
      } : undefined,
      access,
      {
        ...(directAvailable&&fileTransport==='files'?{directShare:async(text:string,files:readonly {uri:string;mimeType:string}[])=>{access?.assertActive();await incomingImportNative!.shareReviewedFiles!(access!.cacheDirectory,text,JSON.stringify(files))}}:{}),
        ...(incomingImportNative?.prepareSharePackage&&access?{nativePrepare:async(text:string,files:readonly {uri:string;mimeType:string}[])=>{access.assertActive();try{return await incomingImportNative!.prepareSharePackage!(access.cacheDirectory,text,JSON.stringify(files),nativeOperation.current)}catch(error){const message=(error as Error).message;if(message.includes('PROPERTY_SHARE_CANCELLED'))throw Error('PROPERTY_SHARE_CANCELLED');if(message.includes('PROPERTY_PACKAGE_TOO_LARGE'))throw Error('PROPERTY_PACKAGE_TOO_LARGE');throw error}}}:{}),
        assertNotCancelled:()=>{if(packageCancelled.current)throw Error('PROPERTY_SHARE_CANCELLED')},
        onProgress:(stage,percent)=>setPackageProgress(previous=>previous?.stage===stage&&previous.percent===percent?previous:{stage,percent}),
        ...(Platform.OS==='web'?{
          readFile:async(uri:string)=>{const blob=await media.createIndexedDbWebAttachmentBlobStore().get(uri);if(!blob)throw Error('ATTACHMENT_FILE_MISSING');if(blob.size>50*1024*1024)throw Error('PROPERTY_PACKAGE_TOO_LARGE');return blob.arrayBuffer()},
          shareBytes:async(bytes:Uint8Array)=>{
            access?.assertActive();
            const file=new File([bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer],'viewstate-property.zip',{type:'application/zip'});
            if(navigator.canShare?.({files:[file]}))await navigator.share({files:[file]});
            else {const url=URL.createObjectURL(file);try{const link=document.createElement('a');link.href=url;link.download=file.name;link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),60000)}}
          },
        }:{}),
      },
    );
  }, [property, selection, t, account, access, media, directAvailable, fileTransport]);
  if (!property || !selection) return <View style={[styles.center, { backgroundColor: colors.background }]}><Text style={{ color: colors.foreground }}>{error || t('edit.loading')}</Text></View>;
  const shareDetails = studio ? propertyMessageSelectableDetails(property) : getPropertyShareDetails(property);
  const openRecipientPicker = () => {
    setRecipientQuery('');
    setRecipientError(false);
    setRecipientOptions([]);
    setRecipientPicker(true);
    void store.getPeople().then(setRecipientOptions).catch(() => setRecipientError(true));
  };
  const selectedAttachments = (property.attachments ?? []).filter(item => selection.attachmentIds.includes(item.id));
  const hasShareableContent = !!preview && (preview.text.length > 0 || preview.attachmentIds.length > 0);
  const runShare = async () => {
    if (!preview || !hasShareableContent || sharing || shareFlight.current || !matchReady) return;
    shareFlight.current = true; packageCancelled.current=false;nativeOperation.current=Crypto.randomUUID();setPackageProgress(null);setSharing(true); setShareOpened(false);
    setError('');
    try {
      account?.assertActive();
      if (noticeId) {
        const current = await notificationsRef.current.resolve(noticeId);
        if (current.match.result.propertyId !== id) throw new Error('MATCH_PROPERTY_MISMATCH');
      }
      await sharePropertyPreview(preview, fileAdapter, text => { account?.assertActive(); return Share.share({ message: text }); });
      setShareOpened(true);
      if (noticeId && recipient) setFollowupPrompt(true);
    } catch(error) {
      setError((error as Error).message==='PROPERTY_SHARE_CANCELLED'?(language==='ar'?'تم إلغاء تجهيز المشاركة. العقار والمرفقات باقية.':'Share preparation cancelled. Property and attachments are retained.'):(error as Error).message==='PROPERTY_PACKAGE_TOO_LARGE'?(language==='ar'?'الباقة كبيرة. اختر حتى ٢٠ مرفقًا، ٥٠ ميجابايت للملف و٦٠ ميجابايت إجمالًا.':'Package too large: up to 20 files, 50 MB per file and 60 MB total.'):t('share.failed'));
    } finally {
      shareFlight.current = false; setSharing(false);
    }
  };
  const toggleAttachment = (attachmentId: string) => { if (shareFlight.current) return; setSelection(current => current && ({ ...current, attachmentIds: current.attachmentIds.includes(attachmentId) ? current.attachmentIds.filter(id => id !== attachmentId) : [...current.attachmentIds, attachmentId] })); };
  const toggleNormal = (field: PropertyShareSelection['normalFields'][number]) => { if (shareFlight.current) return; setSelection(current => current && ({ ...current, normalFields: current.normalFields.includes(field) ? current.normalFields.filter(item => item !== field) : [...current.normalFields, field] })); };
  const toggleSensitive = (name: 'discloseOwnerSource' | 'discloseExactLocation' | 'disclosePaci' | 'discloseMapsLink') => { if (shareFlight.current) return; setSelection(current => current && ({ ...current, [name]: !current[name] })); };
  const toggleContact = (contactId: string) => { if (shareFlight.current) return; setSelection(current => current && ({ ...current, personContactIds: current.personContactIds.includes(contactId) ? current.personContactIds.filter(id => id !== contactId) : [...current.personContactIds, contactId] })); };
  const normalLabel = (field: PropertyShareSelection['normalFields'][number]) => ({
    property_type: t('detail.type'),
    transaction: t('detail.transaction'),
    price: t('detail.price'),
    area: t('detail.area'),
    type_details: shareT('share.property_details'),
    description: t('enrich.description'),
  })[field];
  const sensitive = [
    ['discloseOwnerSource', shareT('share.owner_source'), !!property.core.ownerSource],
    ['discloseExactLocation', shareT('share.exact_location'), !!property.core.exactLocation],
    ['disclosePaci', t('enrich.paci'), !!property.locationEnrichment?.paciNumber],
    ['discloseMapsLink', t('enrich.maps_link'), !!property.locationEnrichment?.mapsLink],
  ] as const;
  return <VisualThemeContext.Provider value={studio ? "pilot2" : baseColors.pilot2 ? "pilot2" : "classic"}><View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
    <View style={[styles.header, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}><TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t('capture.back')} testID="share-back" style={navigationButtonStyle}><Text style={[navigationButtonTextStyle, { fontFamily: fonts.semiBold }]}>{t('capture.back')}</Text></TouchableOpacity><Text accessibilityRole="header" style={{ color: colors.foreground, fontFamily: fonts.bold, textAlign: isRTL ? 'right' : 'left' }}>{t('detail.share')}</Text><HomeButton /></View>
    <KeyboardAwareScrollViewCompat contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      {!noticeId && !recipientId ? <Action
        label={recipient ? recipient.name : language === 'ar' ? 'اختيار مستلم' : 'Choose recipient'}
        icon="user" onPress={openRecipientPicker} disabled={sharing} testID="share-recipient" />
        : recipient ? <AssistantText bold>{recipient.name}</AssistantText> : null}
      {recipient?.classifications.includes('broker') && shareFormat === 'message'
        && !isPropertyDownloadUrl(process.env.EXPO_PUBLIC_VIEWSTATE_DOWNLOAD_URL)
        ? <AssistantText muted>{language === 'ar' ? 'رابط تحميل ViewState غير متاح حاليًا.' : 'The ViewState download link is currently unavailable.'}</AssistantText> : null}
      <View style={studio ? { gap: 8 } : { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16, gap: 8 }}>
      {!studio ? <Text style={[styles.heading, { color: colors.foreground, fontFamily: fonts.bold, textAlign: isRTL ? 'right' : 'left' }]}>{t('share.preview')}</Text> : null}
      {studio ? <StudioShareCard text={preview?.text || (previewResult.failed ? t('share.preview_unavailable') : t('share.select_content'))} /> : <Text selectable testID="share-preview" style={[styles.preview, { color: colors.foreground, backgroundColor: colors.card, borderColor: colors.border, textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' }]}>{preview?.text || (previewResult.failed ? t('share.preview_unavailable') : t('share.select_content'))}</Text>}
        {selectedAttachments.length ? <View testID="share-preview-attachments" style={styles.selectedAttachments}>
          <Text style={{ color: colors.mutedForeground, textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' }}>{shareT('share.attachments_selected').replace('{count}', toEnglishDigits(String(selectedAttachments.length)))}</Text>
          {selectedAttachments.map(item => <Text key={item.id} style={{ color: colors.foreground, textAlign: isRTL ? 'right' : 'left', writingDirection: 'ltr' }}>{toEnglishDigits(item.originalName)}</Text>)}
        </View> : null}
      </View>
      {!studio ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Action label="ViewState" icon="file-text" tone={shareFormat === 'viewstate' ? 'primary' : 'secondary'} onPress={() => setShareFormat('viewstate')} disabled={sharing} testID="share-viewstate-card" />
        <Action label={language === 'ar' ? 'تطبيقات الهاتف' : 'Phone apps'} icon="share-2" tone={shareFormat === 'message' ? 'primary' : 'secondary'} onPress={() => setShareFormat('message')} disabled={sharing} testID="share-phone-apps" />
      </View> : null}
      {directAvailable&&selectedAttachments.length>0?<View style={{flexDirection:isRTL?'row-reverse':'row',gap:8}}><Button style={{flex:1}} title={language==='ar'?'مشاركة الملفات مباشرة':'Share files directly'} variant={fileTransport==='files'?'primary':'outline'} disabled={sharing} testID="share-direct-files" onPress={()=>setFileTransport('files')}/><Button style={{flex:1}} title={language==='ar'?'باقة ZIP':'ZIP package'} variant={fileTransport==='zip'?'primary':'outline'} disabled={sharing} testID="share-zip-package" onPress={()=>setFileTransport('zip')}/></View>:null}
      <Button title={language === 'ar' ? 'خيارات المشاركة' : 'Sharing options'} variant="outline" testID="share-options" onPress={() => setOptionsOpen(!optionsOpen)} />
      {optionsOpen ? <>
      <Text style={[styles.heading, { color: colors.foreground, fontFamily: fonts.bold, textAlign: isRTL ? 'right' : 'left' }]}>{t('share.normal_fields')}</Text>
      {account || guest ? <CheckRow disabled={sharing} checked={includeMyDetails} title={language === 'ar' ? 'إظهار بيانات التواصل الخاصة بي' : 'Include my contact details'} subtitle={account ? account.profile.display_name + ' • ' + account.profile.phone : guest?.identity.name} onPress={() => setIncludeMyDetails(v => !v)} testID="share-my-contact" isRTL={isRTL} colors={colors} fonts={fonts} /> : null}
      {PROPERTY_SHARE_NORMAL_FIELDS.map(field => <CheckRow disabled={sharing} key={field} checked={selection.normalFields.includes(field)} title={normalLabel(field)} onPress={() => toggleNormal(field)} testID={`share-normal-${field}`} isRTL={isRTL} colors={colors} fonts={fonts} />)}
      {(shareFormat === 'message' || studio) && selection.normalFields.includes('type_details') && shareDetails.map(({ field }) => (
        <CheckRow disabled={sharing} key={field} checked={!excludedDetails.includes(field)}
          title={propertyDetailLabels[field]?.[language === 'ar' ? 1 : 0] ?? field}
          onPress={() => setExcludedDetails(current => current.includes(field)
            ? current.filter(item => item !== field) : [...current, field])}
          testID={`share-detail-${field}`} isRTL={isRTL} colors={colors} fonts={fonts} />
      ))}
      <Text style={[styles.heading, { color: colors.foreground, fontFamily: fonts.bold, textAlign: isRTL ? 'right' : 'left' }]}>{t('share.attachments')}</Text>
      {(property.attachments ?? []).map(item => <CheckRow disabled={sharing} key={item.id} checked={selection.attachmentIds.includes(item.id)} title={toEnglishDigits(item.originalName)} onPress={() => toggleAttachment(item.id)} testID={`share-attachment-${item.id}`} isRTL={isRTL} colors={colors} fonts={fonts} forceLTR />)}
      <Text style={[styles.heading, { color: colors.foreground, fontFamily: fonts.bold, textAlign: isRTL ? 'right' : 'left' }]}>{t('share.sensitive')}</Text>
      {sensitive.filter(([, , exists]) => exists).map(([name, label]) => <CheckRow disabled={sharing} key={name} checked={selection[name]} title={label} onPress={() => toggleSensitive(name)} testID={`share-${name}`} isRTL={isRTL} colors={colors} fonts={fonts} />)}
       {contacts.length ? <><Text style={[styles.heading, { color: colors.foreground, fontFamily: fonts.bold, textAlign: isRTL ? 'right' : 'left' }]}>{shareT('share.contacts')}</Text>{contacts.map(contact => <CheckRow disabled={sharing} key={contact.id} checked={selection.personContactIds.includes(contact.id)} title={contact.name} subtitle={toEnglishDigits(contact.displayPhone)} onPress={() => toggleContact(contact.id)} testID={`share-contact-${contact.id}`} isRTL={isRTL} colors={colors} fonts={fonts} />)}</> : null}
        {(Platform.OS === 'android' || Platform.OS === 'ios') && !noticeId ? <>
           <Button title={shareT('share.whatsapp')} testID="share-whatsapp" disabled={!hasShareableContent || sharing || !matchReady} variant="whatsapp" onPress={() => { if (!preview || !hasShareableContent || sharing) return; if (preview.attachmentIds.length) { setError(shareT('share.attachments_system_only')); return; } setError(''); void openAndroidPropertyShareCompose(preview.text).catch(() => setError(shareT('share.whatsapp_unavailable'))); }} />
        </> : null}

      </> : null}
      <Text testID="share-delivery-boundary" style={{ color: colors.mutedForeground, textAlign: isRTL ? 'right' : 'left' }}>{language === 'ar' ? (shareOpened ? 'تم تجهيز المشاركة. أكمل الإرسال أو التنزيل في الوجهة المختارة؛ لم يتم تأكيد الاستلام.' : 'المشاركة الخارجية لا تؤكد الإرسال أو الاستلام. يمكن استيراد باقة ZIP كمسودة خاصة من تبويب الاستيراد.') : (shareOpened ? 'Sharing prepared. Complete sending or downloading in the selected destination; receipt is not confirmed.' : 'External sharing does not confirm sending or receipt. Import a ZIP package as a private draft from the Import tab.')}</Text>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{error}</Text> : null}
    </KeyboardAwareScrollViewCompat>
    <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 16), borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.background }}>
        {sharing&&packageProgress?<View testID="share-package-progress" style={{gap:6,paddingBottom:8}}><Text accessibilityLiveRegion="polite" style={{color:colors.foreground,textAlign:isRTL?'right':'left'}}>{packageProgress.stage==='opening'?(language==='ar'?'الملفات جاهزة؛ جارٍ فتح المشاركة…':'Files ready; opening sharing…'):(packageProgress.stage==='reading'?(language==='ar'?'قراءة المرفقات':'Reading attachments'):(language==='ar'?'تجهيز الباقة':'Preparing package'))+' '+packageProgress.percent+'%'}</Text>{packageProgress.stage!=='opening'?<Button title={language==='ar'?'إلغاء التجهيز':'Cancel preparation'} variant="outline" onPress={()=>{packageCancelled.current=true;if(nativeOperation.current)incomingImportNative?.cancelSharePackage?.(nativeOperation.current)}} testID="cancel-package-preparation"/>:null}</View>:null}
        <View style={{ direction: 'ltr', flexDirection: isRTL ? 'row-reverse' : 'row', gap: 12 }}>
          <Button style={{ flex: 1 }} title={Platform.OS === 'android' || studio ? shareT('share.system_share') : t('share.send')} testID="share-send" disabled={!hasShareableContent || sharing || !matchReady} loading={sharing} onPress={() => void runShare()} />
          {studio ? <Button style={{ flex: 1 }} title={shareFormat === 'viewstate' ? 'ViewState ✓' : 'ViewState'} variant="outline" testID="share-viewstate-card" disabled={sharing} onPress={() => setShareFormat(current => current === 'viewstate' ? 'message' : 'viewstate')} /> : null}
        </View>
    </View>
    {recipientPicker && <AssistantSheet title={language === 'ar' ? 'اختيار مستلم' : 'Choose recipient'} onClose={() => setRecipientPicker(false)}>
      <AssistantField label={language === 'ar' ? 'البحث بالاسم أو الرقم' : 'Search by name or number'}
        value={recipientQuery} onChangeText={setRecipientQuery} />
      <Action label={language === 'ar' ? 'بدون مستلم محدد' : 'No selected recipient'} onPress={() => {
        setRecipient(null); setRecipientPicker(false);
      }} />
      {recipientError ? <AssistantText>{language === 'ar' ? 'تعذر تحميل الأشخاص.' : 'Could not load people.'}</AssistantText> : null}
      {recipientOptions.filter(person => personMatchesSearch(person, recipientQuery)).map(person => (
        <Action key={person.id} label={`${person.name} · ${person.displayPhone}${person.classifications.includes('broker')
          ? language === 'ar' ? ' · وسيط عقاري' : ' · Broker' : ''}`} onPress={() => {
          setRecipient(person); setRecipientPicker(false);
        }} />
      ))}
    </AssistantSheet>}
    {followupPrompt && <AssistantSheet title={language === 'ar' ? 'متابعة العميل' : 'Client follow-up'} onClose={() => setFollowupPrompt(false)}>
      <AssistantText>{language === 'ar' ? 'تقدر تضيف تذكير مرتبط بالعميل والعقار. تأكيد الإرسال موجود في التطبيق اللي شاركت منه.' : 'You can add a reminder linked to this client and property. Check the sharing app for delivery status.'}</AssistantText>
      <Action label={language === 'ar' ? 'إضافة متابعة' : 'Add follow-up'} icon="calendar" tone="primary" onPress={() => {
        setFollowupPrompt(false);
        if (recipient && id) router.push({ pathname: '/', params: { followupPersonId: recipient.id, followupPropertyId: id } } as never);
      }} />
      <Action label={language === 'ar' ? 'لاحقًا' : 'Later'} tone="quiet" onPress={() => setFollowupPrompt(false)} />
    </AssistantSheet>}
  </View></VisualThemeContext.Provider>;
}
const styles = StyleSheet.create({ container: { flex: 1 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center' }, header: { minHeight: 56, justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18 }, content: { padding: 18, gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center' }, heading: { fontSize: 17, marginTop: 10 }, note: { lineHeight: 19 }, row: { minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, alignItems: 'center', gap: 10 }, checkIndicator: { width: 22, height: 22, borderWidth: 1, borderRadius: 5, alignItems: 'center', justifyContent: 'center' }, rowLabel: { flex: 1 }, rowSubtitle: { marginTop: 2 }, preview: { paddingVertical: 8, minHeight: 90, lineHeight: 24 }, selectedAttachments: { gap: 3 } });
