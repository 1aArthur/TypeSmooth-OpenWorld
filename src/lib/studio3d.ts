import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { StudioBlock } from '../domain/types.ts';
import {
  GRAPHICS_QUALITY_CHANGE_EVENT,
  loadGameSettings,
  type GraphicsQuality,
} from './game-settings.ts';

function detectSoftwareWebGL(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function buildCompositeBlockMesh(block: StudioBlock): THREE.Group {
  const group = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({
    color: block.color,
    roughness: 0.35,
    metalness: 0.25,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#254a36',
    roughness: 0.72,
    metalness: 0.1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#eaf7ee',
    roughness: 0.22,
    metalness: 0.65,
  });

  if (block.kind === 'torre') {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.2, 16), baseMat);
    plinth.position.y = 0.1;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.95, 16), accentMat);
    shaft.position.y = 0.68;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.04, 10, 24), trimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.15;
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), trimMat);
    crown.position.y = 1.42;
    group.add(plinth, shaft, collar, crown);
  } else if (block.kind === 'arvore') {
    const roots = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 0.25, 10), baseMat);
    roots.position.y = 0.125;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.65, 10), baseMat);
    trunk.position.y = 0.52;
    const canopyLower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), accentMat);
    canopyLower.position.y = 1.02;
    const canopyTop = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), accentMat);
    canopyTop.position.set(0.12, 1.38, 0.06);
    group.add(roots, trunk, canopyLower, canopyTop);
  } else if (block.kind === 'pista') {
    const road = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.9), baseMat);
    road.position.y = 0.05;
    const curbL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.08), accentMat);
    curbL.position.set(0, 0.07, 0.45);
    const curbR = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.08), accentMat);
    curbR.position.set(0, 0.07, -0.45);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.02, 0.08), trimMat);
    stripe.position.y = 0.11;
    group.add(road, curbL, curbR, stripe);
  } else if (block.kind === 'rampa') {
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, 0);
    shape.lineTo(0.5, 0);
    shape.lineTo(0.5, 0.45);
    shape.closePath();
    const wedge = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03 }),
      accentMat
    );
    wedge.position.set(0, 0, -0.35);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.06), trimMat);
    rail.position.set(0, 0.25, 0.36);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.06, 0.8), baseMat);
    base.position.y = 0.03;
    group.add(base, wedge, rail);
  } else {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.12, 20), baseMat);
    pad.position.y = 0.06;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.9, 0.32), accentMat);
    pillar.position.y = 0.57;
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.35, 4), trimMat);
    finial.position.y = 1.2;
    finial.rotation.y = Math.PI / 4;
    group.add(pad, pillar, finial);
  }

  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  group.position.set(block.x, block.y, block.z);
  group.scale.setScalar(block.scale);
  return group;
}

export interface LazyStudio3DHandle {
  updateBlocks: (blocks: StudioBlock[]) => void;
  dispose: () => void;
}

export function mountLazyStudio3D(
  container: HTMLElement,
  initialBlocks: StudioBlock[]
): LazyStudio3DHandle {
  const isSoftwareGl = detectSoftwareWebGL();
  let graphicsQuality = loadGameSettings().graphicsQuality;
  const qualityProfile: Record<GraphicsQuality, { maxPixelRatio: number; shadows: boolean }> = {
    low: { maxPixelRatio: 1, shadows: false },
    balanced: { maxPixelRatio: 1.5, shadows: true },
    high: { maxPixelRatio: 2, shadows: true },
  };
  const initialProfile = qualityProfile[graphicsQuality];
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, initialProfile.maxPixelRatio));
  renderer.shadowMap.enabled = !isSoftwareGl && initialProfile.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const width = Math.max(320, container.clientWidth || 640);
  const height = 380;
  renderer.setSize(width, height);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = `${height}px`;
  renderer.domElement.style.display = 'block';
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e3f4e8');
  scene.fog = new THREE.Fog('#e3f4e8', 10, 26);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
  camera.position.set(4.5, 3.6, 5.2);
  camera.lookAt(0, 0.5, -0.5);

  const hemi = new THREE.HemisphereLight(0xd5ecd9, 0x2f5a40, 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.0);
  keyLight.position.set(5, 8, 4);
  keyLight.castShadow = !isSoftwareGl && initialProfile.shadows;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(14, 48),
    new THREE.MeshStandardMaterial({ color: '#bedec6', roughness: 0.9, metalness: 0.0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const contentGroup = new THREE.Group();
  scene.add(contentGroup);

  let frameId = 0;
  let renderBusy = false;
  let renderDirty = false;
  let disposed = false;

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 8);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 8);
  }

  function requestRender() {
    if (disposed) return;
    if (renderBusy) {
      renderDirty = true;
      return;
    }
    renderBusy = true;
    frameId = window.requestAnimationFrame(() => {
      if (disposed) return;
      renderDirty = false;
      renderer.render(scene, camera);
      const done = () => {
        renderBusy = false;
        if (renderDirty && !disposed) requestRender();
      };
      if (isSoftwareGl) afterDraw(done);
      else done();
    });
  }

  function rebuildBlocks(blocks: StudioBlock[]) {
    while (contentGroup.children.length > 0) {
      const child = contentGroup.children[0];
      contentGroup.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
    for (const block of blocks) {
      contentGroup.add(buildCompositeBlockMesh(block));
    }
    requestRender();
  }

  const onGraphicsQualityChange = (event: Event) => {
    const nextQuality = (event as CustomEvent<unknown>).detail;
    if (nextQuality !== 'low' && nextQuality !== 'balanced' && nextQuality !== 'high') return;
    graphicsQuality = nextQuality;
    const profile = qualityProfile[graphicsQuality];
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio));
    renderer.shadowMap.enabled = !isSoftwareGl && profile.shadows;
    keyLight.castShadow = !isSoftwareGl && profile.shadows;
    renderer.shadowMap.needsUpdate = true;
    renderer.setSize(width, height);
    requestRender();
  };
  window.addEventListener(GRAPHICS_QUALITY_CHANGE_EVENT, onGraphicsQualityChange);

  rebuildBlocks(initialBlocks);

  const onResize = () => {
    if (disposed) return;
    const nextW = Math.max(320, container.clientWidth || 640);
    camera.aspect = nextW / height;
    camera.updateProjectionMatrix();
    renderer.setSize(nextW, height);
    requestRender();
  };
  window.addEventListener('resize', onResize);

  return {
    updateBlocks: rebuildBlocks,
    dispose: () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      window.removeEventListener(GRAPHICS_QUALITY_CHANGE_EVENT, onGraphicsQualityChange);
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      renderer.dispose();
      container.innerHTML = '';
    },
  };
}
