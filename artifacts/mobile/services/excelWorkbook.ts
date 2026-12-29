import JSZip from "jszip";
import { DOMParser, onWarningStopParsing } from "@xmldom/xmldom";

export const EXCEL_MAX_BYTES = 5 * 1024 * 1024;
export const EXCEL_MAX_ROWS = 500;
export const EXCEL_SHEET = "العقارات";
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_REL =
  "http://schemas.openxmlformats.org/package/2006/relationships";
const fail = (code = "EXCEL_INVALID"): never => {
  throw Error(code);
};
export interface ExcelCell {
  value: string;
  error?: "formula" | "cell";
}
export interface ExcelRow {
  number: number;
  cells: ExcelCell[];
}

function inspectArchive(bytes: Uint8Array) {
  if (bytes.length > EXCEL_MAX_BYTES) fail("EXCEL_TOO_LARGE");
  if (bytes.length < 22) fail();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (
      view.getUint32(i, true) === 0x06054b50 &&
      i + 22 + view.getUint16(i + 20, true) === bytes.length
    ) {
      end = i;
      break;
    }
  }
  if (end < 0 || view.getUint16(end + 4, true) || view.getUint16(end + 6, true))
    fail();
  const count = view.getUint16(end + 10, true),
    start = view.getUint32(end + 16, true);
  if (
    !count ||
    count > 128 ||
    view.getUint16(end + 8, true) !== count ||
    start + view.getUint32(end + 12, true) !== end
  )
    fail();
  let at = start,
    total = 0;
  const names = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) fail();
    const packed = view.getUint32(at + 20, true),
      size = view.getUint32(at + 24, true);
    const length = view.getUint16(at + 28, true),
      extra = view.getUint16(at + 30, true),
      comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    if (
      at + 46 + length + extra + comment > end ||
      local + 30 > start ||
      view.getUint32(local, true) !== 0x04034b50 ||
      view.getUint16(at + 8, true) & 1 ||
      ![0, 8].includes(view.getUint16(at + 10, true))
    )
      fail();
    const raw = bytes.subarray(at + 46, at + 46 + length);
    if ([...raw].some((n) => n < 32 || n > 126)) fail();
    const name = String.fromCharCode(...raw);
    if (
      names.has(name) ||
      name.startsWith("/") ||
      name.includes("\\") ||
      name.split("/").includes("..")
    )
      fail();
    names.add(name);
    if (/vbaProject|externalLinks|embeddings/i.test(name))
      fail("EXCEL_UNSUPPORTED");
    const localLength = view.getUint16(local + 26, true),
      localExtra = view.getUint16(local + 28, true);
    if (
      localLength !== length ||
      !raw.every((n, j) => n === bytes[local + 30 + j]) ||
      local + 30 + localLength + localExtra + packed > start
    )
      fail();
    total += size;
    if (
      size > 4 * 1024 * 1024 ||
      total > 12 * 1024 * 1024 ||
      size > Math.max(packed, 1) * 300
    )
      fail("EXCEL_TOO_LARGE");
    at += 46 + length + extra + comment;
  }
  if (at !== end) fail();
}

