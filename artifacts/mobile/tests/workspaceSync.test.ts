import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { URL } from "node:url";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import "./platformModuleStubs.ts";
import {
  mergeWorkspace,
  createWorkspaceSync,
  stableSync,
  type SyncRecords,
  type CloudWorkspace,
} from "../services/workspaceSync.ts";
import {
  createOfflineAccountCache,
  offlineOwnerMatches,
} from "../services/offlineAccount.ts";
import { createWorkspaceMedia } from "../services/workspaceMedia.ts";
import { createAccountCloudRequest, createWorkspaceCloud } from "../services/workspaceCloud.ts";
import { WebStore, SQLiteStore } from "../services/persistence.ts";
import {
  readBusiness,
  validateBusiness,
} from "../services/workspaceSnapshot.ts";
import { createPerson } from "../services/people.ts";
import { DatabaseSync } from "node:sqlite";
import type { SQLiteDatabase } from "expo-sqlite";
import type { Property } from "@workspace/property-domain";
const owner = "179f829a-eb0d-44ad-8e64-e64a87900c41";
test('M3 duplicate phone review merges only after an explicit choice and preserves names, notes and every dependent link', async () => {
  const a=createPerson({id:'a',name:'Synthetic A',displayPhone:'50000000',classifications:['seeker'],notes:'private A'});
  const b=createPerson({id:'b',name:'Synthetic B',displayPhone:'50000000',classifications:['broker'],notes:'private B'});
  const request={id:'88888888-8888-4888-8888-000000000001',seekerId:b.id,purpose:'buy',propertyType:'apartment',preferredAreaMode:'specific_areas',preferredAreaIds:['salmiya'],budget:{maximum:500,currencyCode:'KWD'},notes:''};
  const h=harness({'person/a':a, 'property/property-a':property,'link/a/property-a':{personId:'a',propertyCoreId:'property-a'}});
  h.setRemote({'person/b':b, ['requirement/'+request.id]:request, 'source/property-a':{personId:'b',propertyCoreId:'property-a',role:'broker'},'link/b/property-a':{personId:'b',propertyCoreId:'property-a'},'task/t':{personId:'b',title:'Synthetic task'},'contact/b':{at:'2026-12-30',taskId:'t'}});
  (h.local as any).validate=async(records:SyncRecords)=>{
    const entries=(kind:string)=>Object.entries(records).filter(([key])=>key.startsWith(kind+'/')).map(([,value])=>value);
    validateBusiness({people:entries('person'),properties:entries('property'),requirements:entries('requirement'),links:entries('link'),sources:entries('source')} as any);
  };
  const sync=h.make();
  assert.equal((await sync.sync()).conflicts.length,2);
  assert.equal(h.remote().records['person/a'],undefined,'no silent merge or upload');
  h.setRemote({...h.remote().records,'person/b':{...b,name:'Synthetic B updated'}});
  await assert.rejects(sync.repairDuplicatePeople('person/a','person/b'),/SYNC_CONFLICT_CHANGED/,'a stale review cannot merge newer contact data');
  await sync.sync();
  await sync.repairDuplicatePeople('person/a','person/b');
  h.failApply(true);
  await assert.rejects(h.make().sync(),/apply interrupted/);
  h.failApply(false);
  assert.equal((await h.make().sync()).conflicts.length,0,'reviewed repair survives restart');
  const records=h.remote().records;
  assert.equal(records['person/b'],undefined);
  assert.equal((records['person/a'] as any).name,'Synthetic A');
  assert.match((records['person/a'] as any).notes,/Synthetic B/);
  assert.match((records['person/a'] as any).notes,/private A/);
  assert.match((records['person/a'] as any).notes,/private B/);
  assert.equal((records['requirement/'+request.id] as any).seekerId,'a');
  assert.equal((records['source/property-a'] as any).personId,'a');
  assert.equal((records['task/t'] as any).personId,'a');
  assert.equal(records['link/b/property-a'],undefined);
  assert.ok(records['link/a/property-a']);
  assert.ok(records['contact/a']);
  assert.equal(records['contact/b'],undefined);
});
test('M8 unchanged polls fetch only revision metadata and refresh full records after a change', async () => {
  let revision = 1, fullReads = 0;
  const cloud = createWorkspaceCloud(async path => {
    if (path.endsWith('select=revision')) return Response.json([{revision}]);
    fullReads++;
    return Response.json([{revision, payload: {version: 1, records: {'person/a': {name: 'Synthetic '+revision}}}}]);
  }, owner);
  await cloud.read();
  const unchanged = await cloud.read();
  assert.equal(fullReads, 1);
  (unchanged.records['person/a'] as any).name = 'caller mutation';
  assert.equal(((await cloud.read()).records['person/a'] as any).name, 'Synthetic 1');
  assert.equal(fullReads, 1);
  revision = 2;
  assert.equal(((await cloud.read()).records['person/a'] as any).name, 'Synthetic 2');
  assert.equal(fullReads, 2);
});
test('H2 an acknowledged upload is not a conflict after a local edit and interrupted apply', async () => {
  const h = harness({'person/a': {budget: 100}});
  await h.make().sync();
  h.setLocal({'person/a': {budget: 200}});
  h.failApply(true);
  await assert.rejects(h.make().sync(), /apply interrupted/);
  h.setLocal({'person/a': {budget: 300}, 'person/b': {name: 'Synthetic independent contact'}});
  h.failApply(false);
  const state = await h.make().sync();
  assert.equal(state.conflicts.length, 0);
  assert.equal((h.remote().records['person/a'] as any).budget, 300);
  assert.ok(h.remote().records['person/b']);
});
test('H2 recovery preserves remote-only changes as well as edits made after upload', async () => {
  const h = harness({'person/a': {budget: 100, name: 'original'}});
  await h.make().sync();
  h.setRemote({'person/a': {budget: 100, name: 'remote name'}});
  h.setLocal({'person/a': {budget: 200, name: 'original'}});
  h.failApply(true);
  await assert.rejects(h.make().sync(), /apply interrupted/);
  h.setLocal({'person/a': {budget: 300, name: 'original'}});
  h.failApply(false);
  assert.equal((await h.make().sync()).conflicts.length, 0);
  assert.deepEqual(h.remote().records['person/a'], {budget: 300, name: 'remote name'});
});
test('H2 upload intent survives a lost server response but does not hide newer remote edits', async () => {
  for (const newerRemote of [false, true]) {
    const h = harness({'person/a': {budget: 100}});
    await h.make().sync();
    h.setLocal({'person/a': {budget: 200}});
    const write = h.cloud.write;
    h.cloud.write = async (expected, records) => { await write(expected, records); throw Error('response lost'); };
    await assert.rejects(h.make().sync(), /response lost/);
    h.cloud.write = write;
    h.setLocal({'person/a': {budget: 300}});
    if (newerRemote) h.setRemote({'person/a': {budget: 400}});
    const state = await h.make().sync();
    assert.equal(state.conflicts.length, newerRemote ? 1 : 0);
    assert.equal((h.remote().records['person/a'] as any).budget, newerRemote ? 400 : 300);
  }
});
test('H2 a lost response followed by an independent remote field edit does not conflict with our acknowledged field', async () => {
  const h = harness({'person/a': {budget: 100, name: 'original'}});
  await h.make().sync();
  h.setLocal({'person/a': {budget: 200, name: 'original'}});
  const write = h.cloud.write;
  h.cloud.write = async (expected, records) => {await write(expected, records); throw Error('response lost');};
  await assert.rejects(h.make().sync(), /response lost/);
  h.cloud.write = write;
  h.setLocal({'person/a': {budget: 300, name: 'original'}});
  h.setRemote({'person/a': {budget: 200, name: 'remote name'}});
  assert.equal((await h.make().sync()).conflicts.length, 0);
  assert.deepEqual(h.remote().records['person/a'], {budget: 300, name: 'remote name'});
});
function memory() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async (k: string) => map.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: async (k: string) => {
      map.delete(k);
    },
  };
}
function harness(initial: SyncRecords = {}) {
  let remote: CloudWorkspace = { revision: 0, records: {} },
    current = structuredClone(initial),
    online = true,
    active = true,
    failApply = false,
    failSave = false;
  const storage = memory(),
    original = storage.setItem;
  storage.setItem = async (k, v) => {
    if (failSave) throw new Error("disk");
    return original(k, v);
  };
  const local = {
    read: async () => structuredClone(current),
    apply: async (expected: SyncRecords, next: SyncRecords) => {
      if (failApply) throw new Error("apply interrupted");
      assert.equal(stableSync(current), stableSync(expected));
      current = structuredClone(next);
    },
  };
  const cloud = {
    read: async () => {
      if (!online) throw new Error("offline");
      return structuredClone(remote);
    },
    write: async (expected: number, records: SyncRecords) => {
      if (!online) throw new Error("offline");
      if (expected !== remote.revision)
        return { accepted: false, workspace: structuredClone(remote) };
      remote = {
        revision: remote.revision + 1,
        records: structuredClone(records),
      };
      return { accepted: true, workspace: structuredClone(remote) };
    },
  };
  const assertActive = () => {
    if (!active) throw new Error("ACCOUNT_SCOPE_CLOSED");
  };
  const make = () => createWorkspaceSync(storage, local, cloud, assertActive);
  return {
    storage,
    local,
    cloud,
    make,
    setLocal: (v: SyncRecords) => {
      current = structuredClone(v);
    },
    localValue: () => current,
    remote: () => remote,
    setRemote: (v: SyncRecords) => {
      remote = { revision: remote.revision + 1, records: structuredClone(v) };
    },
    offline: () => {
      online = false;
    },
    online: () => {
      online = true;
    },
    revoke: () => {
      active = false;
    },
    failApply: (v: boolean) => {
      failApply = v;
    },
    failSave: (v: boolean) => {
      failSave = v;
    },
  };
}
test("three-way merge preserves independent updates and propagates deletions without resurrecting unchanged records", () => {
  assert.deepEqual(
    mergeWorkspace(
      { "person/a": { name: "a" }, "person/b": { name: "b" } },
      { "person/a": { name: "new" }, "person/b": { name: "b" } },
      { "person/a": { name: "a" }, "person/b": { name: "remote" } },
    ),
    {
      records: { "person/a": { name: "new" }, "person/b": { name: "remote" } },
      conflicts: [],
    },
  );
  assert.deepEqual(
    mergeWorkspace(
      { "person/a": { name: "a" } },
      {},
      { "person/a": { name: "a" } },
    ).records,
    {},
  );
  assert.equal(
    mergeWorkspace(
      { "person/a": { name: "a" } },
      {},
      { "person/a": { name: "changed" } },
    ).conflicts.length,
    1,
  );
});
test("offline changes survive restart and synchronize only after network recovery", async () => {
  const h = harness({ "person/a": { name: "original" } });
  await h.make().sync();
  h.offline();
  h.setLocal({
    "person/a": { name: "offline edit" },
    "task/1": { title: "local task" },
  });
  await assert.rejects(h.make().sync(), /offline/);
  assert.equal((h.localValue()["person/a"] as any).name, "offline edit");
  h.online();
  const state = await h.make().sync();
  assert.equal(state.conflicts.length, 0);
  assert.deepEqual(h.remote().records, h.localValue());
});
test("two devices with overlapping edits retain both versions, resolve explicitly, and reject stale resolutions", async () => {
  const h = harness({ "person/a": { name: "base" } }),
    sync = h.make();
  await sync.sync();
  h.setLocal({ "person/a": { name: "device" } });
  h.setRemote({ "person/a": { name: "cloud" } });
  const state = await sync.sync();
  assert.equal(state.conflicts.length, 1);
  assert.equal((h.remote().records["person/a"] as any).name, "cloud");
  assert.equal((h.localValue()["person/a"] as any).name, "device");
  await sync.resolve("person/a", "remote");
  h.setRemote({ "person/a": { name: "newer cloud" } });
  assert.equal((await sync.sync()).conflicts.length, 1);
  await sync.resolve("person/a", "remote");
  await sync.sync();
  assert.equal((h.localValue()["person/a"] as any).name, "newer cloud");
});
test("interrupted apply and interrupted acknowledgement preserve durable local changes and retry without duplicates", async () => {
  const h = harness({ "person/a": { name: "base" } }),
    sync = h.make();
  await sync.sync();
  h.setLocal({ "person/a": { name: "updated" } });
  h.failApply(true);
  await assert.rejects(sync.sync(), /apply interrupted/);
  h.failApply(false);
  await h.make().sync();
  assert.equal(Object.keys(h.remote().records).length, 1);
  assert.deepEqual(h.localValue(), h.remote().records);
  h.setLocal({ "person/a": { name: "again" } });
  h.failSave(true);
  await assert.rejects(sync.sync(), /disk/);
  h.failSave(false);
  await h.make().sync();
  assert.deepEqual(h.localValue(), h.remote().records);
});
test("concurrent cloud CAS rejection retries a fresh merge; same-flight calls share one run", async () => {
  const h = harness({ "person/a": { name: "a" } });
  let writes = 0;
  const original = h.cloud.write;
  h.cloud.write = async (e, r) => {
    writes++;
    if (writes === 1) {
      h.setRemote({ "task/remote": { title: "remote" } });
      return { accepted: false, workspace: h.remote() };
    }
    return original(e, r);
  };
  const sync = h.make();
  await Promise.all([sync.sync(), sync.sync()]);
  assert.equal(writes, 2);
  assert.deepEqual(Object.keys(h.remote().records).sort(), [
    "person/a",
    "task/remote",
  ]);
});
test("account revocation during network flight prevents applying data or acknowledging a foreign workspace", async () => {
  const h = harness({ "person/a": { name: "a" } });
  h.cloud.read = async () => {
    h.revoke();
    return { revision: 1, records: { "person/b": { name: "b" } } };
  };
  await assert.rejects(h.make().sync(), /ACCOUNT_SCOPE_CLOSED/);
  assert.deepEqual(h.localValue(), { "person/a": { name: "a" } });
});
test("invalid merged references are not published before local validation", async () => {
  const h = harness({ "person/a": { name: "a" } });
  let writes = 0;
  h.cloud.write = async () => {
    writes++;
    throw new Error("should not publish");
  };
  const sync = createWorkspaceSync(
    h.storage,
    {
      ...h.local,
      validate: async () => {
        throw new Error("SYNC_UNKNOWN_RECORD_KIND");
      },
    },
    h.cloud,
    () => {},
  );
  await assert.rejects(sync.sync(), /SYNC_UNKNOWN_RECORD_KIND/);
  assert.equal(writes, 0);
});
test("secure offline receipt survives expiry, cannot change owner through a profile, and explicit forget removes it", async () => {
  const storage = memory(),
    cache = createOfflineAccountCache(storage, "fixture");
  const account = {
    userId: owner,
    email: "fixture@test.invalid",
    expiresAt: 1,
  };
  const profile = {
    user_id: owner,
    display_name: "Test",
    phone: "50000000",
    company: "",
    classification: "broker" as const,
    other_classification: "",
  };
  await cache.remember(account, profile);
  assert.deepEqual((await cache.read())?.account, account);
  await assert.rejects(
    cache.remember(account, {
      ...profile,
      user_id: "29f45c92-1f5e-472b-b59c-06f24ba60eba",
    }),
    /OWNER_MISMATCH/,
  );
  await cache.forget();
  assert.equal(await cache.read(), null);
});
test("media synchronizes verified bytes, never publishes a local file path, and rejects corrupt downloads", async () => {
  const hash = "a".repeat(64),
    bytes = new Uint8Array([1, 2, 3]).buffer;
  let uploads = 0;
  const media = createWorkspaceMedia(
    {
      read: async () => bytes,
      hash: async () => hash,
      upload: async () => {
        uploads++;
      },
      download: async () => bytes,
      write: async () => `file:///private/${hash}`,
    },
    () => {},
  );
  const records = {
    "property/p": {
      core: { id: "p" },
      attachments: [
        {
          id: "one",
          managedUri: "file:///private/original",
          mimeType: "image/jpeg",
        },
        {
          id: "two",
          managedUri: "file:///private/same-bytes",
          mimeType: "image/jpeg",
        },
      ],
    },
  };
  const cloud = await media.encode(records);
  assert.equal(JSON.stringify(cloud).includes("file:///"), false);
  assert.equal(uploads, 1);
  assert.equal(stableSync(media.canonical(records)), stableSync(cloud));
  await media.decode(cloud);
  const bad = createWorkspaceMedia(
    {
      read: async () => bytes,
      hash: async () => "b".repeat(64),
      upload: async () => {},
      download: async () => bytes,
      write: async () => {
        throw new Error("do not write corrupt bytes");
      },
    },
    () => {},
  );
  await assert.rejects(bad.decode(cloud), /HASH_MISMATCH/);
});
test("cloud requests pin their owner-checked JWT in each request and classify temporary failures", async () => {
  let header = "";
  const request = createAccountCloudRequest(
    { url: "https://fixture.supabase.co", publishableKey: "public" },
    async () => "fixture-token",
    () => {},
    async (_url, options) => {
      header = (options?.headers as Record<string, string>).Authorization;
      return new Response("[]");
    },
  );
  await request("/rest/v1/account_workspaces");
  assert.equal(header, "Bearer fixture-token");
  const offline = createAccountCloudRequest(
    { url: "https://fixture.supabase.co", publishableKey: "public" },
    async () => "t",
    () => {},
    async () => new Response("", { status: 503 }),
  );
  await assert.rejects(
    offline("/rest/v1/account_workspaces"),
    /CONNECTION_UNAVAILABLE/,
  );
});
test("cloud responses preserve Arabic JSON and binary media with the React Native fetch polyfill", async () => {
  const nativeRequire = createRequire(
    require.resolve("react-native/package.json"),
  );
  const exports: Record<string, unknown> = {};
  class FileReaderBridge {
    result: string | ArrayBuffer | null = null;
    onload?: () => void;
    readAsText(blob: Blob) {
      void blob.text().then((value) => {
        this.result = value;
        this.onload?.();
      });
    }
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((value) => {
        this.result = value;
        this.onload?.();
      });
    }
  }
  runInNewContext(
    await readFile(nativeRequire.resolve("whatwg-fetch"), "utf8"),
    {
      exports,
      module: { exports },
      Blob,
      ArrayBuffer,
      Uint8Array,
      DataView,
      FileReader: FileReaderBridge,
    },
  );
  const NativeResponse = exports.Response as typeof Response;
  assert.equal(typeof NativeResponse, "function");
  const previous = globalThis.Response;
  globalThis.Response = NativeResponse;
  try {
    const expected = {
      name: "أحمد السالم",
      notes: "شقة للإيجار",
      area: "السالمية",
    };
    const bytes = new TextEncoder().encode(JSON.stringify(expected));
    const request = createAccountCloudRequest(
      { url: "https://synthetic.invalid", publishableKey: "public" },
      async () => "synthetic",
      () => {},
      async () =>
        new NativeResponse(bytes.buffer, {
          headers: { "Content-Type": "application/json" },
        }),
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(await (await request("/synthetic")).json())),
      expected,
    );
    const binary = new Uint8Array([0, 128, 255, 42]);
    const download = createAccountCloudRequest(
      { url: "https://synthetic.invalid", publishableKey: "public" },
      async () => "synthetic",
      () => {},
      async () => new NativeResponse(binary.buffer),
    );
    assert.deepEqual(
      new Uint8Array(await (await download("/media")).arrayBuffer()),
      binary,
    );
  } finally {
    globalThis.Response = previous;
  }
});

