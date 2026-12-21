import React, { useEffect, useRef, useState } from 'react';
import { soundEngine, type AudioPreferences } from '../audio/soundEngine';
import './AudioControls.css';

interface AudioControlsProps {
  /** Optional legacy button ID so existing tests/selectors keep working */
  buttonId?: string;
}

/**
 * Compact header audio control providing quick mute plus separate SFX and Music
 * toggles and volume sliders, synchronized globally via SoundEngine.
 */
export const AudioControls: React.FC<AudioControlsProps> = ({
  buttonId = 'mute-toggle-btn',
}) => {
  const [prefs, setPrefs] = useState<AudioPreferences>(() =>
    soundEngine.getPreferences()
  );
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return soundEngine.subscribe(setPrefs);
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const effectivelyMuted =
    prefs.muted || (!prefs.sfxEnabled && !prefs.musicEnabled);

  const handleToggleMaster = () => {
    soundEngine.notifyUserGesture();
    const nextMuted = !prefs.muted;
    soundEngine.setMuted(nextMuted);
    if (!nextMuted) {
      soundEngine.playButtonClick();
    }
  };

  return (
    <div className="audio-controls" ref={containerRef}>
      <div className="audio-controls__group">
        <button
          id={buttonId}
          type="button"
          className="btn-table-control audio-controls__mute-btn"
          onClick={handleToggleMaster}
          aria-pressed={effectivelyMuted}
          aria-label={effectivelyMuted ? 'Unmute audio' : 'Mute audio'}
          title={effectivelyMuted ? 'Unmute all audio' : 'Mute all audio'}
        >
          <span aria-hidden="true">{effectivelyMuted ? '🔇' : '🔊'}</span>
          <span className="btn-label">{effectivelyMuted ? 'Muted' : 'Sound'}</span>
        </button>

        <button
          type="button"
          className={`btn-table-control audio-controls__mixer-btn ${
            open ? 'audio-controls__mixer-btn--open' : ''
          }`}
          onClick={() => {
            soundEngine.notifyUserGesture();
            soundEngine.playButtonClick();
            setOpen((prev) => !prev);
          }}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="Audio mixer (SFX and Music volume)"
          title="SFX & Music Controls"
          data-testid="audio-mixer-toggle"
        >
          <span aria-hidden="true">▾</span>
        </button>
      </div>

      {open && (
        <div
          className="audio-popover"
          role="dialog"
          aria-label="Audio settings"
          data-testid="audio-mixer-popover"
        >
          <div className="audio-popover__header">
            <span className="audio-popover__title">Audio Settings</span>
            <button
              type="button"
              className="audio-popover__mute-all"
              onClick={handleToggleMaster}
            >
              {prefs.muted ? 'Unmute All' : 'Mute All'}
            </button>
          </div>

          <div className="audio-channel">
            <div className="audio-channel__top">
              <label htmlFor="sfx-volume-slider" className="audio-channel__label">
                Sound Effects (SFX)
              </label>
              <button
                type="button"
                className={`audio-channel__toggle ${
                  !prefs.muted && prefs.sfxEnabled ? 'audio-channel__toggle--on' : ''
                }`}
                onClick={() => {
                  soundEngine.notifyUserGesture();
                  if (prefs.muted) soundEngine.setMuted(false);
                  soundEngine.setSfxEnabled(!prefs.sfxEnabled);
                  if (!prefs.sfxEnabled) soundEngine.playButtonClick();
                }}
                aria-pressed={!prefs.muted && prefs.sfxEnabled}
                data-testid="sfx-toggle-btn"
              >
                {!prefs.muted && prefs.sfxEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="audio-channel__slider-row">
              <input
                id="sfx-volume-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(prefs.sfxVolume * 100)}
                onChange={(e) => {
                  soundEngine.notifyUserGesture();
                  if (prefs.muted) soundEngine.setMuted(false);
                  soundEngine.setSfxVolume(Number(e.target.value) / 100);
                }}
                className="audio-channel__slider"
                aria-label="Sound effects volume"
              />
              <span className="audio-channel__pct">
                {Math.round(prefs.sfxVolume * 100)}%
              </span>
            </div>
          </div>

          <div className="audio-channel">
            <div className="audio-channel__top">
              <label htmlFor="music-volume-slider" className="audio-channel__label">
                Victory Music & Fanfare
              </label>
              <button
                type="button"
                className={`audio-channel__toggle ${
                  !prefs.muted && prefs.musicEnabled ? 'audio-channel__toggle--on' : ''
                }`}
                onClick={() => {
                  soundEngine.notifyUserGesture();
                  if (prefs.muted) soundEngine.setMuted(false);
                  soundEngine.setMusicEnabled(!prefs.musicEnabled);
                }}
                aria-pressed={!prefs.muted && prefs.musicEnabled}
                data-testid="music-toggle-btn"
              >
                {!prefs.muted && prefs.musicEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="audio-channel__slider-row">
              <input
                id="music-volume-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(prefs.musicVolume * 100)}
                onChange={(e) => {
                  soundEngine.notifyUserGesture();
                  if (prefs.muted) soundEngine.setMuted(false);
                  soundEngine.setMusicVolume(Number(e.target.value) / 100);
                }}
                className="audio-channel__slider"
                aria-label="Victory music volume"
              />
              <span className="audio-channel__pct">
                {Math.round(prefs.musicVolume * 100)}%
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
