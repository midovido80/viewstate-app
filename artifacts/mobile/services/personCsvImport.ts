import { createPerson, type Person, type PersonClassification, type PersonStore } from './people';

export const PERSON_CSV_HEADERS = ['name', 'phone', 'notes', 'classifications'] as const;

const headerAliases: Record<string, keyof CsvPersonRow> = {
  name: 'name', fullname: 'name', 'full name': 'name', 'الاسم': 'name', 'اسم': 'name',
  phone: 'phone', mobile: 'phone', telephone: 'phone', 'رقم الهاتف': 'phone', 'الهاتف': 'phone',
  notes: 'notes', note: 'notes', remarks: 'notes', 'ملاحظات': 'notes', 'ملاحظة': 'notes',
  classifications: 'classifications', classification: 'classifications', roles: 'classifications', role: 'classifications',
  'التصنيفات': 'classifications', 'التصنيف': 'classifications', 'الصفة': 'classifications',
};

export interface CsvPersonRow {
  readonly name: string;
  readonly phone: string;
  readonly notes: string;
  readonly classifications: string;
}

export interface ParsedCsvPersonRow extends CsvPersonRow {
  readonly rowNumber: number;
  readonly errors: readonly string[];
}

function cleanHeader(value: string): string {
  return value.trim().replace(/^\uFEFF/, '').toLocaleLowerCase().replace(/[_-]+/g, ' ');
}

function parseRecords(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const character = source[i];
    if (character === '"') {
      if (quoted && source[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = !quoted;
    } else if (!quoted && (character === ',' || character === ';' || character === '\t')) {
      row.push(cell); cell = '';
    } else if (!quoted && (character === '\n' || character === '\r')) {
      if (character === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
    } else cell += character;
  }
  if (quoted) throw new Error('CSV_UNCLOSED_QUOTE');
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

function classificationValues(value: string): string[] {
  return value.split(/[|;]/).map(item => item.trim()).filter(Boolean);
}

export function parsePersonCsv(source: string, allowed: readonly PersonClassification[]): ParsedCsvPersonRow[] {
  const records = parseRecords(source);
  if (records.length < 2) throw new Error('CSV_HEADER_REQUIRED');
  const headers = records[0].map(cleanHeader);
  const columns = headers.map(header => headerAliases[header]);
  if (!columns.includes('name') || !columns.includes('phone')) throw new Error('CSV_NAME_PHONE_HEADERS_REQUIRED');
  const allowedSet = new Set(allowed);
  return records.slice(1).map((values, index) => {
    const row = { name: '', phone: '', notes: '', classifications: '' };
    columns.forEach((column, columnIndex) => {
      if (column) row[column] = values[columnIndex]?.trim() ?? '';
    });
    const errors: string[] = [];
    if (!row.name) errors.push('PERSON_NAME_REQUIRED');
    if (!row.phone) errors.push('PERSON_PHONE_REQUIRED');
    const classifications = classificationValues(row.classifications);
    if (!classifications.length) errors.push('PERSON_CLASSIFICATION_REQUIRED');
    else if (classifications.some(value => !allowedSet.has(value as PersonClassification))) errors.push('INVALID_PERSON_CLASSIFICATION');
    return { ...row, rowNumber: index + 2, errors };
  });
}

export interface PersonCsvImportResult {
  readonly row: ParsedCsvPersonRow;
  readonly disposition: 'imported' | 'duplicate' | 'invalid' | 'failed';
  readonly message?: string;
  readonly person?: Person;
}

export async function importPersonCsvRows(input: {
  readonly rows: readonly ParsedCsvPersonRow[];
  readonly store: Pick<PersonStore, 'getPeople' | 'savePerson'>;
  readonly generateId: () => string;
}): Promise<readonly PersonCsvImportResult[]> {
  const knownPhones = new Set((await input.store.getPeople()).map(person => person.normalizedPhone));
  const seen = new Set<string>();
  const results: PersonCsvImportResult[] = [];
  for (const row of input.rows) {
    if (row.errors.length) { results.push({ row, disposition: 'invalid', message: row.errors.join(',') }); continue; }
    let person: Person;
    try {
      person = createPerson({ id: input.generateId(), name: row.name, displayPhone: row.phone, notes: row.notes, classifications: classificationValues(row.classifications) as PersonClassification[] });
    } catch (error) {
      results.push({ row, disposition: 'invalid', message: error instanceof Error ? error.message : 'PERSON_INVALID' });
      continue;
    }
    if (knownPhones.has(person.normalizedPhone) || seen.has(person.normalizedPhone)) { results.push({ row, disposition: 'duplicate', person }); continue; }
    seen.add(person.normalizedPhone);
    try {
      const saved = await input.store.savePerson(person);
      if (saved.id !== person.id) { results.push({ row, disposition: 'duplicate', person: saved }); knownPhones.add(saved.normalizedPhone); }
      else { results.push({ row, disposition: 'imported', person: saved }); knownPhones.add(person.normalizedPhone); }
    } catch (error) {
      seen.delete(person.normalizedPhone);
      results.push({ row, disposition: 'failed', message: error instanceof Error ? error.message : 'PERSON_SAVE_FAILED', person });
    }
  }
  return results;
}
