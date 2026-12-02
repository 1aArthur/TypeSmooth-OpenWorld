import * as THREE from 'three';
import {
  STUDIO_CHESS_PIECES,
  type StudioChessPieceType,
  type StudioChessTheme,
  type StudioChessTexture,
} from '../domain/studio-chess.ts';

interface Chess3DOptions {
  theme: StudioChessTheme;
  texture: StudioChessTexture;
}

const MAJOR_PIECES: StudioChessPieceType[] = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];

function makePiece(type: StudioChessPieceType, side: 'white' | 'black', options: Chess3DOptions): THREE.Group {
  const group = new THREE.Group();
  const finish = options.texture;
  const bodyColor = new THREE.Color(side === 'white' ? '#f8fafc' : options.theme.accentColor);
  const body = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: finish.roughness, metalness: finish.metalness });
  const accent = new THREE.MeshStandardMaterial({
    color: side === 'white' ? finish.color : '#e2e8f0',
    roughness: Math.max(0.18, finish.roughness - 0.08),
    metalness: Math.min(0.85, finish.metalness + 0.12),
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.13, 24), body);
  base.position.y = 0.09;
  group.add(base);

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, scale?: [number, number, number]) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    if (scale) mesh.scale.set(...scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  if (type === 'pawn') {
    add(new THREE.CylinderGeometry(0.13, 0.19, 0.4, 18), body, 0, 0.35, 0);
    add(new THREE.SphereGeometry(0.17, 18, 14), accent, 0, 0.67, 0);
  } else if (type === 'rook') {
    add(new THREE.CylinderGeometry(0.2, 0.24, 0.52, 18), body, 0, 0.43, 0);
    add(new THREE.CylinderGeometry(0.25, 0.22, 0.1, 18), accent, 0, 0.73, 0);
    for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) {
      add(new THREE.BoxGeometry(0.11, 0.15, 0.11), accent, x, 0.83, z);
    }
  } else if (type === 'knight') {
    add(new THREE.SphereGeometry(0.23, 18, 14), body, 0, 0.43, 0, [1, 1.25, 0.85]);
    const neck = add(new THREE.ConeGeometry(0.19, 0.47, 8), body, 0, 0.78, -0.02);
    neck.rotation.z = -0.32;
    add(new THREE.SphereGeometry(0.15, 16, 12), accent, 0.09, 1.02, -0.03, [1, 0.8, 1]);
    add(new THREE.ConeGeometry(0.09, 0.18, 6), accent, 0.12, 1.13, -0.12);
  } else if (type === 'bishop') {
    add(new THREE.CylinderGeometry(0.13, 0.22, 0.52, 16), body, 0, 0.43, 0);
    add(new THREE.SphereGeometry(0.19, 16, 14), accent, 0, 0.78, 0, [0.75, 1.2, 0.75]);
    add(new THREE.ConeGeometry(0.11, 0.23, 8), accent, 0, 1.0, 0);
  } else if (type === 'queen') {
    add(new THREE.CylinderGeometry(0.13, 0.23, 0.63, 18), body, 0, 0.47, 0);
    add(new THREE.TorusGeometry(0.2, 0.045, 8, 20), accent, 0, 0.81, 0).rotation.x = Math.PI / 2;
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2;
      add(new THREE.SphereGeometry(0.065, 10, 8), accent, Math.cos(angle) * 0.17, 0.94, Math.sin(angle) * 0.17);
    }
    add(new THREE.SphereGeometry(0.1, 14, 12), accent, 0, 1.02, 0);
  } else {
    add(new THREE.CylinderGeometry(0.14, 0.23, 0.68, 18), body, 0, 0.5, 0);
    add(new THREE.SphereGeometry(0.1, 14, 12), accent, 0, 0.91, 0);
    add(new THREE.BoxGeometry(0.08, 0.32, 0.08), accent, 0, 1.12, 0);
    add(new THREE.BoxGeometry(0.27, 0.07, 0.08), accent, 0, 1.13, 0);
  }

  group.scale.setScalar(0.72);
  return group;
}

export function mountStudioChess3D(container: HTMLElement, options: Chess3DOptions): () => void {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(Math.max(container.clientWidth, 320), 350);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '350px';
  renderer.domElement.style.display = 'block';
  container.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e7f0e8');
  const camera = new THREE.PerspectiveCamera(38, Math.max(container.clientWidth, 320) / 350, 0.1, 100);
  camera.position.set(7.8, 9.5, 10.2);
  camera.lookAt(0, 0.4, 0);
  scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x34433a, 2.0));
  const keyLight = new THREE.DirectionalLight(0xfff4dc, 3.2);
  keyLight.position.set(5, 10, 6);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xdbeafe, 1.2);
  fillLight.position.set(-6, 5, -4);
  scene.add(fillLight);

  const board = new THREE.Group();
  scene.add(board);
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(8.55, 0.3, 8.55),
    new THREE.MeshStandardMaterial({ color: '#352f29', roughness: 0.62, metalness: 0.08 })
  );
  frame.position.y = -0.12;
  frame.receiveShadow = true;
  board.add(frame);
  const lightMaterial = new THREE.MeshStandardMaterial({ color: options.theme.boardLight, roughness: 0.68 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: options.theme.boardDark, roughness: 0.62 });
  const squareGeometry = new THREE.BoxGeometry(1, 0.12, 1);
  for (let row = 0; row < 8; row += 1) {
    for (let file = 0; file < 8; file += 1) {
      const square = new THREE.Mesh(squareGeometry, (row + file) % 2 === 1 ? darkMaterial : lightMaterial);
      square.position.set(file - 3.5, 0.06, row - 3.5);
      square.receiveShadow = true;
      board.add(square);
    }
  }

  const major = (type: StudioChessPieceType, file: number, row: number, side: 'white' | 'black') => {
    const piece = makePiece(type, side, options);
    piece.position.set(file - 3.5, 0.13, row - 3.5);
    board.add(piece);
  };
  for (let file = 0; file < 8; file += 1) {
    major(MAJOR_PIECES[file], file, 0, 'black');
    major('pawn', file, 1, 'black');
    major('pawn', file, 6, 'white');
    major(MAJOR_PIECES[file], file, 7, 'white');
  }

  const ambient = new THREE.Mesh(
    new THREE.CircleGeometry(8, 48),
    new THREE.MeshStandardMaterial({ color: '#dce8dd', roughness: 0.95 })
  );
  ambient.rotation.x = -Math.PI / 2;
  ambient.position.y = -0.34;
  scene.add(ambient);

  const render = () => renderer.render(scene, camera);
  render();
  const resize = () => {
    const width = Math.max(container.clientWidth, 320);
    camera.aspect = width / 350;
    camera.updateProjectionMatrix();
    renderer.setSize(width, 350);
    render();
  };
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
  observer?.observe(container);
  window.addEventListener('resize', resize);

  return () => {
    observer?.disconnect();
    window.removeEventListener('resize', resize);
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
        else object.material.dispose();
      }
    });
    renderer.dispose();
    container.replaceChildren();
  };
}
