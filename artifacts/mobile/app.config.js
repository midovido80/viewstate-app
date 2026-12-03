module.exports = ({ config }) => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  let result = googleServicesFile
    ? { ...config, android: { ...config.android, googleServicesFile } }
    : config;
  if (process.env.EXPO_PUBLIC_VOICE_EXPERIMENT === "1") {
    result = {
      ...result,
      name: "ViewState صوت تجريبي",
      scheme: ["viewstate-voice-experiment"],
      runtimeVersion: "viewstate-voice-experiment-1",
      updates: { ...result.updates, enabled: false },
      android: {
        ...result.android,
        package: "com.midovido80.viewstateapp.voiceexperiment",
        blockedPermissions: result.android.blockedPermissions.filter(
          (permission) => permission !== "android.permission.RECORD_AUDIO",
        ),
      },
      plugins: [
        ...result.plugins.map((plugin) => {
          if (!Array.isArray(plugin)) return plugin;
          if (plugin[0] === "expo-image-picker")
            return [
              plugin[0],
              {
                ...plugin[1],
                microphonePermission:
                  "السماح لـ ViewState باستخدام الميكروفون أثناء جلسة المساعد الصوتي.",
              },
            ];
          if (plugin[0] === "expo-audio")
            return [
              plugin[0],
              {
                ...plugin[1],
                microphonePermission:
                  "السماح لـ ViewState باستخدام الميكروفون أثناء جلسة المساعد الصوتي.",
                recordAudioAndroid: true,
              },
            ];
          return plugin;
        }),
        [
          "expo-speech-recognition",
          {
            microphonePermission:
              "السماح لـ ViewState باستخدام الميكروفون أثناء جلسة المساعد الصوتي.",
            speechRecognitionPermission:
              "السماح بتحويل كلامك إلى نص لإدخال البيانات بالصوت.",
          },
        ],
      ],
    };
  }
  return result;
};
