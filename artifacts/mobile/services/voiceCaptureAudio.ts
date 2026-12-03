import { Platform } from "react-native";

export const VOICE_EXPERIMENT_ENABLED =
  process.env.EXPO_PUBLIC_VOICE_EXPERIMENT === "1";

type RecognitionModule =
  typeof import("expo-speech-recognition").ExpoSpeechRecognitionModule;
type WebRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
};

export async function startVoiceInput(
  result: (text: string) => void,
  error: (message: string) => void,
  isCurrent: () => boolean,
): Promise<() => void> {
  if (Platform.OS === "web") {
    const host = globalThis as typeof globalThis & {
      SpeechRecognition?: new () => WebRecognition;
      webkitSpeechRecognition?: new () => WebRecognition;
    };
    const Constructor = host.SpeechRecognition ?? host.webkitSpeechRecognition;
    if (!Constructor) throw Error("VOICE_UNAVAILABLE");
    const input = new Constructor();
    input.lang = "ar-KW";
    input.continuous = false;
    input.interimResults = false;
    let received = false;
    input.onresult = (event) => {
      const text = event.results?.[event.resultIndex ?? 0]?.[0]?.transcript;
      if (text) {
        received = true;
        result(text);
      }
    };
    input.onerror = () => {
      received = true;
      error(
        "تعذّر التعرّف على الصوت. تحقق من إذن الميكروفون والاتصال، ثم أعد تشغيل الجلسة.",
      );
    };
    input.onend = () => {
      if (!received)
        error("لم أسمع أمرًا. أعد تشغيل الجلسة عندما تكون جاهزًا.");
    };
    const timer = setTimeout(
      () => error("انتهت مهلة الاستماع. أعد تشغيل الجلسة."),
      25000,
    );
    try {
      input.start();
    } catch (failure) {
      clearTimeout(timer);
      throw failure;
    }
    return () => {
      clearTimeout(timer);
      input.onresult = null;
      input.onerror = null;
      input.onend = null;
      input.abort();
    };
  }

  let input: RecognitionModule;
  try {
    input = require("expo-speech-recognition").ExpoSpeechRecognitionModule;
  } catch {
    error(
      "هذه النسخة لا تتضمن أدوات الصوت. يلزم تثبيت بناء التجربة، ويمكنك متابعة الإدخال يدويًا.",
    );
    return () => {};
  }
  if (!input.isRecognitionAvailable()) throw Error("VOICE_UNAVAILABLE");
  const permission = await input.requestPermissionsAsync();
  if (!isCurrent()) return () => {};
  if (!permission.granted) {
    error(
      "لم يُمنح إذن الميكروفون والتعرّف على الكلام. يمكنك متابعة الإدخال يدويًا.",
    );
    return () => {};
  }
  let received = false;
  const listeners = [
    input.addListener("result", (event) => {
      if (event.isFinal && event.results[0]?.transcript) {
        received = true;
        result(event.results[0].transcript);
      }
    }),
    input.addListener("error", () => {
      received = true;
      error(
        "تعذّر سماع الأمر. تحقق من اللغة والميكروفون والاتصال، ثم أعد تشغيل الجلسة.",
      );
    }),
    input.addListener("end", () => {
      if (!received) error("لم أسمع أمرًا. أعد تشغيل الجلسة.");
    }),
  ];
  const cancel = () => {
    listeners.forEach((listener) => listener.remove());
    input.abort();
  };
  const timer = setTimeout(
    () => error("انتهت مهلة الاستماع. أعد تشغيل الجلسة."),
    25000,
  );
  try {
    input.start({
      lang: "ar-KW",
      continuous: false,
      interimResults: false,
      recordingOptions: { persist: false },
    });
  } catch (failure) {
    clearTimeout(timer);
    cancel();
    throw failure;
  }
  return () => {
    clearTimeout(timer);
    cancel();
  };
}

export function speakVoiceReply(text: string, done: () => void): () => void {
  let finished = false;
  const complete = () => {
    if (!finished) {
      finished = true;
      clearTimeout(timer);
      done();
    }
  };
  const timer = setTimeout(complete, 18000);
  if (Platform.OS === "web" && typeof speechSynthesis !== "undefined") {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ar-KW";
    utterance.onend = complete;
    utterance.onerror = complete;
    speechSynthesis.speak(utterance);
    return () => {
      finished = true;
      clearTimeout(timer);
      speechSynthesis.cancel();
    };
  }
  try {
    const speech: typeof import("expo-speech") = require("expo-speech");
    speech.speak(text, {
      language: "ar-KW",
      onDone: complete,
      onError: complete,
      onStopped: complete,
    });
    return () => {
      finished = true;
      clearTimeout(timer);
      void speech.stop();
    };
  } catch {
    complete();
    return () => {
      finished = true;
      clearTimeout(timer);
    };
  }
}
