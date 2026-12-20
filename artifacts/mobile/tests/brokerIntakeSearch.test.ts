import "./platformModuleStubs";
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeImportMessage } from "../services/messageImport";
import {
  createImportInbox,
  parseNativeDelivery,
} from "../services/importInbox";
import { receiveImportDelivery } from "../services/receiveImportDelivery";
import { drainIncomingDeliveries } from "../services/drainIncomingDeliveries";
import { searchGlobalData } from "../services/globalSearch";
import {
  filterProperty,
  emptyPropertyFilters,
} from "../services/propertySearchFilters";
import type { Property } from "@workspace/property-domain";
const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: async (k: string) => m.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      m.set(k, v);
    },
  };
};
test("failed ZIP staging does not block later text receipt; retry does not lose saved text", async () => {
  const storage = memory();
  const acknowledged: string[] = [];
  const fileStore = {
    copyToProperty: async () => "file:///owned",
    delete: async () => {},
  };
  const receipts = [
    parseNativeDelivery({
      id: "bad-zip",
      text: "",
      files: [
        {
          uri: "file:///native/property.zip",
          name: "property.zip",
          mimeType: "application/zip",
        },
      ],
    }),
    parseNativeDelivery({
      id: "next-text",
      text: "شقة للايجار 400 شهري",
      files: [],
    }),
  ];
  const failures = await drainIncomingDeliveries(
    receipts,
    async (delivery) => {
      const result = await receiveImportDelivery(storage, fileStore, delivery, {
        stage: async () => {
          throw Error("TEMPORARY_STORAGE_FAILURE");
        },
        importPackage: async () => {
          throw Error("UNEXPECTED");
        },
      });
      if (result.complete) acknowledged.push(delivery.id);
    },
    () => true,
  );
  assert.equal(failures, 1);
  assert.deepEqual(acknowledged, ["next-text"]);
  assert.equal(
    (await createImportInbox(storage).read())[0].text,
    receipts[1].text,
  );
});
test("receipt draining stops on account scope change", async () => {
  let active = true;
  const seen: number[] = [];
  await drainIncomingDeliveries(
    [1, 2],
    async (id) => {
      seen.push(id);
      active = false;
      throw Error("SCOPE_CLOSED");
    },
    () => active,
  );
  assert.deepEqual(seen, [1]);
});
const property: Property = {
  core: {
    id: "one",
    propertyType: "apartment",
    locationArea: { id: "salmiya" },
  },
  activeOffer: {
    id: "offer",
    propertyCoreId: "one",
    transaction: "rent",
    rentalPrice: { amount: 400, currencyCode: "KWD" },
    rentalPeriodId: "monthly",
  },
};
for (const charge of ["تأمين", "عمولة", "commission", "deposit"])
  test(`rent is distinct from ${charge}`, () => {
    const facts = analyzeImportMessage(
      `معروض شقة للإيجار السالمية ٤٠٠ شهري، ${charge} ٢٠٠ دك`,
    );
    assert.equal(facts.price, 400);
    assert.equal(facts.warnings.includes("price"), false);
    const chargeOnly = analyzeImportMessage(`شقة للإيجار ${charge} ٢٠٠ دك`);
    assert.equal(chargeOnly.price, undefined);
    assert.ok(chargeOnly.warnings.includes("price"));
  });
