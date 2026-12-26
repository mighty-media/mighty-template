/**
 * `<WorkerScene>` draws a plain three.js scene in a web worker. Downloading, parsing and rendering
 * three.js then never block the page, which keeps phones responsive. Use it for ambient scenes;
 * use `<Scene>` when the content needs React state or pointer events.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { SceneMessage } from "./worker.ts";

export interface WorkerSceneProps {
  /** Must create a worker that calls `serveScene`. */
  readonly createWorker: () => Worker;
  /** Passed to the scene factory. Must be structured cloneable and stable between renders. */
  readonly options?: unknown;
  /** Shown until the first frame, and for good when the scene cannot run. */
  readonly fallback?: ReactNode;
  readonly className?: string;
}

const supported = () =>
  "transferControlToOffscreen" in HTMLCanvasElement.prototype &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs `task` once the page has loaded and the main thread is free. Returns a cancel function. */
function whenIdle(task: () => void): () => void {
  let handle: number | undefined;
  const schedule = () => {
    // Safari has no requestIdleCallback.
    handle = window.requestIdleCallback
      ? window.requestIdleCallback(task)
      : window.setTimeout(task, 200);
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    window.removeEventListener("load", schedule);
    if (handle === undefined) return;
    if (window.cancelIdleCallback) window.cancelIdleCallback(handle);
    else window.clearTimeout(handle);
  };
}

export function WorkerScene({
  createWorker,
  options,
  fallback = null,
  className,
}: WorkerSceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const element = host.current;
    if (!element || !supported()) return;
    let stop = () => {};

    const cancel = whenIdle(() => {
      // Created here, because control of a canvas can only be handed over once.
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
      element.append(canvas);
      const offscreen = canvas.transferControlToOffscreen();
      const worker = createWorker();
      const post = (message: SceneMessage, transfer: Transferable[] = []) =>
        worker.postMessage(message, transfer);

      let visible = false;
      const update = () => post({ type: "running", running: visible && !document.hidden });
      const intersection = new IntersectionObserver(([entry]) => {
        visible = !!entry?.isIntersecting;
        update();
      });
      const size = () => ({ width: element.clientWidth, height: element.clientHeight });
      const resize = new ResizeObserver(() => post({ type: "resize", ...size() }));

      worker.onmessage = () => setReady(true);
      post({ type: "start", canvas: offscreen, options, ...size() }, [offscreen]);
      intersection.observe(element);
      resize.observe(element);
      document.addEventListener("visibilitychange", update);

      stop = () => {
        document.removeEventListener("visibilitychange", update);
        intersection.disconnect();
        resize.disconnect();
        worker.terminate();
        canvas.remove();
        setReady(false);
      };
    });

    return () => {
      cancel();
      stop();
    };
  }, [createWorker, options]);

  return (
    <div
      ref={host}
      className={className}
      style={{ position: "relative" }}
      aria-hidden="true"
      data-scene={ready ? "running" : "fallback"}
    >
      {ready ? null : fallback}
    </div>
  );
}
