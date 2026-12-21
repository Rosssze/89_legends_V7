import { useState } from 'react';
import type { GameConfig } from './types/game';
import type { MultiplayerRoomState } from './types/multiplayer';
import { soundEngine } from './audio/soundEngine';
import { WelcomeScreen } from './components/WelcomeScreen';
import { GameTable } from './components/GameTable';
import { OnlineRoom } from './components/OnlineRoom';

const DEFAULT_CONFIG: GameConfig = {
  playerName: 'Player 1',
  totalPlayers: 4,
  humanRole: 'player',
};

function readInitialRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('room') || '').trim().toUpperCase().slice(0, 6);
}

export function App() {
  const [view, setView] = useState<'welcome' | 'solo' | 'online'>('welcome');
  const [config, setConfig] = useState<GameConfig>(DEFAULT_CONFIG);
  const [initialRoomCode] = useState<string>(() => readInitialRoomCodeFromUrl());
  const [onlineSession, setOnlineSession] = useState<{
    room: MultiplayerRoomState;
    socketId: string;
  } | null>(null);
  const [isMuted, setIsMuted] = useState(false);

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      if (!next) {
        soundEngine.playButtonClick();
      }
      return next;
    });
  };

  const handleStartSolo = (nextConfig: GameConfig) => {
    setConfig(nextConfig);
    soundEngine.playButtonClick();
    setView('solo');
  };

  const handleEnterOnlineRoom = (
    room: MultiplayerRoomState,
    socketId: string
  ) => {
    setOnlineSession({ room, socketId });
    setView('online');
  };

  const handleReturnToWelcome = () => {
    setOnlineSession(null);
    setView('welcome');
  };

  if (view === 'online' && onlineSession) {
    return (
      <OnlineRoom
        initialRoom={onlineSession.room}
        mySocketId={onlineSession.socketId}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        onLeaveRoom={handleReturnToWelcome}
      />
    );
  }

  if (view === 'solo') {
    return (
      <GameTable
        config={config}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        onReturnToWelcome={handleReturnToWelcome}
      />
    );
  }

  return (
    <WelcomeScreen
      initialConfig={config}
      initialRoomCode={initialRoomCode}
      isMuted={isMuted}
      onToggleMute={handleToggleMute}
      onStartSolo={handleStartSolo}
      onEnterOnlineRoom={handleEnterOnlineRoom}
    />
  );
}

export default App;
