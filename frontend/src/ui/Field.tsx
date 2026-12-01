import type { ComponentPropsWithRef, ReactNode } from 'react'

const control =
  'block w-full rounded-md border border-line bg-input px-2.5 text-[13.5px] text-text transition-colors duration-150 placeholder:text-faint focus:border-transparent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring'

/** Caret drawn as a background image so selects match input metrics exactly. */
const CHEVRON =
  'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%237c8aa0\' stroke-width=\'2\' stroke-linecap=\'round\'%3E%3Cpath d=\'m5 9 7 7 7-7\'/%3E%3C/svg%3E")'

export function Label({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[12px] font-medium text-text-2">
      {children}
    </label>
  )
}

export function TextInput({ className = '', ...rest }: ComponentPropsWithRef<'input'>) {
  return <input className={control + ' h-9 ' + className} {...rest} />
}

export function Select({ className = '', children, ...rest }: ComponentPropsWithRef<'select'>) {
  return (
    <select
      className={control + ' h-9 cursor-pointer appearance-none bg-[length:10px_10px] bg-[right_10px_center] bg-no-repeat pr-7 ' + className}
      style={{ backgroundImage: CHEVRON }}
      {...rest}
    >
      {children}
    </select>
  )
}

export function TextArea({ className = '', ...rest }: ComponentPropsWithRef<'textarea'>) {
  return <textarea className={control + ' py-2 leading-relaxed ' + className} {...rest} />
}

export function Field({
  label,
  htmlFor,
  children,
  hint,
}: {
  label: ReactNode
  htmlFor?: string
  children: ReactNode
  hint?: ReactNode
}) {
  return (
    <div className="min-w-0">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="mt-1.5 text-[11.5px] text-faint">{hint}</p>}
    </div>
  )
}
