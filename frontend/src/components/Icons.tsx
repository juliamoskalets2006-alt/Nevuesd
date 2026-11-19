/**
 * Иконки интерфейса: общая обёртка SVG и стрелка «наружу».
 *
 * Лежат отдельно от страниц, потому что нужны и главной, и фотоархиву.
 */
import type { ReactNode } from 'react'

export function ArrowUpRight({ className = 'icon' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
      <path
        d="M7 17 17 7M8 7h9v9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  )
}

export function Icon({ children, className = 'icon' }: { children: ReactNode; className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24">
      {children}
    </svg>
  )
}
