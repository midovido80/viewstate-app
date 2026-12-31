import { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { Text } from '@/components/AppText';
import { Button } from '@/components/Button';
import { useI18n } from '@/contexts/I18nContext';
import { useUserData } from '@/contexts/UserDataContext';
import { generateDomainId } from '@/services/identity';
import { PERSON_CLASSIFICATIONS } from '@/services/people';
import { importPersonCsvRows, parsePersonCsv, type ParsedCsvPersonRow, type PersonCsvImportResult } from '@/services/personCsvImport';
import { nextDesign as n } from '@/constants/nextDesign';

type Stage = 'select' | 'review' | 'result';

export function CsvPersonImportModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { store } = useUserData();
  const { language, fonts, isRTL } = useI18n();
  const [stage, setStage] = useState<Stage>('select');
  const [rows, setRows] = useState<ParsedCsvPersonRow[]>([]);
  const [results, setResults] = useState<readonly PersonCsvImportResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ar = language === 'ar';
  const copy = (arabic: string, english: string) => (ar ? arabic : english);
  const validRows = useMemo(() => rows.filter(row => !row.errors.length), [rows]);

  const reset = () => { setStage('select'); setRows([]); setResults([]); setBusy(false); setError(''); onClose(); };
  const pick = async () => {
    setBusy(true); setError('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'text/plain'],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      const source = asset.file ?? new FileSystem.File(asset.uri);
      const text = await source.text();
      setRows(parsePersonCsv(text, PERSON_CLASSIFICATIONS));
      setStage('review');
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : '';
      setError(code === 'CSV_NAME_PHONE_HEADERS_REQUIRED'
        ? copy('لازم الملف يحتوي أعمدة الاسم والهاتف. الأعمدة الاختيارية: ملاحظات، التصنيفات.', 'The file must include name and phone columns. Optional columns: notes and classifications.')
        : copy('تعذر قراءة ملف CSV. تأكد من الترميز UTF-8 وصف العناوين.', 'Could not read the CSV. Use UTF-8 and include a header row.'));
    } finally { setBusy(false); }
  };
  const save = async () => {
    if (!validRows.length) return;
    setBusy(true); setError('');
    try {
      setResults(await importPersonCsvRows({ rows, store, generateId: generateDomainId }));
      setStage('result');
    } catch {
      setError(copy('تعذر حفظ الأشخاص. لم تُحذف بيانات الملف.', 'Could not save people. The file data was not deleted.'));
    } finally { setBusy(false); }
  };
  const imported = results.filter(result => result.disposition === 'imported').length;
  const duplicates = results.filter(result => result.disposition === 'duplicate').length;
  const invalid = results.filter(result => result.disposition === 'invalid' || result.disposition === 'failed').length;
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={reset}>
    <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0006' }}>
      <View style={{ maxHeight: '90%', backgroundColor: n.white, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 18, gap: 12 }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 20, color: n.ink, textAlign: isRTL ? 'right' : 'left' }}>{copy('استيراد أشخاص من CSV', 'Import people from CSV')}</Text>
        {stage === 'select' && <>
          <Text style={{ color: n.muted, textAlign: isRTL ? 'right' : 'left' }}>{copy('استخدم الأعمدة: name, phone, notes, classifications. افصل التصنيفات بعلامة | أو ;.', 'Use columns: name, phone, notes, classifications. Separate classifications with | or ;.')}</Text>
          <Button title={copy('اختيار ملف CSV', 'Choose CSV file')} onPress={() => void pick()} loading={busy} disabled={busy} testID="csv-person-pick" />
        </>}
        {stage === 'review' && <>
          <Text style={{ color: n.muted, textAlign: isRTL ? 'right' : 'left' }}>{copy(`راجع ${rows.length} صفًا قبل الحفظ. الصفوف غير الصالحة لن تُحفظ.`, `Review ${rows.length} rows before saving. Invalid rows will be skipped.`)}</Text>
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }}>
            {rows.map(row => <View key={row.rowNumber} style={{ borderWidth: 1, borderColor: row.errors.length ? n.red : n.border, borderRadius: 10, padding: 10, gap: 3 }}>
              <Text style={{ fontFamily: fonts.semiBold, textAlign: isRTL ? 'right' : 'left' }}>{row.rowNumber}. {row.name || copy('بدون اسم', 'No name')}</Text>
              <Text style={{ color: n.muted, textAlign: isRTL ? 'right' : 'left' }}>{row.phone || copy('بدون هاتف', 'No phone')} · {row.classifications || copy('بدون تصنيف', 'No classification')}</Text>
              {!!row.notes && <Text style={{ color: n.muted, textAlign: isRTL ? 'right' : 'left' }}>{row.notes}</Text>}
              {!!row.errors.length && <Text style={{ color: n.red, textAlign: isRTL ? 'right' : 'left' }}>{copy('غير صالح: ', 'Invalid: ')}{row.errors.join(', ')}</Text>}
            </View>)}
          </ScrollView>
          <Button title={copy(`حفظ ${validRows.length} شخص`, `Save ${validRows.length} people`)} onPress={() => void save()} loading={busy} disabled={busy || !validRows.length} testID="csv-person-save" />
        </>}
        {stage === 'result' && <>
          <Text style={{ textAlign: isRTL ? 'right' : 'left' }}>{copy(`تم حفظ ${imported} شخص. مكرر: ${duplicates}، غير صالح أو فشل: ${invalid}.`, `${imported} people saved. Duplicates: ${duplicates}; invalid or failed: ${invalid}.`)}</Text>
          <ScrollView style={{ maxHeight: 260 }}>{results.filter(result => result.disposition !== 'imported').map(result => <Text key={result.row.rowNumber} style={{ color: result.disposition === 'duplicate' ? n.muted : n.red, paddingVertical: 4 }}>{copy('الصف ', 'Row ')}{result.row.rowNumber}: {result.disposition}</Text>)}</ScrollView>
        </>}
        {error ? <Text accessibilityRole="alert" style={{ color: n.red, textAlign: isRTL ? 'right' : 'left' }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" onPress={reset} disabled={busy} style={{ alignItems: 'center', padding: 10 }}><Text style={{ color: n.muted }}>{copy('إغلاق', 'Close')}</Text></Pressable>
      </View>
    </View>
  </Modal>;
}
