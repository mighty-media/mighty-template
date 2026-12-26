import { serveScene } from "@repo/three/worker";
import { IcosahedronGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from "three";

serveScene((options) => {
  const { color } = options as { color: string };
  const scene = new Scene();
  const camera = new PerspectiveCamera(75, 1, 0.1, 100);
  camera.position.z = 5;
  const mesh = new Mesh(
    new IcosahedronGeometry(2, 1),
    new MeshBasicMaterial({ color, wireframe: true }),
  );
  scene.add(mesh);
  return {
    scene,
    camera,
    update(delta) {
      mesh.rotation.x += delta * 0.4;
      mesh.rotation.y += delta * 0.4;
    },
  };
});