test("conflicting rent prices and foreign currencies require review; abbreviations are conservative", () => {
  assert.equal(
    analyzeImportMessage("شقة للإيجار 400 دك شهري أو 500 دك شهري").price,
    undefined,
  );
  assert.equal(
    analyzeImportMessage("شقة للإيجار 400 دولار شهري").price,
    undefined,
  );
  const facts = analyzeImportMessage("معروض شقة للإيجار ٤٠٠ شهري ٣غ، ٢ح، ق١٠");
  assert.equal(facts.details.bedroomCount, "3");
  assert.equal(facts.details.bathroomCount, "2");
  assert.equal(facts.block, "10");
  assert.ok(analyzeImportMessage("شقة ٣غ، ٤غ").warnings.includes("numbers"));
});
test("saved price is searchable with Arabic/English digits; region, decimal range and publisher filters apply together", () => {
  const data = { people: [], properties: [property], requirements: [] };
  for (const query of ["السالمية ٤٠٠", "السالمية 400"])
    assert.equal(searchGlobalData(data, query).properties[0]?.core.id, "one");
  assert.equal(
    filterProperty(
      property,
      {
        ...emptyPropertyFilters,
        area: "السالمية",
        minimum: "٣٩٩٫٥",
        maximum: "٤٠٠٫٥",
        publisher: "بوفهد",
      },
      "بوفهد العجمي",
    ),
    true,
  );
  assert.equal(
    filterProperty(property, { ...emptyPropertyFilters, minimum: "٤٠٠٫٥" }),
    false,
  );
  assert.equal(
    filterProperty(property, { ...emptyPropertyFilters, area: "الجابرية" }),
    false,
  );
  assert.equal(
    filterProperty(
      property,
      { ...emptyPropertyFilters, publisher: "آخر" },
      "بوفهد",
    ),
    false,
  );
});
for (const mediaFirst of [true, false])
  test(`explicit draft attachment works in either order (${mediaFirst}) and preserves edited fields`, async () => {
    const storage = memory(),
      inbox = createImportInbox(storage);
    await inbox.add({
      id: "target",
      createdAt: "2026-12-16",
      text: mediaFirst ? "" : "شقة السالمية",
      files: [],
      facts: {
        areaIds: ["salmiya"],
        details: { bedroomCount: "5" },
        warnings: [],
        price: 650,
      },
      status: "reviewed",
    });
    await inbox.add({
      id: "other",
      createdAt: "2026-12-16",
      text: "شقة أخرى في السالمية",
      files: [],
      status: "received",
    });
    await inbox.add({
      id: "incoming",
      createdAt: "2026-12-16",
      text: mediaFirst ? "معروض شقة السالمية 400 دك" : "",
      files: mediaFirst
        ? []
        : [
            {
              id: "photo",
              kind: "image",
              uri: "file:///private/photo.jpg",
              originalName: "photo.jpg",
              mimeType: "image/jpeg",
              order: 0,
            },
          ],
      status: "received",
    });
    await inbox.merge("incoming", "target");
    const reopened = await createImportInbox(storage).read();
    assert.equal(reopened.find((e) => e.id === "target")?.facts?.price, 650);
    assert.equal(
      reopened.find((e) => e.id === "target")?.facts?.details.bedroomCount,
      "5",
    );
    assert.equal(
      reopened.find((e) => e.id === "other")?.text,
      "شقة أخرى في السالمية",
    );
    assert.equal(
      reopened.find((e) => e.id === "incoming")?.mergedInto,
      "target",
    );
    await assert.rejects(
      inbox.merge("incoming", "other"),
      /IMPORT_TARGET_INVALID/,
    );
  });
test("one failed copy retains original text and accepted files across reopen, retries only failed file and deduplicates content", async () => {
  const storage = memory(),
    copies: string[] = [];
  let offline = true;
  const fileStore = {
    copyToProperty: async (_p: string, id: string) => {
      copies.push(id);
      if (id.endsWith("-1") && offline) throw Error("offline");
      return `file:///private/${id}`;
    },
    delete: async () => {},
  };
  const delivery = parseNativeDelivery({
    id: "receipt",
    text: "شقة للإيجار 400 شهري",
    files: [
      {
        uri: "file:///a.jpg",
        name: "a.jpg",
        mimeType: "image/jpeg",
        sourceIndex: 0,
        hash: "a".repeat(64),
      },
      {
        uri: "file:///b.mp4",
        name: "b.mp4",
        mimeType: "video/mp4",
        sourceIndex: 1,
        hash: "b".repeat(64),
      },
    ],
  });
  assert.equal(
    (await receiveImportDelivery(storage, fileStore, delivery)).complete,
    false,
  );
  let saved = (await createImportInbox(storage).read())[0];
  assert.equal(saved.text, delivery.text);
  assert.equal(saved.files.length, 1);
  assert.equal(saved.failures?.length, 1);
  offline = false;
  copies.length = 0;
  assert.equal(
    (await receiveImportDelivery(storage, fileStore, delivery)).complete,
    true,
  );
  assert.deepEqual(copies, ["receipt-1"]);
  saved = (await createImportInbox(storage).read())[0];
  assert.equal(saved.files.length, 2);
  assert.equal(saved.failures?.length, 0);
  await createImportInbox(storage).add({
    id: "repeat",
    createdAt: "2026-12-16",
    text: "",
    files: [{ ...saved.files[0], id: "new-id" }],
    status: "received",
  });
  await createImportInbox(storage).merge("repeat", "receipt");
  assert.equal(
    (await createImportInbox(storage).read()).find((e) => e.id === "receipt")
      ?.files.length,
    2,
  );
});
