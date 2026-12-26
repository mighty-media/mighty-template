import { type DependencyList, useEffect, useState } from "react";
import { getRuntime, type Runtime, subscribe } from "./runtime";

/** Runs a local query and runs it again whenever local data changes. */
export function useLocal<T>(query: (runtime: Runtime) => Promise<T>, deps: DependencyList = []) {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let active = true;
    const run = async () => {
      const result = await query(await getRuntime());
      if (active) setValue(() => result);
    };
    void run();
    const unsubscribe = subscribe(() => void run());
    return () => {
      active = false;
      unsubscribe();
    };
    // biome-ignore lint/correctness/useExhaustiveDependencies: the caller lists the dependencies.
  }, deps);
  return value;
}

/**
 * How often an open app asks for changes from other devices. Every run is a function execution,
 * so this trades freshness for server load; coming back to the app syncs at once anyway.
 */
const POLL_MS = 5 * 60_000;
/** Waits for a pause in typing before a change is sent. */
const DEBOUNCE_MS = 2000;

/** Syncs on start, after changes, when the app or the network comes back and now and then. */
export function useBackgroundSync() {
  useEffect(() => {
    let debounce: ReturnType<typeof setTimeout>;
    const sync = async () => (await getRuntime()).sync();
    const soon = () => {
      clearTimeout(debounce);
      debounce = setTimeout(sync, DEBOUNCE_MS);
    };
    const onVisible = () => {
      if (!document.hidden) soon();
    };
    void sync();
    window.addEventListener("online", soon);
    document.addEventListener("visibilitychange", onVisible);
    const unsubscribe = subscribe(soon);
    const timer = setInterval(() => !document.hidden && sync(), POLL_MS);
    return () => {
      window.removeEventListener("online", soon);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
      clearInterval(timer);
      clearTimeout(debounce);
    };
  }, []);
}
