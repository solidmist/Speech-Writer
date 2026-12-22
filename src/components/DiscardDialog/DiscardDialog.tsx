import { useEffect, useRef } from 'react'
import { Button } from '../Button/Button'
import { Icon } from '../Icon/Icon'
import './DiscardDialog.css'

interface DiscardDialogProps {
  open: boolean
  onCancel: () => void
  onConfirm: () => void
}

/** Confirmation before deleting the current recording and transcript. */
export function DiscardDialog({ open, onCancel, onConfirm }: DiscardDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className="discard-dialog"
      aria-labelledby="discard-title"
      aria-describedby="discard-body"
      onCancel={(event) => {
        // Escape: let state own the dialog instead of the browser closing it.
        event.preventDefault()
        onCancel()
      }}
    >
      <div className="discard-dialog__copy">
        <h2 id="discard-title" className="text-heading-dialog">
          Discard this recording?
        </h2>
        <p id="discard-body" className="text-body-default discard-dialog__body">
          Your transcript and audio will be deleted. This can't be undone.
        </p>
      </div>
      <div className="discard-dialog__actions">
        <Button variant="secondary" showIcon={false} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" icon={<Icon name="discard" />} onClick={onConfirm}>
          Discard
        </Button>
      </div>
    </dialog>
  )
}
