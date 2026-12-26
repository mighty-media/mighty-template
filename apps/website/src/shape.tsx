import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Mesh } from "three";

export default function Shape({ color }: { color: string }) {
  const mesh = useRef<Mesh>(null);
  useFrame((_, delta) => {
    if (!mesh.current) return;
    // Clamped so that a paused scene does not jump when it resumes.
    const step = Math.min(delta, 0.1) * 0.4;
    mesh.current.rotation.x += step;
    mesh.current.rotation.y += step;
  });
  return (
    <mesh ref={mesh}>
      <icosahedronGeometry args={[2, 1]} />
      <meshBasicMaterial color={color} wireframe />
    </mesh>
  );
}
