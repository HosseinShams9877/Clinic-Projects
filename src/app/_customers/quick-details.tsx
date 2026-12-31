'use client'
import { useRef, type ReactNode } from 'react'
import { ui } from '../_panel-view/catalog'
import { Button } from '@/core/components/button'
export function QuickDetails({
  title,
  children,
  label = ui.details,
}: {
  title: string
  children: ReactNode
  label?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button className="v26-link" type="button" onClick={() => dialog.current?.showModal()}>
        {label}
      </button>
      <dialog className="v26-dialog" ref={dialog} aria-label={title}>
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h2>{title}</h2>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            icon="close"
            aria-label={ui.close}
            onClick={() => dialog.current?.close()}
          />
        </div>
        <div className="pt-4 whitespace-normal">{children}</div>
      </dialog>
    </>
  )
}
