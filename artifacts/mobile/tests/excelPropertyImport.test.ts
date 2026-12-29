import "./platformModuleStubs";
import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateProperty, type Property } from "@workspace/property-domain";
import {
  EXCEL_COLUMNS,
  EXCEL_TYPES,
  createExcelPropertyTemplate,
  excelPropertyId,
  reviewExcelRows,
  saveReviewedExcelRows,
} from "../services/excelPropertyImport";
import {
  EXCEL_MAX_BYTES,
  EXCEL_SHEET,
  readExcelWorkbook,
  writeExcelWorkbook,
  type ExcelRow,
} from "../services/excelWorkbook";
import { WebStore } from "../services/persistence";
import { businessRecords, readBusiness } from "../services/workspaceSnapshot";
import { initialAssistant } from "../services/dailyAssistant";
import { createAccountScope } from "../services/accountScope";

test("Microsoft Excel saved workbook imports without depending on the template writer", async () => {
  const bytes = new Uint8Array(
    readFileSync(
      join(import.meta.dirname, "fixtures/excel-properties-office.xlsx"),
    ),
  );
  const [row] = reviewExcelRows(await readExcelWorkbook(bytes), []);
  assert.deepEqual(row.errors, []);
  assert.equal(row.reference, "OFFICE-QA-001");
  assert.equal(row.property?.core.locationArea.id, "salmiya");
  assert.equal(
    row.property?.activeOffer.transaction === "rent" &&
      row.property.activeOffer.rentalPrice.amount,
    450,
  );
});

const apartment = [
  "OFFICE-001",
  "إيجار",
  "سكني",
  "شقة",
  "السالمية",
  "٤٥٠٫٥٠٠",
  "شهري",
  "٣",
  "٢",
  "١٢٠",
  "10",
  "شقة للاختبار",
];
const raw = (...values: string[][]): ExcelRow[] => [
  { number: 1, cells: EXCEL_COLUMNS.map((value) => ({ value })) },
  ...values.map((row, i) => ({
    number: i + 2,
    cells: row.map((value) => ({ value })),
  })),
];
const changed = (index: number, value: string) =>
  apartment.map((v, i) => (i === index ? value : v));
function fixture() {
  const records = new Map<string, Property>();
  let writes = 0;
  return {
    records,
    get writes() {
      return writes;
    },
    store: {
      getProperties: async () => [...records.values()],
      getProperty: async (id: string) => records.get(id) ?? null,
      getDeletedPropertyIds: async () => [] as string[],
      saveProperty: async (p: Property) => {
        writes++;
        if (records.has(p.core.id)) throw Error("EXISTS");
        records.set(p.core.id, p);
      },
    },
  };
}

