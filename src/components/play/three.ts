import type * as T from "three";

export interface Scene3D {
  THREE: typeof T;
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  /** Renders and returns the offscreen canvas, ready to drawImage onto the 2D stage. */
  render: () => HTMLCanvasElement;
  dispose: () => void;
}

/** A transparent offscreen three.js scene. The 3D is painted onto the 2D stage so hands and cursors share one canvas. */
export async function createScene3D(w: number, h: number, fov = 40): Promise<Scene3D> {
  const THREE = await import("three");
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, w / h, 0.1, 100);
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  return {
    THREE,
    scene,
    camera,
    render() {
      renderer.render(scene, camera);
      return renderer.domElement;
    },
    dispose() {
      scene.traverse((o) => {
        const m = o as T.Mesh;
        m.geometry?.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
    },
  };
}
