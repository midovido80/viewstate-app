import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveVoiceCommand,
  voiceNumber,
  VoiceTurn,
  VoiceDialogue,
  type VoiceScreen,
} from "../services/voiceCapture";

const screen: VoiceScreen = {
  key: "details",
  prompt: "قل السعر ثم الرقم.",
  actions: [
    { phrases: ["احفظ"], confirmation: "تأكيد الحفظ", run: () => "saved" },
  ],
  fields: [{ names: ["السعر"], numeric: true, set: (value) => value }],
};

test("confirmation requires a separate yes, is consumed once, and stop always ends a pending request", () => {
  const dialogue = new VoiceDialogue();
  assert.equal(dialogue.resolve("احفظ", screen).kind, "help");
  assert.equal(dialogue.resolve("توقف", screen).kind, "stop");
  assert.equal(dialogue.resolve("نعم", screen).kind, "unknown");
  dialogue.resolve("احفظ", screen);
  assert.equal(
    dialogue.resolve("نعم", { ...screen, key: "changed-price" }).kind,
    "help",
  );
  dialogue.resolve("احفظ", screen);
  assert.equal(dialogue.resolve("نعم", screen).kind, "action");
  assert.equal(dialogue.resolve("نعم", screen).kind, "unknown");
  dialogue.resolve("احفظ", screen);
  dialogue.reset();
  assert.equal(dialogue.resolve("نعم", screen).kind, "unknown");
});

test("Arabic dictation accepts digits and common Kuwaiti number phrases without inferring mixed commands", () => {
  for (const text of ["٤٥٠", "۴۵۰", "أربعمائة وخمسين", "اربع مية وخمسين"]) {
    assert.equal(voiceNumber(text), "450");
  }
  assert.equal(voiceNumber("٤٥٠٫٥ دينار"), "450.5");
  assert.equal(voiceNumber("السعر مش واضح"), undefined);
  assert.equal(
    resolveVoiceCommand("السعر ٤٥٠ و المنطقة سلوى", screen).kind,
    "unknown",
  );
  const result = resolveVoiceCommand("السعر ٤٥٠", screen);
  assert.equal(result.kind, "field");
  if (result.kind === "field") assert.equal(result.value, "450");
});

test("save is only proposed on a screen which offers it; confirmation is a separate step", () => {
  const result = resolveVoiceCommand("احفظ", screen);
  assert.equal(result.kind, "action");
  if (result.kind === "action")
    assert.equal(result.action.confirmation, "تأكيد الحفظ");
  assert.equal(resolveVoiceCommand("نعم", screen).kind, "unknown");
  assert.equal(
    resolveVoiceCommand("احفظ", { ...screen, actions: [] }).kind,
    "unknown",
  );
  assert.equal(resolveVoiceCommand("أضف أرض للبيع", screen).kind, "unknown");
});

test("one recognition turn applies its first final result once and rejects late results after cancellation", async () => {
  const turn = new VoiceTurn();
  let deliver: (text: string) => void = () => {};
  let cleanups = 0;
  const values: string[] = [];
  await turn.listen(
    async (result) => {
      deliver = result;
      return () => {
        cleanups++;
      };
    },
    (value) => values.push(value),
    assert.fail,
  );
  deliver("السعر 450");
  deliver("السعر 450");
  assert.deepEqual(values, ["السعر 450"]);
  assert.equal(cleanups, 1);
  await turn.listen(
    async (result) => {
      deliver = result;
      return () => {
        cleanups++;
      };
    },
    (value) => values.push(value),
    assert.fail,
  );
  turn.cancel();
  deliver("احفظ");
  assert.deepEqual(values, ["السعر 450"]);
  assert.equal(cleanups, 2);
});

test("closing a session during permission approval prevents a delayed microphone start", async () => {
  const turn = new VoiceTurn();
  let grant: () => void = () => {};
  let starts = 0;
  const listening = turn.listen(
    async (_result, _error, isCurrent) => {
      await new Promise<void>((resolve) => {
        grant = resolve;
      });
      if (isCurrent()) starts++;
      return () => {};
    },
    assert.fail,
    assert.fail,
  );
  turn.cancel();
  grant();
  await listening;
  assert.equal(starts, 0);
});

test("a new turn invalidates the preceding recognizer even if its callbacks arrive late", async () => {
  const turn = new VoiceTurn();
  let previous: (value: string) => void = () => {};
  let current: (value: string) => void = () => {};
  const values: string[] = [];
  await turn.listen(
    async (result) => {
      previous = result;
      return () => {};
    },
    (value) => values.push(value),
    assert.fail,
  );
  await turn.listen(
    async (result) => {
      current = result;
      return () => {};
    },
    (value) => values.push(value),
    assert.fail,
  );
  previous("احفظ");
  current("السعر 500");
  assert.deepEqual(values, ["السعر 500"]);
});
