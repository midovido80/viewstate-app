import { useEffect, useRef, useState } from "react";
import { useUserData } from "@/contexts/UserDataContext";
import {
  pickExcelProperties,
  exportExcelPropertyTemplate,
  excelErrorMessage,
} from "@/services/excelPropertyDevice";
import {
  reviewExcelRows,
  saveReviewedExcelRows,
  type ReviewedExcelRow,
  type ExcelSaveResult,
} from "@/services/excelPropertyImport";
import type { ExcelRow } from "@/services/excelWorkbook";

export function useExcelPropertyImport(ar: boolean) {
  const data = useUserData();
  const [rows, setRows] = useState<ReviewedExcelRow[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [results, setResults] = useState<readonly ExcelSaveResult[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"read" | "save" | "template" | null>(null);
  const lock = useRef(false),
    active = useRef(true),
    rawRows = useRef<ExcelRow[]>([]);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, [data]);
  const assertActive = () => {
    if (!active.current) throw Error("EXCEL_SCREEN_CLOSED");
    data.media.access?.assertActive();
  };
  const operation = async (
    kind: NonNullable<typeof busy>,
    work: () => Promise<void>,
  ) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      assertActive();
      await work();
    } catch (cause) {
      if (active.current) setError(excelErrorMessage(cause, ar));
    } finally {
      lock.current = false;
      if (active.current) setBusy(null);
    }
  };
  const review = async (raw: ExcelRow[]) => {
    const [properties, deleted] = await Promise.all([
      data.store.getProperties(),
      data.store.getDeletedPropertyIds?.() ?? [],
    ]);
    assertActive();
    return reviewExcelRows(raw, properties, deleted);
  };
  const pick = () =>
    operation("read", async () => {
      const file = await pickExcelProperties();
      assertActive();
      if (!file) return;
      const preview = await review(file.rows);
      rawRows.current = file.rows;
      setName(file.name);
      setRows(preview);
      setResults([]);
      setSelected(
        new Set(
          preview
            .filter(
              (row) =>
                row.property &&
                !row.errors.length &&
                !row.warnings.length &&
                !row.existingId,
            )
            .map((row) => row.number),
        ),
      );
    });
  const template = () =>
    operation("template", async () => {
      await exportExcelPropertyTemplate();
      assertActive();
      setNotice(
        ar
          ? "تم تجهيز النموذج وفتح خيارات حفظه. افتحه في Excel وأضف عقاراتك في ورقة «العقارات»."
          : "Template prepared and save options opened. Add your properties to the العقارات sheet in Excel.",
      );
    });
  const save = () =>
    operation("save", async () => {
      setResults([]);
      const saved = await saveReviewedExcelRows({
        rows,
        selected,
        store: data.store,
        assertActive,
        progress: (value) => {
          if (active.current) setResults(value);
        },
      });
      assertActive();
      const preview = await review(rawRows.current);
      setRows(preview);
      setSelected(
        new Set(
          saved
            .filter((result) => result.status === "failed")
            .map((result) => result.number),
        ),
      );
      setNotice(
        ar
          ? "انتهت المحاولة. راجع نتيجة كل صف؛ يمكنك إعادة محاولة الصفوف التي تعذر حفظها. التفاصيل والصور تستكمل من صفحة العقار."
          : "Attempt finished. Check each row; failed rows can be retried. Complete details and photos from the property page.",
      );
    });
  const toggle = (row: ReviewedExcelRow) => {
    if (lock.current || !row.property || row.errors.length || row.existingId)
      return;
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(row.number)) next.delete(row.number);
      else next.add(row.number);
      return next;
    });
  };
  return {
    rows,
    selected,
    results,
    name,
    error,
    notice,
    busy,
    pick,
    template,
    save,
    toggle,
  };
}