test("template is real XLSX, has an empty import sheet and separate examples and areas", async () => {
  const bytes = await createExcelPropertyTemplate();
  assert.deepEqual([...bytes.slice(0, 2)], [80, 75]);
  const rows = await readExcelWorkbook(bytes);
  assert.equal(rows.length, 1);
  assert.deepEqual(
    rows[0].cells.map((c) => c.value),
    EXCEL_COLUMNS,
  );
  assert.throws(() => reviewExcelRows(rows, []), /EXCEL_EMPTY/);
  const zip = await JSZip.loadAsync(bytes);
  const workbook = await zip.file("xl/workbook.xml")!.async("string");
  for (const name of ["تعليمات", "أمثلة", "المناطق", "القيم المسموحة"])
    assert.ok(workbook.includes(name));
});
test("read XLSX and preview Arabic digits without writing; preserve canonical domain fields", async () => {
  const bytes = await writeExcelWorkbook([
    { name: EXCEL_SHEET, rows: [EXCEL_COLUMNS, apartment] },
  ]);
  const rows = reviewExcelRows(await readExcelWorkbook(bytes), []);
  assert.deepEqual(rows[0].errors, []);
  const property = rows[0].property!;
  assert.ok(validateProperty(property).ok);
  assert.equal(property.core.locationArea.id, "salmiya");
  assert.equal(property.core.block, "10");
  assert.equal(property.activeOffer.transaction, "rent");
  assert.deepEqual(
    property.activeOffer.transaction === "rent" &&
      property.activeOffer.rentalPrice,
    { amount: 450.5, currencyCode: "KWD" },
  );
  assert.equal(
    property.typeDetails?.propertyType === "apartment" &&
      property.typeDetails.bedroomCount,
    3,
  );
  assert.equal(property.areaSquareMeters, 120);
  assert.equal(property.core.description?.value, "شقة للاختبار");
});
test("every supported type retains sector/subtype and excludes incompatible counts", () => {
  for (const [type, label] of EXCEL_TYPES) {
    const commercial = [
      "commercial_complex",
      "commercial_floor",
      "office",
      "shop",
      "warehouse",
    ].includes(type);
    const values = [
      type,
      "بيع",
      commercial ? "تجاري" : "سكني",
      label,
      "السالمية",
      "85000",
      "",
      "",
      "",
      "80",
      "",
      "وصف العقار",
    ];
    const [row] = reviewExcelRows(raw(values), []);
    assert.deepEqual(row.errors, [], type);
    assert.ok(row.property && validateProperty(row.property).ok, type);
    if (type === "studio")
      assert.equal(
        (row.property.typeDetails as { apartmentSubtype: string })
          .apartmentSubtype,
        "studio",
      );
    if (type === "commercial_floor")
      assert.equal(
        (row.property.typeDetails as { floorUse: string }).floorUse,
        "commercial",
      );
  }
});
test("required values, unknown areas/types, land, sector mismatch, malformed numbers and incompatible fields are rejected", () => {
  for (const [index, value] of [
    [0, ""],
    [1, "مطلوب"],
    [2, ""],
    [3, "أرض"],
    [3, "land"],
    [4, "غير موجودة"],
    [5, "0"],
    [5, "1,25"],
    [5, "Infinity"],
    [5, "-5"],
    [6, ""],
    [7, "2.5"],
    [8, "-1"],
    [9, "abc"],
    [3, "مكتب"],
    [3, "استوديو"],
  ] as const) {
    const [row] = reviewExcelRows(raw(changed(index, value)), []);
    assert.ok(row.errors.length, `${index}: ${value}`);
  }
  const sale = changed(1, "بيع");
  assert.ok(reviewExcelRows(raw(sale), [])[0].errors.length);
  const [optional] = reviewExcelRows(
    raw(apartment.map((v, i) => ([7, 8, 9].includes(i) ? "" : v))),
    [],
  );
  assert.deepEqual(optional.errors, []);
  assert.ok(optional.property);
  const thousands = reviewExcelRows(raw(changed(5, "1,250.500")), [])[0];
  assert.equal(thousands.errors.length, 0);
});
test("header order, extra data columns, duplicate references and row count are checked", () => {
  const badHeader = raw(apartment);
  badHeader[0].cells.reverse();
  assert.throws(() => reviewExcelRows(badHeader, []), /EXCEL_HEADERS/);
  assert.ok(
    reviewExcelRows(raw([...apartment, "unexpected"]), [])[0].errors.length,
  );
  assert.ok(
    reviewExcelRows(raw(apartment, changed(0, " office-001 ")), []).every(
      (r) => r.errors.length,
    ),
  );
  assert.throws(
    () =>
      reviewExcelRows(raw(...Array.from({ length: 501 }, () => apartment)), []),
    /EXCEL_TOO_MANY_ROWS/,
  );
});
test("same reference is never overwritten; similar properties are flagged separately", async () => {
  const f = fixture(),
    rows = reviewExcelRows(raw(apartment), []);
  const saved = await saveReviewedExcelRows({
    rows,
    selected: new Set([2]),
    store: f.store,
  });
  assert.equal(saved[0].status, "saved");
  const original = f.records.get(excelPropertyId(apartment[0]))!;
  const edited: Property = {
    ...original,
    core: { ...original.core, block: "99" },
  };
  f.records.set(original.core.id, edited);
  const rerun = reviewExcelRows(raw(changed(5, "999")), [
    ...f.records.values(),
  ]);
  assert.equal(rerun[0].existingId, edited.core.id);
  assert.equal(
    (
      await saveReviewedExcelRows({
        rows: rerun,
        selected: new Set([2]),
        store: f.store,
      })
    )[0].status,
    "existing",
  );
  assert.deepEqual(f.records.get(edited.core.id), edited);
  assert.equal(f.writes, 1);
  assert.ok(
    reviewExcelRows(raw(apartment, changed(0, "OFFICE-002")), [])[1].warnings
      .length,
  );
});
test("selection excludes invalid rows and unselected similar rows; explicit similar selection is allowed", async () => {
  const f = fixture(),
    rows = reviewExcelRows(
      raw(
        apartment,
        changed(0, "OFFICE-002"),
        changed(5, "bad").map((v, i) => (i === 0 ? "OFFICE-003" : v)),
      ),
      [],
    );
  const results = await saveReviewedExcelRows({
    rows,
    selected: new Set([2, 4]),
    store: f.store,
  });
  assert.deepEqual(
    results.map((r) => r.status),
    ["saved", "invalid"],
  );
  assert.equal(f.records.size, 1);
  const similar = reviewExcelRows(raw(changed(0, "OFFICE-002")), [
    ...f.records.values(),
  ]);
  assert.ok(similar[0].warnings.length);
  assert.equal(
    (
      await saveReviewedExcelRows({
        rows: similar,
        selected: new Set([2]),
        store: f.store,
      })
    )[0].status,
    "saved",
  );
  assert.equal(f.records.size, 2);
});
test("a newly appearing similar property after preview requires another review", async () => {
  const f = fixture(),
    rows = reviewExcelRows(raw(apartment), []);
  const another = reviewExcelRows(raw(changed(0, "OTHER-001")), [])[0]
    .property!;
  f.records.set(another.core.id, another);
  assert.equal(
    (
      await saveReviewedExcelRows({
        rows,
        selected: new Set([2]),
        store: f.store,
      })
    )[0].status,
    "similar",
  );
  assert.equal(f.writes, 0);
});

