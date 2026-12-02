import type { RpgChapter } from '../domain/rpg.ts';
import { CanvasTexture } from 'three/src/textures/CanvasTexture.js';
import { Color } from 'three/src/math/Color.js';
import { CylinderGeometry } from 'three/src/geometries/CylinderGeometry.js';
import { DirectionalLight } from 'three/src/lights/DirectionalLight.js';
import { DodecahedronGeometry } from 'three/src/geometries/DodecahedronGeometry.js';
import { Group } from 'three/src/objects/Group.js';
import { HemisphereLight } from 'three/src/lights/HemisphereLight.js';
import { Line } from 'three/src/objects/Line.js';
import { LineBasicMaterial } from 'three/src/materials/LineBasicMaterial.js';
import { Mesh } from 'three/src/objects/Mesh.js';
import { MeshStandardMaterial } from 'three/src/materials/MeshStandardMaterial.js';
import { PerspectiveCamera } from 'three/src/cameras/PerspectiveCamera.js';
import { PlaneGeometry } from 'three/src/geometries/PlaneGeometry.js';
import { Scene } from 'three/src/scenes/Scene.js';
import { SphereGeometry } from 'three/src/geometries/SphereGeometry.js';
import { Sprite } from 'three/src/objects/Sprite.js';
import { SpriteMaterial } from 'three/src/materials/SpriteMaterial.js';
import { SRGBColorSpace } from 'three/src/constants.js';
import { TorusGeometry } from 'three/src/geometries/TorusGeometry.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { WebGLRenderer } from 'three/src/renderers/WebGLRenderer.js';
import { BufferGeometry } from 'three/src/core/BufferGeometry.js';
import type { Material } from 'three/src/materials/Material.js';

export type CampaignChapterStatus = 'completed' | 'available' | 'locked';

export interface CampaignMapEntry {
  chapterIndex: number;
  chapter: RpgChapter;
  status: CampaignChapterStatus;
  isCurrent: boolean;
}

export interface CampaignMapFocus {
  currentChapterIndex: number;
  currentAreaIndex: number;
}

export interface RpgXrViewer {
  readonly supportsImmersiveVr: boolean;
  updateMap(entries: CampaignMapEntry[], focus: CampaignMapFocus): void;
  enterSession(): Promise<void>;
  exitSession(): Promise<void>;
  dispose(): void;
}

interface CreateRpgXrViewerOptions {
  canvas: HTMLCanvasElement;
  entries: CampaignMapEntry[];
  focus: CampaignMapFocus;
  onSessionChange: (active: boolean) => void;
}

type Disposable = { dispose: () => void };

function chapterColor(status: CampaignChapterStatus, current: boolean) {
  if (current) return 0x78d9ff;
  if (status === 'completed') return 0x52c77a;
  if (status === 'available') return 0xf2c14e;
  return 0x82918a;
}

function areaColor(kind: string) {
  if (kind === 'missao') return 0x75c7ff;
  if (kind === 'exploracao') return 0x67d890;
  if (kind === 'chefe') return 0xff776b;
  return 0xf1bd59;
}

function chapterStatusLabel(status: CampaignChapterStatus) {
  if (status === 'completed') return 'Concluído';
  if (status === 'available') return 'Disponível';
  return 'Bloqueado';
}

