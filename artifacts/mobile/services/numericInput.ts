/** Commas with three-digit groups mean thousands; dot/٫ are decimal separators.
 * Keep short legacy decimal commas (12,5), but reject malformed/mixed grouping.
 * The caller retains the original text so typing and validation never hide it.
 */
export function parseNumericInput(input: string, options: { trailingDecimal?: boolean } = {}): number | undefined {
  let text = input.trim()
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٫/g, '.');
  if (text.includes(',') && text.includes('٬')) return undefined;
  if (/[,٬]/.test(text)) {
    const separator = text.includes('٬') ? '٬' : ',';
    const grouped = new RegExp(`^[1-9]\\d{0,2}(?:${separator}\\d{3})+(?:\\.\\d+)?$`);
    if (grouped.test(text)) text = text.split(separator).join('');
    else if (separator === ',' && /^\d+,\d{1,2}$/.test(text)) text = text.replace(',', '.');
    else return undefined;
  }
  const pattern = options.trailingDecimal ? /^(?:\d+(?:\.\d*)?|\.\d+)$/ : /^\d+(?:\.\d+)?$/;
  if (!pattern.test(text)) return undefined;
  const amount = Number(text);
  return Number.isFinite(amount) && amount <= Number.MAX_SAFE_INTEGER ? amount : undefined;
}