test("cloud deadline rejects stalled headers and stalled bodies without retrying POST", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const phase of ["headers", "body"] as const) {
    let announce: () => void = () => {};
    const started = new Promise<void>((resolve) => {
      announce = resolve;
    });
    let calls = 0;
    let signal: AbortSignal | undefined;
    const request = createAccountCloudRequest(
      { url: "https://synthetic.invalid", publishableKey: "public" },
      async () => "synthetic",
      () => {},
      (async (_url, options) => {
        calls++;
        signal = options?.signal as AbortSignal;
        if (phase === "headers") {
          announce();
          return new Promise(() => {});
        }
        return {
          ok: true,
          status: 200,
          blob: () => {
            announce();
            return new Promise(() => {});
          },
        } as Response;
      }) as typeof fetch,
    );
    const pending = request("/synthetic", { method: "POST", body: "{}" });
    const rejected = assert.rejects(pending, /CONNECTION_UNAVAILABLE/);
    await started;
    t.mock.timers.tick(12000);
    await rejected;
    assert.equal(signal?.aborted, true);
    assert.equal(calls, 1);
  }
});

test("cloud buffers bytes and preserves allowed errors, empty replies and active-owner checks", async () => {
  for (const status of [200, 204, 400]) {
    const request = createAccountCloudRequest(
      { url: "https://synthetic.invalid", publishableKey: "public" },
      async () => "synthetic",
      () => {},
      async () =>
        new Response(status === 204 ? null : '{"value":1}', {
          status,
          headers: { "x-fixture": "yes" },
        }),
    );
    const response = await request("/synthetic", { allowedStatus: [400] });
    assert.equal(response.status, status);
    assert.equal(response.headers.get("x-fixture"), "yes");
    assert.equal(await response.text(), status === 204 ? "" : '{"value":1}');
  }
  let active = true;
  const request = createAccountCloudRequest(
    { url: "https://synthetic.invalid", publishableKey: "public" },
    async () => "synthetic",
    () => {
      if (!active) throw new Error("SCOPE_EXPIRED");
    },
    async () =>
      ({
        ok: true,
        status: 200,
        blob: async () => {
          active = false;
          return new Blob([]);
        },
      }) as Response,
  );
  await assert.rejects(request("/synthetic"), /SCOPE_EXPIRED/);
});

