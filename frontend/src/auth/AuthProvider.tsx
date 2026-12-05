/**
 * Провайдер авторизации: восстанавливает сессию при загрузке и управляет входом/выходом.
 *
 * При монтировании стучится в /api/auth/me: после перезагрузки страницы организатор
 * остаётся авторизованным, если серверная сессия ещё жива. Пароль и токены не
 * сохраняются ни в localStorage, ни в sessionStorage.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { fetchCurrentOrganizer, loginOrganizer, logoutOrganizer } from '../api/auth.ts'
import type { Organizer } from '../api/auth.ts'
import { AuthContext } from './authContext.ts'
import type { AuthStatus } from './authContext.ts'

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [organizer, setOrganizer] = useState<Organizer | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')

  const refresh = useCallback(async () => {
    try {
      const current = await fetchCurrentOrganizer()
      setOrganizer(current)
      setStatus(current ? 'authenticated' : 'anonymous')
    } catch {
      setOrganizer(null)
      setStatus('anonymous')
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchCurrentOrganizer()
      .then((current) => {
        if (!active) return
        setOrganizer(current)
        setStatus(current ? 'authenticated' : 'anonymous')
      })
      .catch(() => {
        if (!active) return
        setOrganizer(null)
        setStatus('anonymous')
      })
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (loginValue: string, password: string) => {
    const current = await loginOrganizer({ login: loginValue, password })
    setOrganizer(current)
    setStatus('authenticated')
  }, [])

  const logout = useCallback(async () => {
    await logoutOrganizer()
    setOrganizer(null)
    setStatus('anonymous')
  }, [])

  const value = useMemo(
    () => ({ organizer, status, login, logout, refresh }),
    [organizer, status, login, logout, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
