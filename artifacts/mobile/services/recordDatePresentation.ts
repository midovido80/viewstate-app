export function recordDateLabel(
  timestamp: number | undefined,
  language: "ar" | "en",
) {
  if (
    !timestamp ||
    !Number.isFinite(timestamp) ||
    timestamp < Date.UTC(2000, 0, 1) ||
    timestamp > Date.UTC(2100, 0, 1)
  )
    return language === "ar"
      ? "تاريخ الإضافة غير مسجل"
      : "Addition date not recorded";
  const date = new Intl.DateTimeFormat(language === "ar" ? "ar-KW" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kuwait",
  }).format(timestamp);
  return `${language === "ar" ? "أُضيف في" : "Added on"} ${date}`;
}
