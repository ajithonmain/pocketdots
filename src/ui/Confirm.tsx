import { createContext, useContext, useEffect, useRef } from 'react';

export interface Question {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export const ConfirmContext = createContext<(question: Question) => void>(() => {});

export const useConfirm = () => useContext(ConfirmContext);

/** Uses the native dialog element for focus trapping and Escape. */
export function ConfirmDialog({ question, onDone }: { question: Question; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="confirm"
      aria-labelledby="confirm-title"
      onClose={onDone}
      // Keep Escape from also closing the sheet underneath.
      onKeyDown={(event) => event.key === 'Escape' && event.nativeEvent.stopPropagation()}
    >
      <h2 id="confirm-title">{question.title}</h2>
      <p>{question.message}</p>
      <div className="row">
        <button type="button" className="button" autoFocus onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button
          type="button"
          className="button button-red"
          onClick={() => {
            dialog.current?.close();
            question.onConfirm();
          }}
        >
          {question.confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
