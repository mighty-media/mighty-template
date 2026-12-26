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

/** Syncs on start, after changes, when the network returns and once a minute. */
export function useBackgroundSync() {
  useEffect(() => {
    let debounce: ReturnType<typeof setTimeout>;
    const sync = async () => (await getRuntime()).sync();
    const soon = () => {
      clearTimeout(debounce);
      debounce = setTimeout(sync, 2000);
    };
    void sync();
    window.addEventListener("online", soon);
    const unsubscribe = subscribe(soon);
    const timer = setInterval(() => !document.hidden && sync(), 60_000);
    return () => {
      window.removeEventListener("online", soon);
      unsubscribe();
      clearInterval(timer);
      clearTimeout(debounce);
    };
  }, []);
}
