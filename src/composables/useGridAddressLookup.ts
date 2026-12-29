import { ref } from 'vue'
import { gridToAddress } from '@/platform/gridService'
import { formatGridAddress } from '@/utils/geo'

export function useGridAddressLookup() {
  const addressMap = ref<Record<string, string>>({})
  const inFlight = new Set<string>()
  const inFlightPromises = new Map<string, Promise<string>>()

  function normalizeKey(grid?: string | null): string {
    return String(grid || '')
      .trim()
      .toUpperCase()
  }

  async function resolveGrid(grid?: string | null): Promise<string> {
    const key = normalizeKey(grid)
    if (!key) return ''
    if (key in addressMap.value) return addressMap.value[key]

    const pending = inFlightPromises.get(key)
    if (pending) return pending

    inFlight.add(key)
    const promise = (async () => {
      try {
        const result = await gridToAddress(key)
        const formatted = formatGridAddress(result)
        addressMap.value = {
          ...addressMap.value,
          [key]: formatted
        }
        return formatted
      } catch {
        return ''
      } finally {
        inFlight.delete(key)
        inFlightPromises.delete(key)
      }
    })()

    inFlightPromises.set(key, promise)
    return promise
  }

  async function ensureGrid(grid?: string | null): Promise<void> {
    const key = normalizeKey(grid)
    if (!key || key in addressMap.value || inFlight.has(key)) return
    await resolveGrid(key)
  }

  function getGridAddress(grid?: string | null): string {
    const key = normalizeKey(grid)
    if (!key) return ''
    return addressMap.value[key] || ''
  }

  return {
    addressMap,
    resolveGrid,
    ensureGrid,
    getGridAddress
  }
}
