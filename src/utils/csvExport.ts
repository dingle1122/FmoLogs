const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/

export function escapeCsvCell(val: unknown): string {
  let s = String(val ?? '')
  if (FORMULA_PREFIX_RE.test(s)) {
    s = `'${s}`
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function buildCsvContent(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((cell) => escapeCsvCell(cell)).join(',')
  if (rows.length === 0) return headerLine
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
  return `${headerLine}\n${bodyLines.join('\n')}`
}
