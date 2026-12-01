import { desktop } from './desktop'
import type { Snapshot } from './types'

// Snapshot IDs describe immutable versions. Share both in-flight requests and results.
const snapshots = new Map<number,Promise<Snapshot>>()
export function clearVisualSnapshots() { snapshots.clear() }

export function visualSnapshot(id: number): Promise<Snapshot> {
  const existing = snapshots.get(id)
  if (existing) {
    snapshots.delete(id)
    snapshots.set(id,existing)
    return existing
  }
  const response = desktop.snapshot(id).catch(error => {
    if (snapshots.get(id) === response) snapshots.delete(id)
    throw error
  })
  snapshots.set(id,response)
  if (snapshots.size > 16) snapshots.delete(snapshots.keys().next().value!)
  return response
}
