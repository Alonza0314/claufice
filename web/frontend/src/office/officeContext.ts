import { createContext, useContext } from 'react'
import type { Employee } from '../api'

// how often the office watcher reads the team
export const refreshMs = 3000

export interface OfficeState {
  // the last list read (empty until the first read)
  employees: Employee[]
  // the first read has not answered yet
  loading: boolean
  // why the last read failed; null when it worked
  error: string | null
  // when the list was last read (ms), also "now" for relative times
  syncedAt: number | null
  // read the list again now
  refresh: () => Promise<Employee[] | null>
  // the employees who need you, longest waiting first
  attention: Employee[]
}

const empty: OfficeState = {
  employees: [],
  loading: true,
  error: null,
  syncedAt: null,
  refresh: async () => null,
  attention: [],
}

export const OfficeContext = createContext<OfficeState>(empty)

// The shared office watcher (OfficeProvider): every signed-in page reads the
// team from here instead of polling on its own.
export function useOffice(): OfficeState {
  return useContext(OfficeContext)
}
