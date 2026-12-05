/**
 * Одноразовое уведомление после подачи анкеты.
 *
 * Живёт только в памяти текущего SPA-сеанса: переживает переход на /participant,
 * но исчезает при перезагрузке. Пароль и токены сюда не попадают.
 */

let pendingLogin: string | null = null

export function setParticipantNotice(login: string): void {
  pendingLogin = login || null
}

export function peekParticipantNotice(): string | null {
  return pendingLogin
}

export function clearParticipantNotice(): void {
  pendingLogin = null
}
