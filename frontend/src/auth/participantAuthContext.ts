/**
 * Контекст авторизации участника, отдельный от организатора и куратора.
 */

import { createContext, useContext } from 'react'
import type { Participant } from '../api/participant.ts'

export type ParticipantAuthStatus = 'loading' | 'authenticated' | 'anonymous'

export type ParticipantAuthContextValue = {
  participant: Participant | null
  status: ParticipantAuthStatus
  login: (login: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

export const ParticipantAuthContext =
  createContext<ParticipantAuthContextValue | null>(null)

export function useParticipantAuth(): ParticipantAuthContextValue {
  const value = useContext(ParticipantAuthContext)
  if (!value) {
    throw new Error('useParticipantAuth используется вне ParticipantAuthProvider')
  }
  return value
}
