// A leading = + - @ (or tab / CR) makes Excel and Sheets run the cell as a formula.
const FORMULA_PREFIX = /^[=+\-@\t\r]/;
// Control characters a spreadsheet should never receive (CR/LF handled first).
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** One quoted CSV cell, safe against formula injection and stray control bytes. */
export function csvCell(value: unknown): string {
  const text = String(value ?? "")
    .replace(/\r\n?/g, " ")
    .replace(/\n/g, " ")
    .replace(CONTROL_CHARS, "");
  const safe = FORMULA_PREFIX.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
