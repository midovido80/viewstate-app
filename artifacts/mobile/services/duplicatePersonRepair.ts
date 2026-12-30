import {assertValidPerson, type Person} from './people';
import type {SyncRecords} from './workspaceSync';

/** Explicit, reviewed private-workspace repair. Never used by ordinary person edits. */
export function mergeDuplicatePersonRecords(records: SyncRecords, keepKey: string, removeKey: string): SyncRecords {
  const keep = records[keepKey] as Person | undefined, removed = records[removeKey] as Person | undefined;
  if (!keep || !removed || keepKey === removeKey || keepKey !== `person/${keep.id}` || removeKey !== `person/${removed.id}`) throw Error('SYNC_CONFLICT_CHANGED');
  assertValidPerson(keep); assertValidPerson(removed);
  if (keep.normalizedPhone !== removed.normalizedPhone) throw Error('SYNC_CONFLICT_CHANGED');
  const next = {...records};
  next[keepKey] = {...keep,
    classifications: [...new Set([...keep.classifications,...removed.classifications])],
    notes: [...new Set([keep.notes, keep.name !== removed.name || keep.displayPhone !== removed.displayPhone ? `[اسم ورقم محفوظان من السجل المدمج: ${removed.name} · ${removed.displayPhone}]` : '', removed.notes].filter(Boolean))].join('\n\n'),
  };
  delete next[removeKey];
  for (const [key, raw] of Object.entries(records)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const value = raw as Record<string, unknown>;
    const kind = key.slice(0,key.indexOf('/'));
    if (kind === 'requirement' && value.seekerId === removed.id) next[key] = {...value,seekerId:keep.id};
    if (['source','task'].includes(kind) && value.personId === removed.id) next[key] = {...value,personId:keep.id};
    if (kind === 'link' && value.personId === removed.id && typeof value.propertyCoreId === 'string') {
      delete next[key];
      next[`link/${encodeURIComponent(keep.id)}/${encodeURIComponent(value.propertyCoreId)}`] = {...value,personId:keep.id};
    }
  }
  const oldContact = next[`contact/${removed.id}`] as {at?:string} | undefined;
  const keptContact = next[`contact/${keep.id}`] as {at?:string} | undefined;
  if (oldContact && (!keptContact || String(oldContact.at) > String(keptContact.at))) next[`contact/${keep.id}`] = oldContact;
  delete next[`contact/${removed.id}`];
  return next;
}
