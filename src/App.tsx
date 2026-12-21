import { useEffect, useState } from 'react';
import type { GameConfig } from './types/game';
import type { MultiplayerRoomState } from './types/multiplayer';
import { soundEngine } from './audio/soundEngine';
import { victorySoundManager } from './audio/victorySoundManager';
import { WelcomeScreen } from './components/WelcomeScreen';
import { GameTable } from './components/GameTable';
import { OnlineRoom } from './components/OnlineRoom';
import {
  VictoryCelebration,
  type VictoryLevel,
  type VictoryPayload,
} from './components/VictoryCelebration';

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

function readPreviewPayloadFromUrl(): VictoryPayload | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('victoryPreview');
  if (raw !== '1' && raw !== '2' && raw !== '3') return null;
  const level = Number(raw) as VictoryLevel;

  if (level === 1) {
    return {
      resultId: 'preview-level-1',
      level: 1,
      winnerId: 'preview-player',
      winnerName: 'Ross',
      winnerRole: 'player',
      roundDelta: 100,
      finalScore: 1100,
      handLabel: '7 pts',
      tierReason: 'Won 7 vs 4',
      winningCards: [
        { id: 'pv-7-spades', rank: '7', suit: 'spades', faceUp: true },
        { id: 'pv-10-clubs', rank: '10', suit: 'clubs', faceUp: true },
      ],
    };
  }

  if (level === 2) {
    return {
      resultId: 'preview-level-2',
      level: 2,
      winnerId: 'preview-player',
      winnerName: 'Ross',
      winnerRole: 'player',
      roundDelta: 400,
      finalScore: 1400,
      handLabel: 'Natural 9 · 2× Suit',
      tierReason: 'Natural 8/9 · 2× Bonus',
      winningCards: [
        { id: 'pv-9-hearts', rank: '9', suit: 'hearts', faceUp: true },
        { id: 'pv-Q-hearts', rank: 'Q', suit: 'hearts', faceUp: true },
      ],
    };
  }

  return {
    resultId: 'preview-level-3',
    level: 3,
    winnerId: 'preview-player',
    winnerName: 'Ross',
    winnerRole: 'banker',
    roundDelta: 1500,
    finalScore: 6500,
    handLabel: 'Two Face · 2× Pair',
    tierReason: 'Two Face · 2× Royal Hand',
    winningCards: [
      { id: 'pv-K-spades', rank: 'K', suit: 'spades', faceUp: true },
      { id: 'pv-K-diamonds', rank: 'K', suit: 'diamonds', faceUp: true },
    ],
  };
}

export function App() {
  const [view, setView] = useState<'welcome' | 'solo' | 'online'>('welcome');
  const [config, setConfig] = useState<GameConfig>(DEFAULT_CONFIG);
  const [initialRoomCode] = useState<string>(() => readInitialRoomCodeFromUrl());
  const [previewPayload, setPreviewPayload] = useState<VictoryPayload | null>(() =>
    readPreviewPayloadFromUrl()
  );
  const [onlineSession, setOnlineSession] = useState<{
    room: MultiplayerRoomState;
    socketId: string;
  } | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(() => soundEngine.isMuted());

  useEffect(() => {
    victorySoundManager.preloadConfiguredAssets();
    return soundEngine.subscribe((prefs) => {
      setIsMuted(prefs.muted);
    });
  }, []);

  const handleToggleMute = () => {
    soundEngine.notifyUserGesture();
    const next = !soundEngine.isMuted();
    soundEngine.setMuted(next);
    if (!next) {
      soundEngine.playButtonClick();
    }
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

  return (
    <>
      {view === 'online' && onlineSession ? (
        <OnlineRoom
          initialRoom={onlineSession.room}
          mySocketId={onlineSession.socketId}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onLeaveRoom={handleReturnToWelcome}
        />
      ) : view === 'solo' ? (
        <GameTable
          config={config}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onReturnToWelcome={handleReturnToWelcome}
        />
      ) : (
        <WelcomeScreen
          initialConfig={config}
          initialRoomCode={initialRoomCode}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onStartSolo={handleStartSolo}
          onEnterOnlineRoom={handleEnterOnlineRoom}
        />
      )}

      {previewPayload && (
        <VictoryCelebration
          payload={previewPayload}
          onContinue={() => setPreviewPayload(null)}
          allowAudioReplay
        />
      )}
    </>
  );
}

export default App;
