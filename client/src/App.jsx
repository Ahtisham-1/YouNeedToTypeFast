import { useCallback, useEffect, useRef, useState } from 'react';
import BotMode from './components/BotMode.jsx';
import HomeScreen from './components/HomeScreen.jsx';
import IncomingInviteModal from './components/IncomingInviteModal.jsx';
import InviteModal from './components/InviteModal.jsx';
import LobbyScreen from './components/LobbyScreen.jsx';
import RaceRoom from './components/RaceRoom.jsx';
import ResultsScreen from './components/ResultsScreen.jsx';
import SoloMode from './components/SoloMode.jsx';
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
  const [view, setView] = useState('home'); // 'home' | 'lobby' | 'race' | 'results'
  const [showLoader, setShowLoader] = useState(true);
  const [notice, setNotice] = useState('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [outgoingInvite, setOutgoingInvite] = useState(null);
  const [incomingInvite, setIncomingInvite] = useState(null);

  const [lobby, setLobby] = useState(null);
  const [match, setMatch] = useState(null);
  const [roundKey, setRoundKey] = useState(0);
  const [opponentProgress, setOpponentProgress] = useState(EMPTY_PROGRESS);
  const [result, setResult] = useState(null);
  const [rematchProposal, setRematchProposal] = useState(null);
  const [rematchNote, setRematchNote] = useState('');

  const activeRoomIdRef = useRef(null);
  const outgoingRef = useRef(null);
  const incomingRef = useRef(null);
  activeRoomIdRef.current = match?.roomId ?? lobby?.roomId ?? null;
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
        if (activeRoomIdRef.current) setNotice('Connection reset. Please start a new match.');
        setOutgoingInvite(null);
        setIncomingInvite(null);
        setLobby(null);
        setMatch(null);
        setResult(null);
        setRematchProposal(null);
        setRematchNote('');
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

    const onLobbyOpen = (payload) => {
      setInviteOpen(false);
      setInviteError('');
      setOutgoingInvite(null);
      setIncomingInvite(null);
      setNotice('');
      setMatch(null);
      setResult(null);
      setRematchProposal(null);
      setRematchNote('');
      setOpponentProgress(EMPTY_PROGRESS);
      setLobby(payload);
      setView('lobby');
    };

    const onLobbyUpdated = ({ roomId, difficulty, durationMs }) => {
      setLobby((prev) => (prev && prev.roomId === roomId ? { ...prev, difficulty, durationMs } : prev));
    };

    const onMatchStart = (payload) => {
      setInviteOpen(false);
      setInviteError('');
      setOutgoingInvite(null);
      setIncomingInvite(null);
      setNotice('');
      setLobby(null);
      setOpponentProgress(EMPTY_PROGRESS);
      setResult(null);
      setRematchProposal(null);
      setRematchNote('');
      setMatch(payload);
      setRoundKey((k) => k + 1);
      setView('race');
    };

    const onMatchState = (payload) => {
      setInviteOpen(false);
      setOutgoingInvite(null);
      setIncomingInvite(null);
      if (payload.phase === 'lobby') {
        setMatch(null);
        setResult(null);
        setLobby({
          roomId: payload.roomId,
          opponentId: payload.opponentId,
          difficulty: payload.difficulty,
          durationMs: payload.durationMs,
        });
        setView('lobby');
        return;
      }

      setLobby(null);
      setMatch({
        roomId: payload.roomId,
        opponentId: payload.opponentId,
        difficulty: payload.difficulty,
        durationMs: payload.durationMs,
        paragraph: payload.paragraph,
        countdownEndsAt: payload.countdownEndsAt,
        matchStartsAt: payload.matchStartsAt,
        matchEndsAt: payload.matchEndsAt,
      });
      setOpponentProgress(payload.opponentProgress || EMPTY_PROGRESS);
      setRematchProposal(payload.rematchProposal || null);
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
      setRematchProposal(null);
      setRematchNote('');
      setView('results');
    };

    const onRematchSent = ({ toId, difficulty, durationMs }) => {
      setRematchNote('');
      setRematchProposal({ fromId: 'self', toId, difficulty, durationMs, _sentBySelf: true });
    };

    const onRematchIncoming = ({ fromId, difficulty, durationMs }) => {
      setRematchNote('');
      setRematchProposal({ fromId, toId: 'self', difficulty, durationMs, _incoming: true });
    };

    const onRematchClosed = ({ reason }) => {
      setRematchProposal(null);
      setRematchNote(reason === 'declined' ? 'Rematch rejected.' : 'Rematch request cancelled.');
    };

    const onOpponentLeft = ({ reason }) => {
      setLobby(null);
      setMatch(null);
      setResult(null);
      setRematchProposal(null);
      setRematchNote('');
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
    socket.on('lobby:open', onLobbyOpen);
    socket.on('lobby:updated', onLobbyUpdated);
    socket.on('match:start', onMatchStart);
    socket.on('match:state', onMatchState);
    socket.on('race:opponent_progress', onOpponentProgress);
    socket.on('match:ended', onMatchEnded);
    socket.on('rematch:sent', onRematchSent);
    socket.on('rematch:incoming', onRematchIncoming);
    socket.on('rematch:closed', onRematchClosed);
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
      socket.off('lobby:open', onLobbyOpen);
      socket.off('lobby:updated', onLobbyUpdated);
      socket.off('match:start', onMatchStart);
      socket.off('match:state', onMatchState);
      socket.off('race:opponent_progress', onOpponentProgress);
      socket.off('match:ended', onMatchEnded);
      socket.off('rematch:sent', onRematchSent);
      socket.off('rematch:incoming', onRematchIncoming);
      socket.off('rematch:closed', onRematchClosed);
      socket.off('match:opponent_left', onOpponentLeft);
    };
  }, []);

  const handleSendProgress = useCallback((roomId, typedText) => {
    socket.emit('race:progress', { roomId, typedText });
  }, []);

  const handleExitRoom = useCallback(() => {
    const roomId = match?.roomId ?? lobby?.roomId;
    if (roomId) socket.emit('match:exit', { roomId });
    setLobby(null);
    setMatch(null);
    setResult(null);
    setRematchProposal(null);
    setRematchNote('');
    setOpponentProgress(EMPTY_PROGRESS);
    setView('home');
  }, [match, lobby]);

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
          onOpenBot={() => {
            setNotice('');
            setView('bot');
          }}
          onOpenSolo={() => {
            setNotice('');
            setView('solo');
          }}
          onOpenInvite={() => {
            setNotice('');
            setInviteError('');
            setInviteOpen(true);
          }}
        />
      )}

      {view === 'bot' && (
        <BotMode onExit={() => setView('home')} />
      )}

      {view === 'solo' && (
        <SoloMode onExit={() => setView('home')} />
      )}

      {view === 'lobby' && lobby && (
        <LobbyScreen
          lobby={lobby}
          onUpdate={(patch) => socket.emit('lobby:update', { roomId: lobby.roomId, ...patch })}
          onStart={() => socket.emit('lobby:start', { roomId: lobby.roomId })}
          onExit={handleExitRoom}
        />
      )}

      {view === 'race' && match && (
        <RaceRoom
          key={roundKey}
          match={match}
          clockOffset={clockOffset}
          opponentProgress={opponentProgress}
          onSendProgress={handleSendProgress}
          onExit={handleExitRoom}
        />
      )}

      {view === 'results' && match && result && (
        <ResultsScreen
          result={result}
          playerId={playerId}
          opponentId={match.opponentId}
          rematchProposal={
            rematchProposal
              ? {
                  ...rematchProposal,
                  fromId: rematchProposal._sentBySelf ? playerId : rematchProposal.fromId,
                  toId: rematchProposal._incoming ? playerId : rematchProposal.toId,
                }
              : null
          }
          rematchNote={rematchNote}
          onSendRematch={({ difficulty, durationMs }) =>
            socket.emit('match:retry', { roomId: match.roomId, difficulty, durationMs })
          }
          onCancelRematch={() => socket.emit('rematch:cancel', { roomId: match.roomId })}
          onRespondRematch={(accept) => socket.emit('rematch:respond', { roomId: match.roomId, accept })}
          onExit={handleExitRoom}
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
