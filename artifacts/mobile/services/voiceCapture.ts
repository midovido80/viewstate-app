export interface VoiceAction {
  phrases: readonly string[];
  run: () => string | Promise<string>;
  confirmation?: string;
}

export interface VoiceField {
  names: readonly string[];
  numeric?: boolean;
  set: (value: string) => string;
}

export interface VoiceScreen {
  key: string;
  prompt: string;
  actions: readonly VoiceAction[];
  fields?: readonly VoiceField[];
}

export function normalizeVoiceText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (value) => String(value.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (value) => String(value.charCodeAt(0) - 0x6f0))
    .replace(/[،,؛;؟?!。\.]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const spokenNumbers: Record<string, number> = {
  صفر: 0,
  واحد: 1,
  وحده: 1,
  اثنين: 2,
  اثنان: 2,
  ثنتين: 2,
  ثلاث: 3,
  ثلاثه: 3,
  اربع: 4,
  اربعه: 4,
  خمس: 5,
  خمسه: 5,
  ست: 6,
  سته: 6,
  سبع: 7,
  سبعه: 7,
  ثمان: 8,
  ثمانيه: 8,
  تسع: 9,
  تسعه: 9,
  عشره: 10,
  عشرين: 20,
  ثلاثين: 30,
  اربعين: 40,
  خمسين: 50,
  ستين: 60,
  سبعين: 70,
  ثمانين: 80,
  تسعين: 90,
  مئه: 100,
  ميه: 100,
  مائه: 100,
  مئتين: 200,
  ميتين: 200,
  ثلاثمئه: 300,
  ثلاثمائه: 300,
  اربعمئه: 400,
  اربعمائه: 400,
  خمسمئه: 500,
  خمسمائه: 500,
  ستمئه: 600,
  ستمائه: 600,
  سبعمئه: 700,
  سبعمائه: 700,
  ثمانمئه: 800,
  ثمانمائه: 800,
  تسعمئه: 900,
  تسعمائه: 900,
};

export function voiceNumber(text: string): string | undefined {
  const value = normalizeVoiceText(text)
    .replace(/\s*(دينار كويتي|دينار|دنانير)$/, "")
    .trim();
  if (/^\d+(?:[٫.]\d+)?$/.test(value)) return value.replace("٫", ".");
  const tokens = value.replace(/ و(?=\S)/g, " ").split(" ");
  if (
    !tokens.length ||
    tokens.some((token) => spokenNumbers[token] === undefined)
  )
    return;
  let amount = 0;
  for (let index = 0; index < tokens.length; index++) {
    const number = spokenNumbers[tokens[index]];
    if (number > 0 && number < 10 && spokenNumbers[tokens[index + 1]] === 100) {
      amount += number * 100;
      index++;
    } else amount += number;
  }
  return String(amount);
}

export type VoiceResolution =
  | { kind: "action"; action: VoiceAction }
  | { kind: "field"; field: VoiceField; value: string }
  | { kind: "help" | "stop" | "unknown"; message: string };

export function resolveVoiceCommand(
  text: string,
  screen: VoiceScreen,
): VoiceResolution {
  const normalized = normalizeVoiceText(text);
  if (["توقف", "وقف المساعد", "انهاء المحادثه"].includes(normalized))
    return { kind: "stop", message: "تم إيقاف المساعد. بيانات النموذج باقية." };
  if (["مساعده", "الخيارات", "كرر", "ماذا اقول"].includes(normalized))
    return { kind: "help", message: screen.prompt };
  const actions = screen.actions.filter((action) =>
    action.phrases.some((phrase) => normalizeVoiceText(phrase) === normalized),
  );
  if (actions.length === 1) return { kind: "action", action: actions[0] };
  for (const field of screen.fields ?? []) {
    for (const name of field.names) {
      const prefix = normalizeVoiceText(name) + " ";
      if (!normalized.startsWith(prefix)) continue;
      // Preserve the original spelling of dictated text, normalizing only numeric values.
      const raw = text
        .trim()
        .split(/\s+/)
        .slice(name.trim().split(/\s+/).length)
        .join(" ")
        .trim();
      const value = field.numeric ? voiceNumber(raw) : raw;
      if (value) return { kind: "field", field, value };
    }
  }
  return {
    kind: "unknown",
    message:
      "لم أنفذ أي تغيير. قل مساعدة لسماع الأوامر المتاحة، واستخدم أمرًا واحدًا في كل مرة.",
  };
}

/** Confirmation is bound to the exact screen and reviewed values, never to the next form. */
export class VoiceDialogue {
  private pending: { screenKey: string; action: VoiceAction } | undefined;

  reset() {
    this.pending = undefined;
  }

  resolve(text: string, screen: VoiceScreen): VoiceResolution {
    const resolution = resolveVoiceCommand(text, screen);
    if (resolution.kind === "stop") {
      this.reset();
      return resolution;
    }
    const pending = this.pending;
    this.pending = undefined;
    if (pending) {
      if (
        pending.screenKey === screen.key &&
        ["نعم", "اكد الحفظ", "تاكيد"].includes(normalizeVoiceText(text))
      )
        return {
          kind: "action",
          action: { ...pending.action, confirmation: undefined },
        };
      return {
        kind: "help",
        message: "لم يتم الحفظ. يمكنك تعديل البيانات أو طلب الحفظ مجددًا.",
      };
    }
    if (resolution.kind === "action" && resolution.action.confirmation) {
      this.pending = { screenKey: screen.key, action: resolution.action };
      return {
        kind: "help",
        message: resolution.action.confirmation + " قل نعم للتأكيد أو إلغاء.",
      };
    }
    return resolution;
  }
}

/** One final result per turn; cancellation also invalidates pending permission requests. */
export class VoiceTurn {
  private revision = 0;
  private cancelInput: (() => void) | undefined;

  cancel() {
    this.revision++;
    try {
      this.cancelInput?.();
    } catch {
      /* An unavailable audio route must not block cancellation. */
    }
    this.cancelInput = undefined;
  }

  async listen(
    start: (
      result: (text: string) => void,
      error: (message: string) => void,
      isCurrent: () => boolean,
    ) => Promise<() => void>,
    result: (text: string) => void,
    error: (message: string) => void,
  ) {
    this.cancel();
    const revision = this.revision;
    let settled = false;
    const deliver = (callback: (value: string) => void, value: string) => {
      if (settled || revision !== this.revision) return;
      settled = true;
      try {
        this.cancelInput?.();
      } catch {
        /* The result remains usable after audio cleanup failure. */
      }
      this.cancelInput = undefined;
      callback(value);
    };
    try {
      const cancel = await start(
        (text) => deliver(result, text),
        (message) => deliver(error, message),
        () => revision === this.revision && !settled,
      );
      if (revision !== this.revision || settled) cancel();
      else this.cancelInput = cancel;
    } catch {
      deliver(error, "تعذّر تشغيل الميكروفون. يمكنك متابعة النموذج يدويًا.");
    }
  }
}