test("possible duplicates include manually captured basic properties without optional details", () => {
  const imported = reviewExcelRows(raw(apartment), [])[0].property!;
  const basic: Property = {
    core: {
      id: "manual-basic",
      propertyType: imported.core.propertyType,
      locationArea: imported.core.locationArea,
    },
    activeOffer: {
      ...imported.activeOffer,
      id: "manual-offer",
      propertyCoreId: "manual-basic",
    },
  };
  assert.ok(reviewExcelRows(raw(apartment), [basic])[0].warnings.length);
  const differentSize = {
    ...imported,
    areaSquareMeters: 999,
    core: { ...imported.core, id: "different-size" },
  };
  assert.equal(
    reviewExcelRows(raw(apartment), [differentSize])[0].warnings.length,
    0,
  );
});
test("write committed but acknowledgement lost is resolved; failed writes can resume without duplicates", async () => {
  const f = fixture(),
    rows = reviewExcelRows(raw(apartment, changed(0, "OFFICE-002")), []);
  let attempts = 0;
  const store = {
    ...f.store,
    saveProperty: async (p: Property) => {
      attempts++;
      if (attempts === 2) throw Error("DISK_FULL");
      await f.store.saveProperty(p);
      throw Error("ACK_LOST");
    },
  };
  const first = await saveReviewedExcelRows({
    rows,
    selected: new Set([2, 3]),
    store,
  });
  assert.deepEqual(
    first.map((r) => r.status),
    ["saved", "failed"],
  );
  assert.equal(f.records.size, 1);
  const second = await saveReviewedExcelRows({
    rows,
    selected: new Set([2, 3]),
    store: f.store,
  });
  assert.deepEqual(
    second.map((r) => r.status),
    ["existing", "saved"],
  );
  assert.equal(f.records.size, 2);
});
test("deleted references are not resurrected and account revocation stops the batch", async () => {
  const f = fixture(),
    rows = reviewExcelRows(raw(apartment, changed(0, "OFFICE-002")), []);
  const deleted = [rows[0].property!.core.id];
  assert.ok(reviewExcelRows(raw(apartment), [], deleted)[0].errors.length);
  const result = await saveReviewedExcelRows({
    rows,
    selected: new Set([2]),
    store: { ...f.store, getDeletedPropertyIds: async () => deleted },
  });
  assert.equal(result[0].status, "invalid");
  let active = true;
  await assert.rejects(
    () =>
      saveReviewedExcelRows({
        rows,
        selected: new Set([2, 3]),
        store: f.store,
        assertActive: () => {
          if (!active) throw Error("ACCOUNT_SCOPE_CLOSED");
        },
        progress: () => {
          active = false;
        },
      }),
    /ACCOUNT_SCOPE_CLOSED/,
  );
  assert.equal(f.records.size, 1);
});