const property: Property = {
  core: {
    id: "property-a",
    propertyType: "apartment",
    locationArea: { id: "salmiya" },
  },
  activeOffer: {
    id: "offer-a",
    propertyCoreId: "property-a",
    transaction: "rent",
    rentalPrice: { amount: 400, currencyCode: "KWD" },
    rentalPeriodId: "monthly",
  },
};
const person = createPerson({
  id: "person-a",
  name: "Person",
  displayPhone: "50000000",
  classifications: ["seeker"],
});
test("real WebStore snapshot CAS preserves all records, rejects races and rolls back a failed write", async () => {
  const storage = memory(),
    locks = {
      request: async <T>(_n: string, _o: unknown, work: () => Promise<T>) =>
        work(),
    },
    store = new WebStore(storage, locks);
  await store.init();
  await store.saveProperty(property);
  await store.savePerson(person);
  const before = await readBusiness(store),
    next = {
      ...before,
      properties: [{ ...property, core: { ...property.core, block: "3" } }],
    };
  await store.replaceWorkspace(before, next);
  assert.deepEqual(
    await store.getProperty(property.core.id),
    next.properties[0],
  );
  await assert.rejects(store.replaceWorkspace(before, next), /LOCAL_CHANGED/);
  const original = storage.setItem;
  let failed = false;
  storage.setItem = async (k, v) => {
    if (k === "@viewstate_people_v1" && !failed) {
      failed = true;
      throw new Error("disk");
    }
    return original(k, v);
  };
  await assert.rejects(
    store.replaceWorkspace(next, {
      ...before,
      people: [{ ...person, name: "changed too" }],
    }),
    /disk/,
  );
  assert.deepEqual(await readBusiness(store), next);
});
test("SQLite snapshot replacement is an actual transaction and rolls back all tables on interruption", async () => {
  const db = new DatabaseSync(":memory:");
  let fail = false;
  let exclusiveWrites = 0;
  const adapter = {
    execAsync: async (sql: string) => {
      db.exec(sql);
    },
    runAsync: async (sql: string, args: unknown[] = []) => {
      if (fail && sql.startsWith("INSERT INTO people"))
        throw new Error("write interrupted");
      return db.prepare(sql).run(...(args as any[]));
    },
    getAllAsync: async (sql: string, args: unknown[] = []) =>
      db.prepare(sql).all(...(args as any[])),
    getFirstAsync: async (sql: string, args: unknown[] = []) =>
      db.prepare(sql).get(...(args as any[])) ?? null,
    withTransactionAsync: async (work: () => Promise<void>) => {
      db.exec("BEGIN");
      try {
        await work();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  } as unknown as SQLiteDatabase;
  const store = new SQLiteStore(async () => adapter);
  adapter.withExclusiveTransactionAsync = async work => {
    await adapter.withTransactionAsync(() => work({runAsync: async (...args: any[]) => {
      exclusiveWrites++;
      return (adapter.runAsync as any)(...args);
    }} as any));
  };
  await store.init();
  await store.saveProperty(property);
  await store.savePerson(person);
  const before = await readBusiness(store),
    after = { ...before, properties: [] };
  fail = true;
  await assert.rejects(store.replaceWorkspace(before, after), /interrupted/);
  assert.deepEqual(await readBusiness(store), before);
  fail = false;
  await store.replaceWorkspace(before, after);
  assert.equal((await store.getProperties()).length, 0);
  assert.equal((await store.getPeople()).length, 1);
  assert.ok(exclusiveWrites > 0, 'M7 snapshot writes must use the isolated transaction handle');
  db.close();
});

test("native backup exports raw invalid rows without running repair, replacing rows or writing to the database", async () => {
  const db = new DatabaseSync(":memory:");
  const adapter = {
    execAsync: async (sql: string) => {
      db.exec(sql);
    },
    runAsync: async (sql: string, args: unknown[] = []) =>
      db.prepare(sql).run(...(args as any[])),
    getAllAsync: async (sql: string, args: unknown[] = []) =>
      db.prepare(sql).all(...(args as any[])),
    getFirstAsync: async (sql: string, args: unknown[] = []) =>
      db.prepare(sql).get(...(args as any[])) ?? null,
    withTransactionAsync: async (work: () => Promise<void>) => {
      db.exec("BEGIN");
      try {
        await work();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    serializeAsync: async () => new Uint8Array([83, 81, 76]),
  } as unknown as SQLiteDatabase;
  const store = new SQLiteStore(async () => adapter);
  await store.init();
  db.prepare("INSERT INTO people(id,data,search_text) VALUES(?,?,'')").run(
    "raw",
    "{unreadable but retained",
  );
  const changes = db.prepare("SELECT total_changes() AS count").get();
  const snapshot = await store.exportBackupSnapshot();
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.tables.people)), [
    { id: "raw", data: "{unreadable but retained", search_text: "" },
  ]);
  assert.deepEqual(snapshot.database, new Uint8Array([83, 81, 76]));
  assert.deepEqual(
    db.prepare("SELECT total_changes() AS count").get(),
    changes,
  );
  assert.equal(
    db.prepare("SELECT data FROM people WHERE id='raw'").get()?.data,
    "{unreadable but retained",
  );
  db.close();
});
test("workspace validation rejects foreign references and never silently merges contacts with the same phone", () => {
  assert.throws(
    () =>
      validateBusiness({
        properties: [],
        people: [person, { ...person, id: "other" }],
        requirements: [],
        links: [],
        sources: [],
      }),
    /CONTACT_CONFLICT/,
  );
});

test("offline receipt cannot expose the previous owner after SDK identity changes or sign-out", () => {
  const a = {
    version: 1 as const,
    account: { userId: owner, email: "fixture@test.invalid", expiresAt: 1 },
    profile: {
      user_id: owner,
      display_name: "Test",
      phone: "50000000",
      company: "",
      classification: "broker" as const,
      other_classification: "",
    },
  };
  assert.equal(
    offlineOwnerMatches(a, JSON.stringify({ user: { id: owner } }), owner),
    true,
  );
  assert.equal(
    offlineOwnerMatches(
      a,
      JSON.stringify({ user: { id: "29f45c92-1f5e-472b-b59c-06f24ba60eba" } }),
      undefined,
    ),
    false,
  );
  assert.equal(
    offlineOwnerMatches(
      a,
      JSON.stringify({ user: { id: owner } }),
      "29f45c92-1f5e-472b-b59c-06f24ba60eba",
    ),
    false,
  );
  assert.equal(offlineOwnerMatches(a, null, undefined), false);
  assert.equal(
    offlineOwnerMatches(a, JSON.stringify({ user: { id: owner } }), null),
    false,
  );
});
test("late profile synchronization cannot overwrite a newer offline edit or resurrect a signed-out receipt", async () => {
  const cache = createOfflineAccountCache(memory(), "fixture"),
    account = { userId: owner, email: "fixture@test.invalid", expiresAt: 1 };
  const old = {
    user_id: owner,
    display_name: "Old",
    phone: "50000000",
    company: "",
    classification: "broker" as const,
    other_classification: "",
  };
  await cache.remember(account, old, true);
  await cache.remember(account, { ...old, display_name: "New" }, true);
  await cache.acknowledgeProfile(old, account, old);
  assert.equal((await cache.read())?.profile.display_name, "New");
  assert.equal((await cache.read())?.pendingProfile, true);
  await cache.forget();
  await cache.acknowledgeProfile(old, account, old);
  assert.equal(await cache.read(), null);
});

test("workspace sync only uses browser online events on web", async () => {
  const connection = await readFile(
    new URL("../components/account/WorkspaceConnection.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    connection,
    /Platform\.OS === "web" && typeof window !== "undefined" \? window : null/,
  );
  assert.match(
    connection,
    /browserWindow\?\.addEventListener\("online", schedule\)/,
  );
  assert.match(
    connection,
    /browserWindow\?\.removeEventListener\("online", schedule\)/,
  );
  assert.match(
    connection,
    /AppState\.addEventListener\("change", \(state\) => \{\s*if \(state === "active"\) schedule\(\)/,
  );
});
