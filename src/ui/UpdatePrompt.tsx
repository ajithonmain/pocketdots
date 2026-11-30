import { useState } from 'react';
import { applyUpdate, postponeUpdate, useUpdateState } from '../app/update';

/** Announces a downloaded version. */
export function UpdatePrompt() {
  const state = useUpdateState();
  const [updating, setUpdating] = useState(false);
  if (state !== 'ready') return null;

  return (
    <div className="update" role="alert">
      <div>
        <strong>New version ready</strong>
        <span>Your data stays as it is.</span>
      </div>
      <button type="button" className="text-button" disabled={updating} onClick={postponeUpdate}>
        Later
      </button>
      <button
        type="button"
        className="button button-red"
        disabled={updating}
        onClick={() => {
          setUpdating(true);
          void applyUpdate();
        }}
      >
        {updating ? 'Updating' : 'Update'}
      </button>
    </div>
  );
}
