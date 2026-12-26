import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { loadUnitData, type UnitData } from './loadUnitData'

export type UnitDataState =
  | { status: 'loading' }
  | { status: 'ready'; data: UnitData }
  | { status: 'error'; error: string }

interface UnitDataContextValue {
  state: UnitDataState
  reload: () => void
}

const UnitDataContext = createContext<UnitDataContextValue | null>(null)

export function UnitDataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UnitDataState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })
    loadUnitData()
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  const reload = useCallback(() => setAttempt((value) => value + 1), [])
  const value = useMemo<UnitDataContextValue>(() => ({ state, reload }), [state, reload])

  return <UnitDataContext.Provider value={value}>{children}</UnitDataContext.Provider>
}

export function useUnitData(): UnitDataContextValue {
  const value = useContext(UnitDataContext)
  if (!value) throw new Error('useUnitData must be used inside <UnitDataProvider>')
  return value
}
