import { onCleanup, onSettled } from 'solid-js';
import { getLocalDateKey } from '../domain/daily-goal.ts';
import { DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES } from '../domain/daily-missions.ts';
import {
  loadLocalDailyGamePlaytime,
  loadLocalDailyGamePlaytimeSettings,
  saveLocalDailyGamePlaytime,
  saveLocalDailyGamePlaytimeTarget,
  type LocalDailyGamePlaytime,
} from '../lib/daily-game-playtime.ts';
import { fetchDailyMissionSnapshot, saveDailyGamePlaytime } from '../lib/api.ts';

interface DailyMissionTrackerProps {
  isPlaying: () => boolean;
}

export default function DailyMissionTracker(props: DailyMissionTrackerProps) {
  onSettled(() => {
    let active = true;
    let localDate = getLocalDateKey(Date.now());
    let current: LocalDailyGamePlaytime = loadLocalDailyGamePlaytime(localDate);
    const settingsAtStart = loadLocalDailyGamePlaytimeSettings();
    let goalPreferenceReady = settingsAtStart.needsSync;
    const settingsController = new AbortController();
    const settingsTimeout = window.setTimeout(() => settingsController.abort(), 5_000);
    if (settingsAtStart.needsSync) {
      window.clearTimeout(settingsTimeout);
    } else {
      void fetchDailyMissionSnapshot(localDate, { signal: settingsController.signal })
        .then((snapshot) => {
          if (!active || snapshot.localDate !== localDate) return;
          const latestSettings = loadLocalDailyGamePlaytimeSettings();
          if (
            latestSettings.needsSync ||
            latestSettings.targetMinutes !== settingsAtStart.targetMinutes
          ) return;
          const target = snapshot.gamePlaytimeTargetConfigured
            ? snapshot.gamePlaytimeTargetMinutes
            : latestSettings.configuredLocally
              ? latestSettings.targetMinutes
              : DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES;
          saveLocalDailyGamePlaytimeTarget(target, false);
        })
        .catch(() => {})
        .finally(() => {
          window.clearTimeout(settingsTimeout);
          if (active) goalPreferenceReady = true;
        });
    }
    let lastTick = performance.now();
    let partialMs = 0;
    let lastSentSeconds = 0;

    const flush = () => {
      if (
        loadLocalDailyGamePlaytimeSettings().targetMinutes === 0 ||
        current.seconds <= 0 ||
        current.seconds === lastSentSeconds
      ) return;
      const payload = { ...current };
      void saveDailyGamePlaytime(payload)
        .then(() => {
          if (payload.localDate === localDate) {
            lastSentSeconds = Math.max(lastSentSeconds, payload.seconds);
          }
        })
        .catch(() => {
          // The next periodic sync retries the latest cumulative total.
        });
    };

    const onVisibilityChange = () => {
      lastTick = performance.now();
      if (document.visibilityState !== 'visible') flush();
    };

    const tickTimer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(1_500, Math.max(0, now - lastTick));
      lastTick = now;
      const today = getLocalDateKey(Date.now());
      if (today !== localDate) {
        localDate = today;
        current = loadLocalDailyGamePlaytime(localDate);
        partialMs = 0;
        lastSentSeconds = 0;
      }
      const goalEnabled =
        goalPreferenceReady && loadLocalDailyGamePlaytimeSettings().targetMinutes > 0;
      if (goalEnabled && props.isPlaying() && document.visibilityState === 'visible') {
        partialMs += elapsed;
        const wholeSeconds = Math.floor(partialMs / 1_000);
        if (wholeSeconds > 0) {
          partialMs -= wholeSeconds * 1_000;
          current = saveLocalDailyGamePlaytime(localDate, current.seconds + wholeSeconds);
        }
      } else {
        partialMs = 0;
      }
    }, 1_000);
    const syncTimer = window.setInterval(flush, 15_000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    onCleanup(() => {
      active = false;
      settingsController.abort();
      window.clearTimeout(settingsTimeout);
      window.clearInterval(tickTimer);
      window.clearInterval(syncTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flush();
    });
  });

  return null;
}
