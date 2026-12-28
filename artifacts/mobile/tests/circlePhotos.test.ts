import "./platformModuleStubs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  CirclePhotoCache,
  smallestCircleImages,
  publishCirclePhotos,
  readCirclePhoto,
  clearCirclePhotoCaches,
  CIRCLE_PHOTO_BYTES,
  type PreparedCirclePhoto,
} from "../services/circlePhotos";
import type { Property } from "@workspace/property-domain";
const owner = "11111111-1111-4111-8111-111111111111",
  circle = "22222222-2222-4222-8222-222222222222";
const property = {
  core: {
    id: "source",
    propertyType: "apartment",
    locationArea: { id: "salmiya" },
  },
  activeOffer: {
    id: "offer",
    propertyCoreId: "source",
    transaction: "rent",
    rentalPrice: { amount: 400, currencyCode: "KWD" },
    rentalPeriodId: "monthly",
  },
  attachments: Array.from({ length: 8 }, (_, i) => ({
    id: `photo${i}`,
    kind: i === 1 ? "video" : "image",
    order: i,
    managedUri: `file:///private/${i}.jpg`,
    originalName: "PRIVATE.jpg",
    mimeType: i === 1 ? "video/mp4" : "image/jpeg",
    privacy: { classification: "normal", disclosurePolicy: "normal" },
  })),
} as unknown as Property;
const photo = (i: number): PreparedCirclePhoto => ({
  attachmentId: `photo${i}`,
  sourceUri: `file:///private/${i}.jpg`,
  image: {
    bytes: new Uint8Array([255, 216, 255, 217]).buffer,
    hash: String(i).repeat(64),
  },
  thumbnail: {
    bytes: new Uint8Array([255, 216, 255, 217]).buffer,
    hash: String(i + 1).repeat(64),
  },
  preview: "",
});

test("automatically chooses actual five smallest images, ignores videos, stable ties and missing sizes fail explicitly", async () => {
  const sizes = [900, 1, 80, 30, 30, 10, 70, 20];
  let active = 0,
    peak = 0;
  const selected = await smallestCircleImages(property, async (image) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 0));
    active--;
    return sizes[image.order];
  });
  assert.deepEqual(
    selected.map((a) => a.order),
    [5, 7, 3, 4, 6],
  );
  assert.equal(peak, 1);
  assert.deepEqual(
    await smallestCircleImages({ ...property, attachments: [] }, async () => 0),
    [],
  );
  await assert.rejects(
    smallestCircleImages(property, async () => NaN),
    /MISSING/,
  );
});