export async function createRpgXrViewer({
  canvas,
  entries,
  focus,
  onSessionChange,
}: CreateRpgXrViewerOptions): Promise<RpgXrViewer> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');

  const scene = new Scene();
  scene.background = new Color(0x07160f);
  const camera = new PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.1, 80);
  camera.position.set(0, 1.5, 0);
  camera.lookAt(0, 1.5, -6);
  const mapGroup = new Group();
  scene.add(mapGroup);
  const resources: Disposable[] = [];
  let disposed = false;

  function addResource<T extends Disposable>(resource: T): T {
    resources.push(resource);
    return resource;
  }

  function clearMap() {
    for (const resource of resources) resource.dispose();
    resources.length = 0;
    mapGroup.clear();
  }

  function addLabel(text: string, color: string, position: { x: number; y: number; z: number }, width = 1.22) {
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 1024;
    labelCanvas.height = 144;
    const context = labelCanvas.getContext('2d');
    if (!context) return;
    context.fillStyle = 'rgba(7, 24, 15, 0.9)';
    context.fillRect(0, 0, labelCanvas.width, labelCanvas.height);
    context.fillStyle = color;
    context.font = '700 54px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, labelCanvas.width / 2, labelCanvas.height / 2, labelCanvas.width - 40);

    const texture = addResource(new CanvasTexture(labelCanvas));
    texture.colorSpace = SRGBColorSpace;
    const material = addResource(new SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }));
    const sprite = new Sprite(material);
    sprite.position.set(position.x, position.y, position.z);
    sprite.scale.set(width, width * 0.14, 1);
    mapGroup.add(sprite);
  }

  function addMesh(
    geometry: BufferGeometry,
    material: Material,
    position: { x: number; y: number; z: number },
  ) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(position.x, position.y, position.z);
    mapGroup.add(mesh);
    addResource(geometry);
    addResource(material);
    return mesh;
  }

  function updateMap(nextEntries: CampaignMapEntry[], nextFocus: CampaignMapFocus) {
    clearMap();
    mapGroup.add(new HemisphereLight(0xd8ffe1, 0x183221, 2.1));
    const keyLight = new DirectionalLight(0xfff1c7, 1.7);
    keyLight.position.set(-3, 6, 4);
    mapGroup.add(keyLight);

    const floor = addMesh(
      new PlaneGeometry(36, 36),
      new MeshStandardMaterial({ color: 0x10271a, roughness: 1, metalness: 0 }),
      { x: 0, y: 0, z: -8 },
    );
    floor.rotation.x = -Math.PI / 2;

    const columns = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(nextEntries.length))));
    const positions = nextEntries.map((_, index) => {
      const row = Math.floor(index / columns);
      const inRow = index % columns;
      const rowCount = Math.min(columns, nextEntries.length - row * columns);
      const column = row % 2 === 0 ? inRow : rowCount - 1 - inRow;
      return new Vector3((column - (rowCount - 1) / 2) * 1.24, 1.52, -3.2 - row * 1.32);
    });

    if (positions.length > 1) {
      const routeGeometry = new BufferGeometry().setFromPoints(positions);
      const routeMaterial = new LineBasicMaterial({ color: 0x6bbd81, transparent: true, opacity: 0.72 });
      mapGroup.add(new Line(routeGeometry, routeMaterial));
      addResource(routeGeometry);
      addResource(routeMaterial);
    }

    addLabel('CAMPANHA RPG · TYPESMOOTH', '#edfff0', { x: 0, y: 2.18, z: -2.35 }, 2.45);

    nextEntries.forEach((entry, index) => {
      const position = positions[index];
      const color = chapterColor(entry.status, entry.isCurrent);
      const colorHex = `#${color.toString(16).padStart(6, '0')}`;
      addMesh(
        new CylinderGeometry(0.43, 0.49, 0.1, 24),
        new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.12, roughness: 0.55 }),
        { x: position.x, y: position.y - 0.25, z: position.z },
      );
      addMesh(
        new DodecahedronGeometry(0.19, 0),
        new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: entry.isCurrent ? 0.55 : 0.2, roughness: 0.35 }),
        { x: position.x, y: position.y, z: position.z },
      );
      const ring = addMesh(
        new TorusGeometry(0.34, 0.022, 8, 32),
        new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.32, roughness: 0.45 }),
        { x: position.x, y: position.y - 0.18, z: position.z },
      );
      ring.rotation.x = Math.PI / 2;

      const shortTitle = entry.chapter.title.replace(/^Capítulo\s+\d+\s*[·-]\s*/i, '');
      const chapterLabel = `${entry.chapter.index + 1}. ${shortTitle} · ${chapterStatusLabel(entry.status)}${entry.isCurrent ? ' · atual' : ''}`;
      addLabel(chapterLabel, colorHex, { x: position.x, y: position.y + 0.39, z: position.z }, 1.42);

      const areas = entry.chapter.areas;
      const spacing = areas.length <= 1 ? 0 : 0.58 / (areas.length - 1);
      areas.forEach((area, areaIndex) => {
        const isCurrentArea = entry.chapterIndex === nextFocus.currentChapterIndex && areaIndex === nextFocus.currentAreaIndex;
        const areaX = position.x + (areaIndex - (areas.length - 1) / 2) * spacing;
        addMesh(
          new SphereGeometry(isCurrentArea ? 0.075 : 0.052, 12, 10),
          new MeshStandardMaterial({
            color: isCurrentArea ? 0xffffff : areaColor(area.kind),
            emissive: areaColor(area.kind),
            emissiveIntensity: isCurrentArea ? 0.9 : 0.18,
            roughness: 0.35,
          }),
          { x: areaX, y: position.y - 0.39, z: position.z },
        );
      });
    });
  }

  updateMap(entries, focus);
  renderer.setAnimationLoop(() => renderer.render(scene, camera));

  const handleResize = () => {
    if (disposed) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };
  window.addEventListener('resize', handleResize);

  let supportsImmersiveVr = false;
  if ('xr' in navigator && navigator.xr) {
    try {
      supportsImmersiveVr = await navigator.xr.isSessionSupported('immersive-vr');
    } catch {
      supportsImmersiveVr = false;
    }
  }

  const onSessionStart = () => onSessionChange(true);
  const onSessionEnd = () => onSessionChange(false);
  renderer.xr.addEventListener('sessionstart', onSessionStart);
  renderer.xr.addEventListener('sessionend', onSessionEnd);

  return {
    supportsImmersiveVr,
    updateMap,
    async enterSession() {
      if (disposed || !supportsImmersiveVr || !navigator.xr) return;
      try {
        const session = await navigator.xr.requestSession('immersive-vr', {
          optionalFeatures: ['local-floor'],
        });
        await renderer.xr.setSession(session);
      } catch (error) {
        throw error;
      }
    },
    async exitSession() {
      const session = renderer.xr.getSession();
      if (session) await session.end();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      renderer.xr.removeEventListener('sessionstart', onSessionStart);
      renderer.xr.removeEventListener('sessionend', onSessionEnd);
      window.removeEventListener('resize', handleResize);
      const session = renderer.xr.getSession();
      if (session) void session.end().catch(() => undefined);
      clearMap();
      renderer.dispose();
    },
  };
}