async function mutateWorkbook(change: (zip: JSZip) => Promise<void> | void) {
  const zip = await JSZip.loadAsync(
    await writeExcelWorkbook([
      { name: EXCEL_SHEET, rows: [EXCEL_COLUMNS, apartment] },
    ]),
  );
  await change(zip);
  return zip.generateAsync({ type: "uint8array" });
}
test("formulas are row errors, never evaluated or treated as cached values", async () => {
  const bytes = await mutateWorkbook(async (zip) => {
    const path = "xl/worksheets/sheet1.xml";
    zip.file(
      path,
      (await zip.file(path)!.async("string")).replace(
        /<c r="F2"[^>]*>.*?<\/c>/,
        '<c r="F2"><f>1+449</f><v>450</v></c>',
      ),
    );
  });
  const [row] = reviewExcelRows(await readExcelWorkbook(bytes), []);
  assert.ok(row.errors.some((e) => e.en.includes("formula")));
});
test("shared strings, numeric cells, sparse rows, dates and malformed XML are handled", async () => {
  const bytes = await mutateWorkbook(async (zip) => {
    zip.file(
      "xl/sharedStrings.xml",
      '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><t>السالمية</t></r></si></sst>',
    );
    const path = "xl/worksheets/sheet1.xml";
    zip.file(
      path,
      (await zip.file(path)!.async("string"))
        .replace(/<c r="E2"[^>]*>.*?<\/c>/, '<c r="E2" t="s"><v>0</v></c>')
        .replace(/<c r="F2"[^>]*>.*?<\/c>/, '<c r="F2"><v>450.5</v></c>'),
    );
  });
  assert.equal(
    reviewExcelRows(await readExcelWorkbook(bytes), [])[0].errors.length,
    0,
  );
  const date = await mutateWorkbook(async (zip) => {
    zip.file(
      "xl/styles.xml",
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cellXfs><xf numFmtId="14"/></cellXfs></styleSheet>',
    );
    const path = "xl/worksheets/sheet1.xml";
    zip.file(
      path,
      (await zip.file(path)!.async("string")).replace(
        /<c r="F2"[^>]*>.*?<\/c>/,
        '<c r="F2" s="0"><v>45000</v></c>',
      ),
    );
  });
  assert.ok(
    reviewExcelRows(await readExcelWorkbook(date), [])[0].errors.length,
  );
  const broken = await mutateWorkbook((zip) => {
    zip.file("xl/workbook.xml", "<workbook><broken");
  });
  await assert.rejects(() => readExcelWorkbook(broken));
});
test("invalid, oversized, macro, merged and entity-bearing files are rejected", async () => {
  await assert.rejects(() => readExcelWorkbook(new Uint8Array([1, 2, 3])));
  await assert.rejects(
    () => readExcelWorkbook(new Uint8Array(EXCEL_MAX_BYTES + 1)),
    /EXCEL_TOO_LARGE/,
  );
  for (const [path, value] of [
    ["xl/vbaProject.bin", "macro"],
    ["xl/workbook.xml", '<!DOCTYPE x [<!ENTITY a "data">]><x/>'],
  ] as const) {
    const bytes = await mutateWorkbook((zip) => {
      zip.file(path, value);
    });
    await assert.rejects(() => readExcelWorkbook(bytes));
  }
  const merged = await mutateWorkbook(async (zip) => {
    const p = "xl/worksheets/sheet1.xml";
    zip.file(
      p,
      (await zip.file(p)!.async("string")).replace(
        "</worksheet>",
        '<mergeCells><mergeCell ref="A2:B2"/></mergeCells></worksheet>',
      ),
    );
  });
  await assert.rejects(() => readExcelWorkbook(merged), /EXCEL_MERGED_CELLS/);
});
test("real WebStore persists imports through reload and includes them in the normal sync snapshot", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: async (k: string) => values.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: async (k: string) => {
      values.delete(k);
    },
  };
  const locks = {
    request: async (
      _name: string,
      _options: unknown,
      callback: () => Promise<unknown>,
    ) => callback(),
  } as unknown as LockManager;
  const store = new WebStore(storage, locks);
  await store.init();
  const rows = reviewExcelRows(raw(apartment), []);
  assert.equal(
    (await saveReviewedExcelRows({ rows, selected: new Set([2]), store }))[0]
      .status,
    "saved",
  );
  const reloaded = new WebStore(storage, locks);
  await reloaded.init();
  assert.equal((await reloaded.getProperties()).length, 1);
  const snapshot = businessRecords(
    await readBusiness(reloaded),
    initialAssistant(),
  );
  assert.ok(JSON.stringify(snapshot).includes(rows[0].property!.core.id));
  assert.equal(
    (
      await saveReviewedExcelRows({
        rows,
        selected: new Set([2]),
        store: reloaded,
      })
    )[0].status,
    "existing",
  );
});

