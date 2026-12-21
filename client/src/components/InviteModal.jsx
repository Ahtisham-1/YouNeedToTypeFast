import { useEffect, useState } from 'react';

export default function InviteModal({ open, outgoingInvite, error, clockOffset, onSend, onCancel, onClose }) {
  const [targetId, setTargetId] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(30);

  useEffect(() => {
    if (!open) {
      setTargetId('');
    }
  }, [open]);

  useEffect(() => {
    if (!outgoingInvite) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((outgoingInvite.expiresAt - (Date.now() + clockOffset)) / 1000));
      setSecondsLeft(remaining);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [outgoingInvite, clockOffset]);

  if (!open) return null;

  function handleSubmit(e) {
    e.preventDefault();
    onSend(targetId.trim());
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Play With Friend">
      <div className="modal-card">
        <h2 className="modal-title">Play With Friend</h2>

        {outgoingInvite ? (
          <div className="pending-state">
            <div className="pending-label">Request sent to {outgoingInvite.toId}</div>
            <div className="pending-sub">Waiting for response... ({secondsLeft}s)</div>
            <button type="button" className="btn btn-secondary btn-block" onClick={onCancel}>
              Cancel
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <p className="modal-body">Enter your friend&apos;s 4-digit ID to send an instant race invite.</p>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              autoFocus
              className="id-input"
              placeholder="1234"
              aria-label="Enter Friend ID"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
            {error && <p className="form-error">{error}</p>}
            <div className="row-gap">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Close
              </button>
              <button type="submit" className="btn btn-primary" disabled={targetId.length !== 4}>
                Send Request
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
