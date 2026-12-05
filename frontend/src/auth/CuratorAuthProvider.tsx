/**
 * Провайдер авторизации куратора.
 *
 * При загрузке проверяет /api/curator/auth/me; сессия организатора здесь не
 * используется. Вход и выход работают только с API куратора.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  fetchCurrentCurator,
  loginCurator,
  logoutCurator,
} from '../api/curator.ts'
import type { Curator } from '../api/curator.ts'
import { CuratorAuthContext } from './curatorAuthContext.ts'
import type { CuratorAuthStatus } from './curatorAuthContext.ts'

export default function CuratorAuthProvider({ children }: { children: ReactNode }) {
  const [curator, setCurator] = useState<Curator | null>(null)
  const [status, setStatus] = useState<CuratorAuthStatus>('loading')

  const refresh = useCallback(async () => {
    try {
      const current = await fetchCurrentCurator()
      setCurator(current)
      setStatus(current ? 'authenticated' : 'anonymous')
    } catch {
      setCurator(null)
      setStatus('anonymous')
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchCurrentCurator()
      .then((current) => {
        if (!active) return
        setCurator(current)
        setStatus(current ? 'authenticated' : 'anonymous')
      })
      .catch(() => {
        if (!active) return
        setCurator(null)
        setStatus('anonymous')
      })
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (loginValue: string, password: string) => {
    const current = await loginCurator(loginValue, password)
    setCurator(current)
    setStatus('authenticated')
  }, [])

  const logout = useCallback(async () => {
    await logoutCurator()
    setCurator(null)
    setStatus('anonymous')
  }, [])

  const value = useMemo(
    () => ({ curator, status, login, logout, refresh }),
    [curator, status, login, logout, refresh],
  )

  return (
    <CuratorAuthContext.Provider value={value}>{children}</CuratorAuthContext.Provider>
  )
}