test("imports stay in their account namespace and preserve manual drafts and recovery records", async () => {
  const values = new Map<string, string>();
  const source = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
  const locks = {
    request: async (...args: unknown[]) =>
      (args.at(-1) as () => Promise<unknown>)(),
  } as unknown as LockManager;
  const first = createAccountScope("00000000-0000-4000-8000-000000000001"),
    second = createAccountScope("00000000-0000-4000-8000-000000000002");
  const firstStorage = first.storage(source),
    secondStorage = second.storage(source);
  const firstStore = new WebStore(firstStorage, locks),
    secondStore = new WebStore(secondStorage, locks);
  await firstStore.init();
  await secondStore.init();
  const pending = '{"manual":"keep this draft"}';
  await firstStorage.setItem("@viewstate_property_draft", pending);
  await firstStorage.setItem("@viewstate_property_save_operation", pending);
  const rows = reviewExcelRows(raw(apartment), []);
  await saveReviewedExcelRows({
    rows,
    selected: new Set([2]),
    store: firstStore,
    assertActive: first.assertActive,
  });
  assert.equal((await firstStore.getProperties()).length, 1);
  assert.equal((await secondStore.getProperties()).length, 0);
  assert.equal(
    await firstStorage.getItem("@viewstate_property_draft"),
    pending,
  );
  assert.equal(
    await firstStorage.getItem("@viewstate_property_save_operation"),
    pending,
  );
  await saveReviewedExcelRows({
    rows,
    selected: new Set([2]),
    store: secondStore,
    assertActive: second.assertActive,
  });
  assert.equal((await secondStore.getProperties()).length, 1);
  first.revoke();
  await assert.rejects(
    () =>
      saveReviewedExcelRows({
        rows,
        selected: new Set([2]),
        store: firstStore,
        assertActive: first.assertActive,
      }),
    /ACCOUNT_SCOPE_CLOSED/,
  );
});
