import { useEffect, useState } from 'react';

export default function IncomingInviteModal({ invite, clockOffset, onAccept, onDecline }) {
  const [secondsLeft, setSecondsLeft] = useState(30);

  useEffect(() => {
    if (!invite) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((invite.expiresAt - (Date.now() + clockOffset)) / 1000));
      setSecondsLeft(remaining);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [invite, clockOffset]);

  if (!invite) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Incoming Invite">
      <div className="modal-card">
        <h2 className="modal-title">{invite.fromId} wants to play</h2>
        <p className="modal-body">1-minute typing race on the same paragraph. Expires in {secondsLeft}s.</p>
        <div className="row-gap">
          <button type="button" className="btn btn-danger" onClick={onDecline}>
            Decline
          </button>
          <button type="button" className="btn btn-primary" onClick={onAccept}>
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
