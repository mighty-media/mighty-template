/**
 * `<Scene>` renders live 3D on phones too. It keeps the GPU load low and only downloads three.js
 * when a page actually shows a scene.
 */
import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from "react";

export { WorkerScene, type WorkerSceneProps } from "./worker-scene.tsx";

const SceneCanvas = lazy(() => import("./canvas.tsx"));

const canRender = () =>
  !matchMedia("(prefers-reduced-motion: reduce)").matches &&
  !!document.createElement("canvas").getContext("webgl2");

export interface SceneProps {
  /** React Three Fiber elements. */
  readonly children: ReactNode;
  /** Shown while loading, without WebGL, or when the user prefers reduced motion. */
  readonly fallback?: ReactNode;
  readonly className?: string;
}

export function Scene({ children, fallback = null, className }: SceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setEnabled(canRender());
    const element = host.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={host} className={className} aria-hidden="true">
      {enabled ? (
        <Suspense fallback={fallback}>
          <SceneCanvas running={visible}>{children}</SceneCanvas>
        </Suspense>
      ) : (
        fallback
      )}
    </div>
  );
}
