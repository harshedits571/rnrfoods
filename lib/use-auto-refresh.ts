import { useEffect, useRef } from "react";

/**
 * Runs `callback` on a regular interval while the browser tab is visible,
 * and immediately whenever the user returns to the tab (`focus` / `visibilitychange`).
 */
export function useAutoRefresh(
  callback: () => void,
  intervalMs = 6000,
  enabled = true
) {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (!enabled) return;

    const runIfVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        cbRef.current();
      }
    };

    const timer = setInterval(runIfVisible, intervalMs);
    window.addEventListener("focus", runIfVisible);
    document.addEventListener("visibilitychange", runIfVisible);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", runIfVisible);
      document.removeEventListener("visibilitychange", runIfVisible);
    };
  }, [intervalMs, enabled]);
}
