import {
  createAudioPlayer,
  preload,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';
import { useCallback, useEffect, useRef } from 'react';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SCAN_BEEP_SOURCE = require('../../assets/sounds/scan-beep.wav') as number;

// Preload at module load so the first scan plays with minimal latency.
try {
  void preload(SCAN_BEEP_SOURCE).catch(() => {
    // Ignore preload failures; scanning works silently without audio.
  });
} catch {
  // Ignore synchronous errors if native audio module is unavailable.
}

/**
 * Preloads and manages a subtle POS scan-confirmation beep using expo-audio.
 * Fails silently on audio errors so camera scanning is never interrupted.
 */
export function useScanSuccessSound(): () => void {
  const playerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    let mounted = true;

    void setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
      allowsRecording: false,
      shouldPlayInBackground: false,
    }).catch(() => {
      // Non-fatal: continue with default audio session if mode update fails.
    });

    try {
      const player = createAudioPlayer(SCAN_BEEP_SOURCE);
      player.volume = 0.65;
      if (mounted) {
        playerRef.current = player;
      } else {
        player.release();
      }
    } catch {
      playerRef.current = null;
    }

    return () => {
      mounted = false;
      const existing = playerRef.current;
      playerRef.current = null;
      if (existing) {
        try {
          existing.release();
        } catch {
          // Ignore cleanup errors on unmount.
        }
      }
    };
  }, []);

  return useCallback(() => {
    const player = playerRef.current;
    if (!player) {
      return;
    }

    void (async () => {
      try {
        await player.seekTo(0);
        player.play();
      } catch {
        // Audio playback errors must never interrupt continuous scanning.
      }
    })();
  }, []);
}
