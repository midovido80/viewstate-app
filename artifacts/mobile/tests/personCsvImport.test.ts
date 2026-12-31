import test from 'node:test';
import assert from 'node:assert/strict';
import { importPersonCsvRows, parsePersonCsv } from '../services/personCsvImport';

const allowed = ['seeker', 'broker', 'owner'] as const;
test('parsePersonCsv handles quoted commas, Arabic headers and full person fields', () => {
  const rows = parsePersonCsv('الاسم,الهاتف,ملاحظات,الصفة\n"أحمد، مكتب",965 5000,"عميل، مهم",seeker|broker', allowed);
  assert.deepEqual(rows, [{ rowNumber: 2, name: 'أحمد، مكتب', phone: '965 5000', notes: 'عميل، مهم', classifications: 'seeker|broker', errors: [] }]);
});

test('parsePersonCsv reports missing required fields and unknown classifications', () => {
  const rows = parsePersonCsv('name,phone,notes,classifications\n,555,,unknown', allowed);
  assert.deepEqual(rows[0].errors, ['PERSON_NAME_REQUIRED', 'INVALID_PERSON_CLASSIFICATION']);
});

test('parsePersonCsv rejects files without name and phone headers', () => {
  assert.throws(() => parsePersonCsv('title,phone\nA,555', allowed), /CSV_NAME_PHONE_HEADERS_REQUIRED/);
});

test('importPersonCsvRows preserves duplicates and saves complete person data', async () => {
  const saved: any[] = [];
  const rows = parsePersonCsv('name,phone,notes,classifications\nA,555,private,seeker|broker\nB,555,other,seeker', allowed);
  const results = await importPersonCsvRows({ rows, generateId: () => `id-${saved.length + 1}`, store: {
    getPeople: async () => [],
    savePerson: async person => { saved.push(person); return person; },
  } });
  assert.equal(results[0].disposition, 'imported');
  assert.equal(results[1].disposition, 'duplicate');
  assert.deepEqual(saved[0], { id: 'id-1', name: 'A', displayPhone: '555', normalizedPhone: '555', notes: 'private', classifications: ['seeker', 'broker'] });
});
