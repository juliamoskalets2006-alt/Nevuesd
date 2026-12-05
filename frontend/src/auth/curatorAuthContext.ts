/**
 * Контекст авторизации куратора.
 *
 * Отдельный от организатора: другие API, cookie и состояние. В памяти только
 * публичные данные куратора; токены не сохраняются.
 */

import { createContext, useContext } from 'react'
import type { Curator } from '../api/curator.ts'

export type CuratorAuthStatus = 'loading' | 'authenticated' | 'anonymous'

export type CuratorAuthContextValue = {
  curator: Curator | null
  status: CuratorAuthStatus
  login: (login: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

export const CuratorAuthContext = createContext<CuratorAuthContextValue | null>(null)

export function useCuratorAuth(): CuratorAuthContextValue {
  const value = useContext(CuratorAuthContext)
  if (!value) {
    throw new Error('useCuratorAuth используется вне CuratorAuthProvider')
  }
  return value
}
