function cell(value) {
  let text = value == null ? '' : String(value);
  // Public strings must not become formulas when opened in spreadsheet software.
  if (typeof value === 'string' && /^\s*[=+\-@]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
export function csv(headers, rows) {
  return [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
