/**
 * Контекст авторизации организатора.
 *
 * Хранит только публичные данные организатора и статус сессии в памяти React.
 * Токены здесь не лежат: сессия — HttpOnly cookie, CSRF — отдельная cookie.
 */

import { createContext, useContext } from 'react'
import type { Organizer } from '../api/auth.ts'

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

export type AuthContextValue = {
  organizer: Organizer | null
  status: AuthStatus
  login: (login: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) {
    throw new Error('useAuth используется вне AuthProvider')
  }
  return value
}
