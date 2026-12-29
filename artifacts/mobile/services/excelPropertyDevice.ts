import { Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { EXCEL_MAX_BYTES, readExcelWorkbook } from "./excelWorkbook";
import { createExcelPropertyTemplate } from "./excelPropertyImport";

export async function pickExcelProperties() {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/octet-stream",
    ],
    multiple: false,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset || !/\.xlsx$/i.test(asset.name)) throw Error("EXCEL_EXTENSION");
  if (asset.size !== undefined && asset.size > EXCEL_MAX_BYTES)
    throw Error("EXCEL_TOO_LARGE");
  let bytes: Uint8Array;
  if (Platform.OS === "web") {
    const file = asset.file;
    if (!file || file.size > EXCEL_MAX_BYTES) throw Error("EXCEL_TOO_LARGE");
    bytes = new Uint8Array(await file.arrayBuffer());
  } else {
    const file = new FileSystem.File(asset.uri);
    if (file.size > EXCEL_MAX_BYTES) throw Error("EXCEL_TOO_LARGE");
    bytes = await file.bytes();
  }
  return { name: asset.name, rows: await readExcelWorkbook(bytes) };
}

export async function exportExcelPropertyTemplate() {
  const bytes = await createExcelPropertyTemplate();
  const name = "ViewState-property-template.xlsx";
  const mime =
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(
      new Blob([bytes.slice().buffer as ArrayBuffer], { type: mime }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } else {
    if (!(await Sharing.isAvailableAsync()))
      throw Error("EXCEL_SHARE_UNAVAILABLE");
    const file = new FileSystem.File(FileSystem.Paths.cache, name);
    file.create({ overwrite: true });
    file.write(bytes);
    await Sharing.shareAsync(file.uri, {
      mimeType: mime,
      UTI: "org.openxmlformats.spreadsheetml.sheet",
      dialogTitle: "ViewState Excel",
    });
  }
}

const errors: Record<string, readonly [string, string]> = {
  EXCEL_EXTENSION: [
    "اختر ملف Excel بصيغة XLSX. ملفات XLS وCSV غير مدعومة في هذه المرحلة.",
    "Choose an XLSX workbook. XLS and CSV are not supported yet.",
  ],
  EXCEL_TOO_LARGE: [
    "الملف أو محتواه أكبر من الحد المسموح. استخدم ملفًا بسيطًا لا يتجاوز 5 ميغابايت دون صور.",
    "The workbook or its contents exceed the limit. Use a simple file under 5 MB without images.",
  ],
  EXCEL_TOO_MANY_ROWS: [
    "الحد الأقصى 500 عقار في الملف. قسم البيانات على ملفات أصغر.",
    "Maximum 500 properties per workbook. Split it into smaller files.",
  ],
  EXCEL_SHEET_MISSING: [
    "لم أجد ورقة باسم «العقارات». استخدم النموذج الجاهز واحتفظ باسم الورقة.",
    "The العقارات sheet is missing. Use the template and keep its sheet name.",
  ],
  EXCEL_HEADERS: [
    "عناوين الأعمدة لا تطابق النموذج. احتفظ بالعناوين وترتيبها في الصف الأول.",
    "Headers do not match the template. Keep the original headers in order in row 1.",
  ],
  EXCEL_EMPTY: [
    "ورقة العقارات فارغة. أضف عقارات تحت العناوين ثم أعد رفع الملف.",
    "The property sheet is empty. Add properties below the headers and upload again.",
  ],
  EXCEL_MERGED_CELLS: [
    "أزل دمج الخلايا من ورقة العقارات ثم أعد رفع الملف.",
    "Unmerge cells on the property sheet and upload again.",
  ],
  EXCEL_UNSUPPORTED: [
    "استخدم ملف XLSX بسيطًا دون ماكرو أو روابط بيانات خارجية أو ملفات مضمنة.",
    "Use a simple XLSX without macros, external data links or embedded files.",
  ],
  EXCEL_CELL_TOO_LONG: [
    "يوجد نص أطول من 4000 حرف في خلية. اختصره ثم أعد رفع الملف.",
    "A cell exceeds 4000 characters. Shorten it and upload again.",
  ],
  EXCEL_COLUMNS: [
    "يوجد عمود خارج حدود النموذج. انقل البيانات إلى النموذج الجاهز.",
    "A column exceeds the template limits. Move your data into the template.",
  ],
  EXCEL_SHARE_UNAVAILABLE: [
    "خيارات حفظ النموذج غير متاحة على هذا الجهاز.",
    "Template sharing is unavailable on this device.",
  ],
};
export function excelErrorMessage(error: unknown, ar: boolean): string {
  const code = error instanceof Error ? error.message : "";
  return (
    errors[code]?.[ar ? 0 : 1] ??
    (ar
      ? "تعذر إكمال العملية. تحقق من أن الملف XLSX سليم وغير محمي بكلمة مرور ثم حاول مرة أخرى. إذا بدأ الحفظ فالعقارات المحفوظة تبقى محفوظة؛ أعد رفع الملف للاستكمال."
      : "Could not complete the operation. Check the workbook is valid XLSX and not password protected, then retry. Any properties already saved remain saved; upload the same file to continue.")
  );
}