test("uploads bounded copies serially and publishes a private five-image projection; facts-only uploads nothing", async () => {
  const calls: { path: string; body: any }[] = [];
  let concurrent = 0,
    peak = 0;
  const request = async (
    path: string,
    options?: { body?: string | ArrayBuffer },
  ) => {
    concurrent++;
    peak = Math.max(peak, concurrent);
    calls.push({
      path,
      body:
        typeof options?.body === "string"
          ? JSON.parse(options.body)
          : options?.body,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    concurrent--;
    return Response.json(path.endsWith("vs_circle_my_publication") ? 0 : null);
  };
  await publishCirclePhotos(
    request,
    owner,
    circle,
    property,
    "operation",
    [0, 2, 3, 4, 5].map(photo),
  );
  assert.equal(peak, 1);
  const payload = calls.at(-1)!.body;
  assert.equal(payload.p_photos.length, 5);
  assert.equal(payload.p_approved, true);
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE|file:\/\/|attachments/);
  assert.ok(
    calls
      .filter((c) => c.path.includes("/storage/"))
      .every((c) => c.body instanceof ArrayBuffer),
  );
  calls.length = 0;
  await publishCirclePhotos(request, owner, circle, property, "facts", []);
  assert.equal(calls.length, 2);
  assert.equal(calls.at(-1)!.body.p_approved, false);
  for (const invalid of [
    [...Array(6)].map(() => photo(0)),
    [photo(1)],
    [
      {
        ...photo(0),
        image: {
          ...photo(0).image,
          bytes: new ArrayBuffer(CIRCLE_PHOTO_BYTES + 1),
        },
      },
    ],
  ]) {
    calls.length = 0;
    await assert.rejects(
      publishCirclePhotos(request, owner, circle, property, "bad", invalid),
    );
    assert.equal(calls.length, 0);
  }
});

test("failed upload never publishes partial gallery; immutable duplicates can retry", async () => {
  for (const error of ["InvalidMimeType", "Duplicate"]) {
    const calls: string[] = [];
    const request = async (path: string) => {
      calls.push(path);
      return path.includes("/storage/")
        ? Response.json({ error }, { status: 400 })
        : Response.json(0);
    };
    if (error === "Duplicate")
      await publishCirclePhotos(request, owner, circle, property, "op", [
        photo(0),
      ]);
    else
      await assert.rejects(
        publishCirclePhotos(request, owner, circle, property, "op", [photo(0)]),
        /UPLOAD_FAILED/,
      );
    assert.equal(
      calls.some((p) => p.endsWith("vs_circle_publish_photos")),
      error === "Duplicate",
    );
  }
});

test("cache enforces LRU byte budget and expiry, with no expiry extension on hits", () => {
  let now = 0;
  const cache = new CirclePhotoCache(12, 10, () => now);
  cache.set("a", "aaa");
  cache.set("b", "bbb");
  assert.equal(cache.get("a"), "aaa");
  cache.set("c", "ccc");
  assert.equal(cache.get("b"), undefined);
  now = 9;
  assert.equal(cache.get("a"), "aaa");
  now = 10;
  assert.equal(cache.get("a"), undefined);
  cache.set("large", "x".repeat(100));
  assert.equal(cache.get("large"), undefined);
  cache.clear();
  assert.equal(cache.get("c"), undefined);
});

test("cached reads recheck membership, isolate accounts and invalidate on background; no other image bodies fetched", async () => {
  clearCirclePhotoCaches();
  let permitted = true,
    bodies = 0,
    checks = 0;
  const path = `${circle}/${owner}/${"a".repeat(64)}.jpg`,
    thumbnail = `${circle}/${owner}/${"b".repeat(64)}.jpg`;
  const request = async (url: string) => {
    if (url.includes("/rpc/")) {
      checks++;
      if (!permitted) throw Error("MEMBERSHIP");
      return Response.json([{ image: path, thumbnail }]);
    }
    bodies++;
    assert.equal(url.endsWith(thumbnail), true);
    return new Response(new Uint8Array([255, 216, 255, 217]));
  };
  await readCirclePhoto(request, circle, "publication", 0, "thumbnail");
  await readCirclePhoto(request, circle, "publication", 0, "thumbnail");
  assert.equal(bodies, 1);
  assert.equal(checks, 2);
  permitted = false;
  await assert.rejects(
    readCirclePhoto(request, circle, "publication", 0, "thumbnail"),
    /MEMBERSHIP/,
  );
  permitted = true;
  await readCirclePhoto(
    (url) => request(url),
    circle,
    "publication",
    0,
    "thumbnail",
  );
  assert.equal(bodies, 2);
  clearCirclePhotoCaches();
  await readCirclePhoto(request, circle, "publication", 0, "thumbnail");
  assert.equal(bodies, 3);
});

test("an empty authorized photo manifest is distinct from a failed request and never downloads storage", async () => {
  const calls: string[] = [];
  await assert.rejects(
    readCirclePhoto(
      async (path) => {
        calls.push(path);
        return Response.json([]);
      },
      circle,
      "publication",
      0,
      "thumbnail",
    ),
    /CIRCLE_PHOTO_EMPTY/,
  );
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes("/rpc/"));
  await assert.rejects(
    readCirclePhoto(
      async () => {
        throw Error("NETWORK_FAILURE");
      },
      circle,
      "publication",
      0,
      "thumbnail",
    ),
    /NETWORK_FAILURE/,
  );
  await assert.rejects(
    readCirclePhoto(
      async () => Response.json({ invalid: true }),
      circle,
      "publication",
      0,
      "thumbnail",
    ),
    /CIRCLE_PHOTO_UNAVAILABLE/,
  );
});
