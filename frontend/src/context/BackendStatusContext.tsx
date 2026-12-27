import React, { useEffect, useEffectEvent, useState, useRef } from "react";
import { BACKEND_BASE_URL } from "../services/api";
import {
  BackendStatusContext,
  type BackendStatus,
} from "./backendStatusStore";

const WAKE_URL = "https://9qk1chspm2.execute-api.us-east-2.amazonaws.com/prod/wake";
const HEALTH_URL = `${BACKEND_BASE_URL}/health`;
const MAX_RETRY_MS = 5 * 60 * 1000;
// A cold start takes about 2 minutes. Each browser then learns from the last one.
const DEFAULT_BOOT_MS = 120 * 1000;
const BOOT_TIME_KEY = "styleo_last_boot_ms";

const expectedBootMs = (): number => {
  try {
    const saved = Number(window.localStorage.getItem(BOOT_TIME_KEY));
    if (saved >= 60_000 && saved <= 240_000) return saved;
  } catch {
    // Storage blocked: use the default.
  }
  return DEFAULT_BOOT_MS;
};

const saveBootMs = (ms: number): void => {
  try {
    window.localStorage.setItem(BOOT_TIME_KEY, String(Math.round(ms)));
  } catch {
    // Storage blocked: nothing to remember.
  }
};
const HEALTH_POLL_MS = 5_000; // 5 seconds between /health polls
const getCurrentTime = () => Date.now();

export const BackendStatusProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<BackendStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [estimateSeconds, setEstimateSeconds] = useState(
    DEFAULT_BOOT_MS / 1000,
  );
  // Refs, because the polling callbacks outlive the render that created them.
  const sliderShownRef = useRef(false);
  const coldStartRef = useRef(false);

  const pollTimeoutRef = useRef<ReturnType<typeof window.setTimeout> | null>(null);
  const progressIntervalRef = useRef<ReturnType<typeof window.setInterval> | null>(null);
  const startedRef = useRef<number>(0);
  const isCancelledRef = useRef<boolean>(false);

  const cleanTimers = () => {
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
  };

  const startProgressSimulation = () => {
    if (progressIntervalRef.current) return;

    sliderShownRef.current = true;
    const expected = expectedBootMs();
    setEstimateSeconds(Math.round(expected / 1000));

    // Derived from the clock, so throttled background tabs stay accurate:
    // 0-95% over the expected time, then a slow creep that stops at 99%.
    const tick = () => {
      const elapsed = getCurrentTime() - startedRef.current;
      const overdue = Math.max(0, elapsed - expected);
      setElapsedSeconds(Math.floor(elapsed / 1000));
      setProgress(
        elapsed < expected
          ? (elapsed / expected) * 95
          : 95 + 4 * (1 - Math.exp(-overdue / 60_000)),
      );
    };
    tick();
    progressIntervalRef.current = setInterval(tick, 500);
  };

  const completeProgress = () => {
    // Stop simulated progress and rapidly zip to 100%
    cleanTimers();
    if (coldStartRef.current) {
      saveBootMs(getCurrentTime() - startedRef.current);
      coldStartRef.current = false;
    }
    setStatus("ready");
    setProgress(100);

    // Stay at 100% / ready for a brief moment for visual satisfaction, then clear
    pollTimeoutRef.current = setTimeout(() => {
      if (!isCancelledRef.current) {
        sliderShownRef.current = false;
        setStatus("idle");
        setProgress(0);
      }
    }, 2000);
  };

  /**
   * Poll the backend /health endpoint until it responds with { status: "ok" }.
   * Called after /wake returns 200 (EC2 running) to confirm the FastAPI app
   * has finished booting and is actually serving requests.
   */
  const pollHealth = async (): Promise<void> => {
    if (isCancelledRef.current) return;

    // If EC2 was already running and this is the very first silent check,
    // don't show the slider unless /health fails (i.e. app isn't ready yet).
    try {
      const res = await fetch(HEALTH_URL, { method: "GET" });
      if (isCancelledRef.current) return;

      if (res.ok) {
        const body = await res.json();
        if (body?.status === "ok") {
          // App is truly ready.
          if (sliderShownRef.current) {
            completeProgress();
          } else {
            // Silent — backend was already fully healthy on first load
            setStatus("idle");
            setProgress(0);
          }
          return;
        }
      }
    } catch {
      // /health not reachable yet — will retry below.
    }

    // If this was a silent first-load check and health failed,
    // transition to visible "health-check" status so the user sees the slider.
    if (!sliderShownRef.current) {
      setStatus("health-check");
      startProgressSimulation();
    }

    // Retry if within time budget
    const elapsed = getCurrentTime() - startedRef.current;
    if (!isCancelledRef.current && elapsed + HEALTH_POLL_MS < MAX_RETRY_MS) {
      pollTimeoutRef.current = setTimeout(pollHealth, HEALTH_POLL_MS);
    } else if (!isCancelledRef.current) {
      // Exhausted budget
      cleanTimers();
      setStatus("error");
    }
  };

  const ping = async (): Promise<void> => {
    if (isCancelledRef.current) return;

    try {
      const res = await fetch(WAKE_URL, { method: "GET" });

      if (isCancelledRef.current) return;

      if (res.status === 200) {
        // EC2 is running — now verify the FastAPI app is healthy.
        if (sliderShownRef.current) {
          // Keep "waking" status visible while health-checking
          setStatus("health-check");
        }
        pollHealth();
        return;
      }

      if (res.status === 202) {
        // EC2 is starting up. Transition status to waking and start simulation.
        coldStartRef.current = true;
        setStatus("waking");
        startProgressSimulation();

        // Respect Retry-After header or default to 15s
        const retryAfter = parseInt(res.headers.get("Retry-After") ?? "15", 10);
        const elapsed = getCurrentTime() - startedRef.current;

        if (elapsed + retryAfter * 1000 < MAX_RETRY_MS) {
          pollTimeoutRef.current = setTimeout(ping, retryAfter * 1000);
        } else {
          // Reached timeout budget
          cleanTimers();
          setStatus("error");
        }
      } else {
        // Other HTTP status errors
        cleanTimers();
        setStatus("error");
      }
    } catch {
      // Network failure
      if (!isCancelledRef.current) {
        cleanTimers();
        setStatus("error");
      }
    }
  };

  const triggerWake = () => {
    cleanTimers();
    isCancelledRef.current = false;
    startedRef.current = getCurrentTime();
    sliderShownRef.current = false;
    coldStartRef.current = false;
    setProgress(0);
    setStatus("idle");
    void ping();
  };

  const startInitialWake = useEffectEvent(() => {
    isCancelledRef.current = false;
    startedRef.current = getCurrentTime();
    void ping();
  });

  useEffect(() => {
    startInitialWake();

    return () => {
      isCancelledRef.current = true;
      cleanTimers();
    };
  }, []);

  const isWaking = status === "waking" || status === "health-check" || status === "ready" || status === "error";

  return (
    <BackendStatusContext.Provider value={{
        status,
        progress,
        elapsedSeconds,
        estimateSeconds,
        isWaking,
        triggerWake,
      }}>
      {children}
    </BackendStatusContext.Provider>
  );
};
