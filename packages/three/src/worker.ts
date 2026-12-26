/** The worker side of `<WorkerScene>`. */
import { type Camera, PerspectiveCamera, type Scene, WebGLRenderer } from "three";

export type SceneMessage =
  | { type: "start"; canvas: OffscreenCanvas; width: number; height: number; options: unknown }
  | { type: "resize"; width: number; height: number }
  | { type: "running"; running: boolean };

export interface SceneDefinition {
  readonly scene: Scene;
  readonly camera: Camera;
  /** Seconds since the previous frame. */
  update(delta: number): void;
}

/** 30 frames per second look smooth for ambient scenes and halve the battery cost of 60. */
const FRAME_MS = 1000 / 30;

export function serveScene(create: (options: unknown) => SceneDefinition): void {
  let renderer: WebGLRenderer | null = null;
  let definition: SceneDefinition | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let last = 0;

  const draw = () => {
    if (!renderer || !definition) return;
    const now = performance.now();
    // Clamped so that a paused scene does not jump when it resumes.
    definition.update(Math.min((now - last) / 1000, 0.1));
    last = now;
    renderer.render(definition.scene, definition.camera);
  };

  const resize = (width: number, height: number) => {
    if (!renderer || !definition || !width || !height) return;
    // `false`: an offscreen canvas has no style to update.
    renderer.setSize(width, height, false);
    if (definition.camera instanceof PerspectiveCamera) {
      definition.camera.aspect = width / height;
      definition.camera.updateProjectionMatrix();
    }
    draw();
  };

  addEventListener("message", ({ data }: MessageEvent<SceneMessage>) => {
    if (data.type === "start") {
      // Throws without WebGL, and then the page keeps showing its fallback.
      renderer = new WebGLRenderer({
        canvas: data.canvas,
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
      definition = create(data.options);
      resize(data.width, data.height);
      postMessage("ready");
    } else if (data.type === "resize") {
      resize(data.width, data.height);
    } else {
      clearInterval(timer);
      last = performance.now();
      if (data.running) timer = setInterval(draw, FRAME_MS);
    }
  });
}
