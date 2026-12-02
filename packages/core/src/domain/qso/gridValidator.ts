/**
 * Maidenhead Grid 校验与归一化（与平台无关的纯函数）。
 */

export type GridErrorCode =
  | 'GRID_EMPTY'
  | 'GRID_INVALID_LENGTH'
  | 'GRID_INVALID_FIELD'
  | 'GRID_INVALID_SQUARE'
  | 'GRID_INVALID_SUBSQUARE'
  | 'GRID_INVALID_EXTSQUARE'

export interface GridValidation {
  valid: boolean
  grid?: string
  errorCode?: GridErrorCode
  error?: string
}

export function normalizeGrid(grid: string | null | undefined): string {
  if (!grid) return ''
  return grid.trim().toUpperCase()
}

export function validateGrid(grid: string | null | undefined): GridValidation {
  const normalized = normalizeGrid(grid)
  if (!normalized) {
    return { valid: false, errorCode: 'GRID_EMPTY', error: 'GRID_EMPTY' }
  }

  if (normalized.length < 4 || normalized.length > 8 || normalized.length % 2 !== 0) {
    return { valid: false, errorCode: 'GRID_INVALID_LENGTH', error: 'GRID_INVALID_LENGTH' }
  }

  const fieldPart = normalized.substring(0, 2)
  if (!/^[A-R]{2}$/.test(fieldPart)) {
    return { valid: false, errorCode: 'GRID_INVALID_FIELD', error: 'GRID_INVALID_FIELD' }
  }

  const squarePart = normalized.substring(2, 4)
  if (!/^[0-9]{2}$/.test(squarePart)) {
    return { valid: false, errorCode: 'GRID_INVALID_SQUARE', error: 'GRID_INVALID_SQUARE' }
  }

  if (normalized.length >= 6) {
    const subSquarePart = normalized.substring(4, 6)
    if (!/^[A-X]{2}$/.test(subSquarePart)) {
      return { valid: false, errorCode: 'GRID_INVALID_SUBSQUARE', error: 'GRID_INVALID_SUBSQUARE' }
    }
  }

  if (normalized.length >= 8) {
    const extSquarePart = normalized.substring(6, 8)
    if (!/^[0-9]{2}$/.test(extSquarePart)) {
      return { valid: false, errorCode: 'GRID_INVALID_EXTSQUARE', error: 'GRID_INVALID_EXTSQUARE' }
    }
  }

  return { valid: true, grid: normalized }
}
