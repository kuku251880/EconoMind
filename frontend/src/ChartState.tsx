import type { ReactNode } from 'react'

export function ChartState({ message, error, action }: { message: string; error?: boolean; action?: ReactNode }) {
  return <div className="desktop-chart-placeholder grid content-center justify-items-center gap-2 text-center"
    role={error ? 'alert' : 'status'}>
    <span>{message}</span>
    {action}
  </div>
}
