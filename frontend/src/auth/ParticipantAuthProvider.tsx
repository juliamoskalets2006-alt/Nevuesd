/**
 * Провайдер авторизации участника: восстановление сессии, вход и выход.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  fetchCurrentParticipant,
  loginParticipant,
  logoutParticipant,
} from '../api/participant.ts'
import type { Participant } from '../api/participant.ts'
import { ParticipantAuthContext } from './participantAuthContext.ts'
import type { ParticipantAuthStatus } from './participantAuthContext.ts'

export default function ParticipantAuthProvider({ children }: { children: ReactNode }) {
  const [participant, setParticipant] = useState<Participant | null>(null)
  const [status, setStatus] = useState<ParticipantAuthStatus>('loading')

  const refresh = useCallback(async () => {
    try {
      const current = await fetchCurrentParticipant()
      setParticipant(current)
      setStatus(current ? 'authenticated' : 'anonymous')
    } catch {
      setParticipant(null)
      setStatus('anonymous')
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchCurrentParticipant()
      .then((current) => {
        if (!active) return
        setParticipant(current)
        setStatus(current ? 'authenticated' : 'anonymous')
      })
      .catch(() => {
        if (!active) return
        setParticipant(null)
        setStatus('anonymous')
      })
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (loginValue: string, password: string) => {
    const current = await loginParticipant(loginValue, password)
    setParticipant(current)
    setStatus('authenticated')
  }, [])

  const logout = useCallback(async () => {
    await logoutParticipant()
    setParticipant(null)
    setStatus('anonymous')
  }, [])

  const value = useMemo(
    () => ({ participant, status, login, logout, refresh }),
    [participant, status, login, logout, refresh],
  )

  return (
    <ParticipantAuthContext.Provider value={value}>
      {children}
    </ParticipantAuthContext.Provider>
  )
}
