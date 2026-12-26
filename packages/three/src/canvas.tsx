import { Canvas, useThree } from "@react-three/fiber";
import { type ReactNode, useEffect } from "react";

/** 30 frames per second look smooth for ambient scenes and halve the battery cost of 60. */
const FRAME_MS = 1000 / 30;

function FrameLimiter({ running }: { running: boolean }) {
  const advance = useThree((state) => state.invalidate);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      if (!document.hidden) advance();
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [running, advance]);
  return null;
}

export default function SceneCanvas({
  children,
  running,
}: {
  children: ReactNode;
  running: boolean;
}) {
  return (
    // A pixel ratio of 1 renders a fraction of a phone's native pixels.
    <Canvas frameloop="demand" dpr={1} gl={{ powerPreference: "low-power" }}>
      <FrameLimiter running={running} />
      {children}
    </Canvas>
  );
}
