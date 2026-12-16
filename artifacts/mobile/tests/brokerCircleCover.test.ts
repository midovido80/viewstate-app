import "./platformModuleStubs";
import test from "node:test";
import assert from "node:assert/strict";
import { publishReviewedCircleProperty } from "../services/circleCover";
import {
  createLiteralText,
  createPrivacyMetadata,
  type Property,
} from "@workspace/property-domain";
const owner = "11111111-1111-4111-8111-111111111111",
  circle = "22222222-2222-4222-8222-222222222222";
const property = {
  core: {
    id: "source",
    propertyType: "apartment",
    locationArea: { id: "salmiya" },
    privateNotes: createLiteralText(
      "PRIVATE_OWNER_PHONE_123",
      createPrivacyMetadata("private_notes", "never"),
    ),
  },
  activeOffer: {
    id: "offer",
    propertyCoreId: "source",
    transaction: "rent",
    rentalPrice: { amount: 400, currencyCode: "KWD" },
    rentalPeriodId: "monthly",
  },
  attachments: [
    {
      id: "photo",
      kind: "image",
      managedUri: "file:///private/a.jpg",
      mimeType: "image/jpeg",
      originalName: "PRIVATE_ORIGINAL.jpg",
      order: 0,
      privacy: createPrivacyMetadata("normal", "normal"),
    },
  ],
} as unknown as Property;
test("facts-only publication uploads no files; explicit reviewed cover uploads only sanitized bytes without private fields", async () => {
  const calls: { path: string; body: unknown }[] = [];
  const request = async (
    path: string,
    options?: { body?: string | ArrayBuffer },
  ) => {
    calls.push({
      path,
      body:
        typeof options?.body === "string"
          ? JSON.parse(options.body)
          : options?.body,
    });
    return Response.json(path.endsWith("vs_circle_my_publication") ? 0 : null);
  };
  await publishReviewedCircleProperty(
    request,
    owner,
    circle,
    property,
    "operation",
  );
  assert.equal(
    calls.some((c) => c.path.includes("/storage/")),
    false,
  );
  assert.deepEqual((calls.at(-1)?.body as any).p_object, null);
  assert.equal(JSON.stringify(calls).includes("PRIVATE_"), false);
  calls.length = 0;
  const bytes = new Uint8Array([255, 216, 255, 217]).buffer;
  const cover = {
    uri: "file:///cache/clean.jpg",
    sourceUri: "file:///private/a.jpg",
    bytes,
    hash: "a".repeat(64),
    attachmentId: "photo",
  };
  await publishReviewedCircleProperty(
    request,
    owner,
    circle,
    property,
    "operation",
    cover,
  );
  assert.equal(
    calls[0].path,
    `/storage/v1/object/circle-property-covers/${circle}/${owner}/${cover.hash}.jpg`,
  );
  assert.equal(calls[0].body, bytes);
  assert.equal((calls.at(-1)?.body as any).p_approved, true);
  assert.equal(JSON.stringify(calls).includes("PRIVATE_"), false);
  calls.length = 0;
  await assert.rejects(
    publishReviewedCircleProperty(
      request,
      owner,
      circle,
      property,
      "operation",
      { ...cover, sourceUri: "file:///private/replaced.jpg" },
    ),
    /CIRCLE_COVER_INVALID/,
  );
  assert.deepEqual(
    calls,
    [],
    "a changed photo requires a new review before any publication",
  );
});