export async function readExcelWorkbook(
  bytes: Uint8Array,
): Promise<ExcelRow[]> {
  inspectArchive(bytes);
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const xml = async (path: string) => {
    const file = zip.file(path);
    if (!file) return fail();
    const text = await file.async("string");
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) fail();
    return new DOMParser({ onError: onWarningStopParsing }).parseFromString(
      text,
      "application/xml",
    );
  };
  const workbook = await xml("xl/workbook.xml");
  const sheets = Array.from(
    workbook.getElementsByTagNameNS(NS, "sheet"),
  ).filter((sheet) => sheet.getAttribute("name") === EXCEL_SHEET);
  if (sheets.length !== 1) fail("EXCEL_SHEET_MISSING");
  const rels = await xml("xl/_rels/workbook.xml.rels");
  const relation = Array.from(
    rels.getElementsByTagNameNS(PACKAGE_REL, "Relationship"),
  ).find((r) => r.getAttribute("Id") === sheets[0].getAttributeNS(REL, "id"));
  const target = relation?.getAttribute("Target")?.replace(/^\/xl\//, "");
  if (
    !target ||
    relation?.getAttribute("TargetMode") === "External" ||
    !/^worksheets\/[a-zA-Z0-9_-]+\.xml$/.test(target)
  )
    fail();
  const sheet = await xml(`xl/${target}`);
  if (sheet.getElementsByTagNameNS(NS, "mergeCell").length)
    fail("EXCEL_MERGED_CELLS");
  const shared = zip.file("xl/sharedStrings.xml")
    ? Array.from(
        (await xml("xl/sharedStrings.xml")).getElementsByTagNameNS(NS, "si"),
      ).map((si) =>
        Array.from(si.getElementsByTagNameNS(NS, "t"))
          .map((t) => t.textContent ?? "")
          .join(""),
      )
    : [];
  const dateStyles = new Set<number>();
  if (zip.file("xl/styles.xml")) {
    const styles = await xml("xl/styles.xml");
    const custom = new Map(
      Array.from(styles.getElementsByTagNameNS(NS, "numFmt")).map((f) => [
        Number(f.getAttribute("numFmtId")),
        f.getAttribute("formatCode") ?? "",
      ]),
    );
    const formats = styles.getElementsByTagNameNS(NS, "cellXfs")[0];
    if (formats)
      Array.from(formats.getElementsByTagNameNS(NS, "xf")).forEach(
        (f, index) => {
          const id = Number(f.getAttribute("numFmtId"));
          const format = (custom.get(id) ?? "").replace(
            /"[^"]*"|\\.|\[[^\]]*\]/g,
            "",
          );
          if (
            (id >= 14 && id <= 22) ||
            (id >= 27 && id <= 36) ||
            (id >= 45 && id <= 58) ||
            /[ymdhs]/i.test(format)
          )
            dateStyles.add(index);
        },
      );
  }
  const rows: ExcelRow[] = [],
    seen = new Set<number>();
  const elements = Array.from(sheet.getElementsByTagNameNS(NS, "row"));
  if (elements.length > EXCEL_MAX_ROWS + 100) fail("EXCEL_TOO_MANY_ROWS");
  for (const row of elements) {
    const number = Number(row.getAttribute("r"));
    if (
      !Number.isSafeInteger(number) ||
      number < 1 ||
      number > 1000000 ||
      seen.has(number)
    )
      fail();
    seen.add(number);
    const cells: ExcelCell[] = [],
      columns = new Set<number>();
    for (const cell of Array.from(row.getElementsByTagNameNS(NS, "c"))) {
      const match = /^([A-Z]{1,3})(\d+)$/.exec(cell.getAttribute("r") ?? "");
      if (!match || Number(match[2]) !== number) throw Error("EXCEL_INVALID");
      const column =
        [...match[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      if (column > 63 || columns.has(column)) fail("EXCEL_COLUMNS");
      columns.add(column);
      const type = cell.getAttribute("t"),
        raw = cell.getElementsByTagNameNS(NS, "v")[0]?.textContent ?? "";
      let value = raw,
        error: ExcelCell["error"];
      if (type === "s") {
        if (!/^\d+$/.test(raw) || shared[Number(raw)] === undefined) fail();
        value = shared[Number(raw)];
      } else if (type === "inlineStr")
        value = Array.from(cell.getElementsByTagNameNS(NS, "t"))
          .map((t) => t.textContent ?? "")
          .join("");
      else if (type && type !== "n" && type !== "str") error = "cell";
      if (cell.getElementsByTagNameNS(NS, "f").length) error = "formula";
      if (
        raw &&
        (!type || type === "n") &&
        dateStyles.has(Number(cell.getAttribute("s") ?? "0"))
      )
        error = "cell";
      if (value.length > 4000) fail("EXCEL_CELL_TOO_LONG");
      cells[column] = { value: value.trim(), ...(error ? { error } : {}) };
    }
    if (cells.some((cell) => cell?.value || cell?.error))
      rows.push({ number, cells });
  }
  rows.sort((a, b) => a.number - b.number);
  if (rows.length > EXCEL_MAX_ROWS + 1) fail("EXCEL_TOO_MANY_ROWS");
  return rows;
}

const escapeXml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (ch) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[ch]!,
  );
function columnName(index: number): string {
  let result = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  return result;
}
export async function writeExcelWorkbook(
  sheets: { name: string; rows: readonly (readonly string[])[] }[],
): Promise<Uint8Array> {
  const zip = new JSZip();
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  zip.file(
    "[Content_Types].xml",
    declaration +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
  );
  zip.file(
    "_rels/.rels",
    declaration +
      `<Relationships xmlns="${PACKAGE_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    "xl/workbook.xml",
    declaration +
      `<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    declaration +
      `<Relationships xmlns="${PACKAGE_REL}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`,
  );
  sheets.forEach((sheet, index) =>
    zip.file(
      `xl/worksheets/sheet${index + 1}.xml`,
      declaration +
        `<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${Math.max(1, ...sheet.rows.map((r) => r.length))}" width="24" customWidth="1"/></cols><sheetData>${sheet.rows.map((row, i) => `<row r="${i + 1}">${row.map((value, j) => `<c r="${columnName(j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`).join("")}</row>`).join("")}</sheetData></worksheet>`,
    ),
  );
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
