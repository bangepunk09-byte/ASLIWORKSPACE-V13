import { useEffect, useState } from "react";
import { getActiveSeasonalTheme, getSeasonalThemeOverride } from "../lib/seasonalTheme";

function getMsUntilNextMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
  return Math.max(5000, next.getTime() - now.getTime());
}

export function useSeasonalTheme(joinDate = null) {
  const override = getSeasonalThemeOverride();
  const [theme, setTheme] = useState(() => getActiveSeasonalTheme(new Date(), override, joinDate));

  useEffect(() => {
    const sync = () =>
      setTheme(getActiveSeasonalTheme(new Date(), getSeasonalThemeOverride(), joinDate));
    sync();

    let timerId;
    const scheduleNextMidnight = () => {
      timerId = setTimeout(() => {
        sync();
        scheduleNextMidnight();
      }, getMsUntilNextMidnight());
    };
    scheduleNextMidnight();

    window.addEventListener("popstate", sync);
    return () => {
      if (timerId) clearTimeout(timerId);
      window.removeEventListener("popstate", sync);
    };
  }, [override, joinDate]);

  return theme;
}
