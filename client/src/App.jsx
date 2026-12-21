import { useCallback, useEffect, useRef, useState } from 'react';
import HomeScreen from './components/HomeScreen.jsx';
import IncomingInviteModal from './components/IncomingInviteModal.jsx';
import InviteModal from './components/InviteModal.jsx';
import RaceRoom from './components/RaceRoom.jsx';
import ResultsScreen from './components/ResultsScreen.jsx';
import { getSessionToken, setSessionToken, socket, syncClock } from './socket.js';

const EMPTY_PROGRESS = { progressPct: 0, wpm: 0, wordsTyped: 0, accuracy: 100, errors: 0, finishedAt: null };

const INVITE_CLOSE_TEXT = {
  declined: 'Request declined.',
  cancelled: 'Invite cancelled.',
  expired: 'Request expired.',
  offline: 'Player went offline.',
};

export default function App() {
  const [connected, setConnected] = useState(socket.connected);
  const [playerId, setPlayerId] = useState('');
  const [clockOffset, setClockOffset] = useState(0);
  const [view, setView] = useState('home'); // 'home' | 'race' | 'results'
  const [showLoader, setShowLoader] = useState(true);
  const [notice, setNotice] = useState('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [outgoingInvite, setOutgoingInvite] = useState(null);
  const [incomingInvite, setIncomingInvite] = useState(null);

  const [match, setMatch] = useState(null);
  const [roundKey, setRoundKey] = useState(0);
  const [opponentProgress, setOpponentProgress] = useState(EMPTY_PROGRESS);
  const [result, setResult] = useState(null);
  const [retryReadyIds, setRetryReadyIds] = useState([]);

  const matchRef = useRef(null);
  const outgoingRef = useRef(null);
  const incomingRef = useRef(null);
  matchRef.current = match;
  outgoingRef.current = outgoingInvite;
  incomingRef.current = incomingInvite;

  useEffect(() => {
    const onConnect = async () => {
      setConnected(true);
      socket.emit('session:hello', { sessionToken: getSessionToken() });
      const offset = await syncClock(socket);
      setClockOffset(offset);
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onSessionReady = ({ playerId: id, sessionToken, serverNow, restoredRoomId }) => {
      setPlayerId(id);
      setSessionToken(sessionToken);
      if (typeof serverNow === 'number') {
        setClockOffset((prev) => (prev === 0 ? serverNow - Date.now() : prev));
      }
      if (!restoredRoomId) {
        if (matchRef.current) setNotice('Connection reset. Please start a new match.');
        setOutgoingInvite(null);
        setIncomingInvite(null);
        setMatch(null);
        setResult(null);
        setView('home');
      }
    };

    const onInviteSent = (payload) => {
      setInviteError('');
      setOutgoingInvite(payload);
    };

    const onInviteError = ({ message }) => {
      setInviteError(message);
    };

    const onInviteIncoming = (payload) => {
      setNotice('');
      setIncomingInvite(payload);
    };

    const onInviteClosed = ({ inviteId, reason }) => {
      const msg = INVITE_CLOSE_TEXT[reason] || 'Invite closed.';
      if (outgoingRef.current?.inviteId === inviteId) {
        setOutgoingInvite(null);
        setInviteError(msg);
      }
      if (incomingRef.current?.inviteId === inviteId) {
        setIncomingInvite(null);
        setNotice(msg);
      }
    };

    const onMatchStart = (payload) => {
      setInviteOpen(false);
      setInviteError('');
      setOutgoingInvite(null);
      setIncomingInvite(null);
      setNotice('');
      setOpponentProgress(EMPTY_PROGRESS);
      setResult(null);
      setRetryReadyIds([]);
      setMatch(payload);
      setRoundKey((k) => k + 1);
      setView('race');
    };

    const onMatchState = (payload) => {
      setInviteOpen(false);
      setOutgoingInvite(null);
      setIncomingInvite(null);
      setMatch({
        roomId: payload.roomId,
        opponentId: payload.opponentId,
        paragraph: payload.paragraph,
        countdownEndsAt: payload.countdownEndsAt,
        matchStartsAt: payload.matchStartsAt,
        matchEndsAt: payload.matchEndsAt,
      });
      setOpponentProgress(payload.opponentProgress || EMPTY_PROGRESS);
      setRetryReadyIds(payload.retryReadyIds || []);
      if (payload.phase === 'results' && payload.result) {
        setResult(payload.result);
        setView('results');
      } else {
        setResult(null);
        setView('race');
      }
    };

    const onOpponentProgress = (payload) => {
      setOpponentProgress({
        progressPct: payload.progressPct,
        wpm: payload.wpm,
        wordsTyped: payload.wordsTyped,
        accuracy: payload.accuracy,
        errors: payload.errors,
        finishedAt: payload.finishedAt ?? null,
      });
    };

    const onMatchEnded = (payload) => {
      setResult(payload);
      setRetryReadyIds([]);
      setView('results');
    };

    const onRetryStatus = ({ readyIds }) => {
      setRetryReadyIds(readyIds || []);
    };

    const onOpponentLeft = ({ reason }) => {
      setMatch(null);
      setResult(null);
      setRetryReadyIds([]);
      setOpponentProgress(EMPTY_PROGRESS);
      setView('home');
      setNotice(reason === 'exited' ? 'Opponent exited the room.' : 'Opponent disconnected.');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('session:ready', onSessionReady);
    socket.on('invite:sent', onInviteSent);
    socket.on('invite:error', onInviteError);
    socket.on('invite:incoming', onInviteIncoming);
    socket.on('invite:closed', onInviteClosed);
    socket.on('match:start', onMatchStart);
    socket.on('match:state', onMatchState);
    socket.on('race:opponent_progress', onOpponentProgress);
    socket.on('match:ended', onMatchEnded);
    socket.on('match:retry_status', onRetryStatus);
    socket.on('match:opponent_left', onOpponentLeft);

    if (!socket.connected) socket.connect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('session:ready', onSessionReady);
      socket.off('invite:sent', onInviteSent);
      socket.off('invite:error', onInviteError);
      socket.off('invite:incoming', onInviteIncoming);
      socket.off('invite:closed', onInviteClosed);
      socket.off('match:start', onMatchStart);
      socket.off('match:state', onMatchState);
      socket.off('race:opponent_progress', onOpponentProgress);
      socket.off('match:ended', onMatchEnded);
      socket.off('match:retry_status', onRetryStatus);
      socket.off('match:opponent_left', onOpponentLeft);
    };
  }, []);

  const handleSendProgress = useCallback((roomId, typedText) => {
    socket.emit('race:progress', { roomId, typedText });
  }, []);

  const handleExitMatch = useCallback(() => {
    if (match?.roomId) socket.emit('match:exit', { roomId: match.roomId });
    setMatch(null);
    setResult(null);
    setRetryReadyIds([]);
    setOpponentProgress(EMPTY_PROGRESS);
    setView('home');
  }, [match]);

  const handleLoaderDone = useCallback(() => setShowLoader(false), []);

  return (
    <main className="app-shell app-shell--hero">
      {notice && (
        <div className="notice-bar" role="status">
          <span>{notice}</span>
          <button type="button" className="notice-close" aria-label="Dismiss" onClick={() => setNotice('')}>
            ×
          </button>
        </div>
      )}

      {view === 'home' && (
        <HomeScreen
          playerId={playerId}
          connected={connected}
          showLoader={showLoader}
          onLoaderDone={handleLoaderDone}
          onOpenInvite={() => {
            setNotice('');
            setInviteError('');
            setInviteOpen(true);
          }}
        />
      )}

      {view === 'race' && match && (
        <RaceRoom
          key={roundKey}
          match={match}
          clockOffset={clockOffset}
          opponentProgress={opponentProgress}
          onSendProgress={handleSendProgress}
          onExit={handleExitMatch}
        />
      )}

      {view === 'results' && match && result && (
        <ResultsScreen
          result={result}
          playerId={playerId}
          opponentId={match.opponentId}
          retryReadyIds={retryReadyIds}
          onRetry={() => socket.emit('match:retry', { roomId: match.roomId })}
          onExit={handleExitMatch}
        />
      )}

      <InviteModal
        open={inviteOpen}
        outgoingInvite={outgoingInvite}
        error={inviteError}
        clockOffset={clockOffset}
        onSend={(targetId) => {
          setInviteError('');
          socket.emit('invite:send', { targetId });
        }}
        onCancel={() => {
          if (outgoingInvite) socket.emit('invite:cancel', { inviteId: outgoingInvite.inviteId });
        }}
        onClose={() => {
          setInviteError('');
          setInviteOpen(false);
        }}
      />

      <IncomingInviteModal
        invite={incomingInvite}
        clockOffset={clockOffset}
        onAccept={() => {
          if (incomingInvite) socket.emit('invite:respond', { inviteId: incomingInvite.inviteId, accept: true });
        }}
        onDecline={() => {
          if (incomingInvite) socket.emit('invite:respond', { inviteId: incomingInvite.inviteId, accept: false });
          setIncomingInvite(null);
        }}
      />
    </main>
  );
}
