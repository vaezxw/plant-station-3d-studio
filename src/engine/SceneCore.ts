import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { getCatalogItem, type CatalogKind } from '../domain/catalog';
import type { PointValue } from '../data/points';
import {
  createDefaultGroundConfig,
  type GroundConfig,
  type PipeEdge,
  type SceneNode,
  type TransformTool,
  type Vec3,
} from '../domain/schema';
import type { StudioScene3DTheme } from '../domain/themes';
import type { CameraPresetView } from '../store/useEditorStore';
import {
  disposeAssetObject,
  extractObjectPorts,
  getAssetSourceKey,
  instantiateAssetObject,
} from './AssetManager';
import { applyGroundStyleToMaterial, createIndustrialEnvTexture } from './MaterialLibrary';
import {
  attachNodePipeFlow,
  buildPipeMesh,
  disposeBuiltPipe,
  disposeNodePipeFlow,
  resolvePortWorld,
  setPipeSelectedHighlight,
  tickBuiltPipeFlow,
  tickNodePipeFlow,
  type BuiltPipe,
  type NodePipeFlowHandle,
} from './PipeSystem';
import { exportGroupToGlb } from './SceneExporter';
import {
  attachTurbojetRig,
  getTurbojetMapping,
  type TurbojetRig,
} from './turbojet/createTurbojetViewer';
import {
  createGroundPulseRing,
  createHexFenceBarrier,
  type GroundPulseHandle,
  type HexFenceHandle,
} from './shaders/AlertPulseShader';
import { attachIndustrialWearModifier, type IndustrialWearHandle } from './shaders/IndustrialWearModifier';
import { createVolumetricLeakPlume, type VolumetricPlumeHandle } from './shaders/VolumetricPlumeShader';
import { createElectricalArcFx, type ElectricalArcHandle } from './shaders/ElectricalArcShader';

type NodeFxBundle = {
  anchor: THREE.Group;
  pulseRing: GroundPulseHandle;
  hexFence: HexFenceHandle;
  wear: IndustrialWearHandle;
  plume: VolumetricPlumeHandle;
  arc: ElectricalArcHandle;
  footprintR: number;
  height: number;
};

type NodeEntry = {
  node: SceneNode;
  sig: string;
  object: THREE.Object3D;
  label: CSS2DObject;
  labelEl: HTMLDivElement;
  nodeFlow: NodePipeFlowHandle | null;
  rig: TurbojetRig | null;
  fx: NodeFxBundle;
};

export type DragFeedback = {
  tag: string;
  x: number;
  z: number;
  alignedX: boolean;
  alignedZ: boolean;
  portSnap?: {
    fromPort: string;
    toTag: string;
    toPort: string;
  };
};

const PORT_FITTING_KINDS = new Set<string>([
  'PIPE',
  'PIPE_ELBOW',
  'FLANGE',
  'SIGHT_GLASS',
  'ZENNER_PIPE_PVC_686',
  'ZENNER_PIPE_PE_685',
  'ZENNER_PIPE_COIL_684',
  'ZENNER_PIPE_HD_683',
]);

export type ViewportSafeInsets = { left: number; right: number };

export type ContextPickTarget = {
  kind: 'node' | 'pipe';
  id: string;
  clientX: number;
  clientY: number;
};

export type SceneCoreOptions = {
  safeInsets?: ViewportSafeInsets;
};

export type RenderQualitySettings = {
  maxDpr: number;
  shadowsEnabled: boolean;
  exposure: number;
};

export type PerfStats = {
  fps: number;
  calls: number;
  triangles: number;
};

export type SceneCallbacks = {
  onSelectNode: (nodeId: string | null, partLabel?: string | null) => void;
  onSelectPipe: (pipeId: string | null) => void;
  onPipeConnect: (fromNodeId: string, fromPort: string, toNodeId: string, toPort: string) => void;
  onTransformCommit: (nodeId: string, pos: Vec3, rot: Vec3, scale: Vec3) => void;
  onDragMove?: (info: DragFeedback | null) => void;
  onContextMenuPick?: (target: ContextPickTarget | null) => void;
  onContextLostChange?: (lost: boolean) => void;
  onPerfSample?: (stats: PerfStats | null) => void;
};

export class SceneCore {
  private host: HTMLElement;
  private callbacks: SceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private css2d: CSS2DRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbit: OrbitControls;
  private transform: TransformControls;
  private transformHelper: THREE.Object3D;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  private groundGroup = new THREE.Group();
  private groundMesh: THREE.Mesh;
  private groundBorderGroup = new THREE.Group();
  private groundMat: THREE.MeshStandardMaterial;
  private groundConfig: GroundConfig = createDefaultGroundConfig();
  private lastTheme: StudioScene3DTheme;
  private gridMajor: THREE.GridHelper | null = null;
  private gridMinor: THREE.GridHelper | null = null;
  private gridGroup = new THREE.Group();
  private nodesGroup = new THREE.Group();
  private pipesGroup = new THREE.Group();
  private portsOverlayGroup = new THREE.Group();
  private portSnapGroup = new THREE.Group();
  private alignGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private labelsGroup = new THREE.Group();
  private fxElapsed = 0;

  private entries = new Map<string, NodeEntry>();
  private pipeList: PipeEdge[] = [];
  private builtPipes = new Map<string, BuiltPipe>();
  private selectedPipeId: string | null = null;
  private telemetryMap: Record<string, PointValue> = {};
  private pendingPipeStart: { nodeId: string; portId: string; marker: THREE.Mesh } | null = null;
  private selectionBox: THREE.BoxHelper | null = null;
  private applyingPortSnap = false;
  private transformDragStartQuat = new THREE.Quaternion();
  private lastTransformSnap: DragFeedback['portSnap'] | undefined;
  private directDrag = {
    active: false,
    nodeId: null as string | null,
    startY: 0,
    startPos: new THREE.Vector3(),
    startQuat: new THREE.Quaternion(),
    offset: new THREE.Vector3(),
    moved: false,
  };
  private selectedId: string | null = null;
  private tool: TransformTool = 'select';
  private snapEnabled = true;
  private snapStep = 0.25;
  private labelsVisible = true;
  private gridVisible = true;
  private interactive = true;
  private canvasLocked = false;

  private ghostRoot: THREE.Group | null = null;
  private ghostRing: THREE.LineLoop | null = null;
  private ghostKind: CatalogKind | null = null;

  private flyTargetPos: THREE.Vector3 | null = null;
  private flyTargetLook: THREE.Vector3 | null = null;
  private safeInsets: ViewportSafeInsets = { left: 0, right: 0 };
  private lastViewportW = 0;
  private lastViewportH = 0;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private hitVec = new THREE.Vector3();
  private ro: ResizeObserver;
  private raf = 0;
  private lastTime = performance.now();
  private disposed = false;
  private contextLost = false;
  private rightDownPos: { x: number; y: number } | null = null;
  private keyLight: THREE.DirectionalLight;
  private perfMonitoring = false;
  private perfFrames = 0;
  private perfLastSampleTime = performance.now();

  constructor(
    host: HTMLElement,
    initialTheme: StudioScene3DTheme,
    callbacks: SceneCallbacks,
    options?: SceneCoreOptions,
  ) {
    this.host = host;
    this.callbacks = callbacks;
    this.lastTheme = initialTheme;
    if (options?.safeInsets) {
      this.safeInsets = {
        left: Math.max(0, options.safeInsets.left),
        right: Math.max(0, options.safeInsets.right),
      };
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(initialTheme.background);
    this.scene.fog = new THREE.FogExp2(initialTheme.fogColor, initialTheme.fogDensity);
    this.scene.environmentIntensity = Math.max(initialTheme.envIntensity, 1.1);

    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    this.lastViewportW = w;
    this.lastViewportH = h;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 180);
    this.camera.position.set(7.5, 6.8, 8.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    host.appendChild(this.renderer.domElement);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = createIndustrialEnvTexture(this.renderer, this.pmrem);
    this.scene.environment = this.envRT.texture;

    this.css2d = new CSS2DRenderer();
    this.css2d.setSize(w, h);
    this.css2d.domElement.style.position = 'absolute';
    this.css2d.domElement.style.inset = '0';
    this.css2d.domElement.style.pointerEvents = 'none';
    host.appendChild(this.css2d.domElement);

    // 重工业厂房多向照明（强调不锈钢纵向高光与阴影区螺栓轮廓）
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x162030, 0.55);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 2.05);
    keyLight.position.set(8.5, 15, 9.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -16;
    keyLight.shadow.bias = -0.0004;
    this.keyLight = keyLight;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.92);
    rimLight.position.set(-10, 7, -9);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.42);
    fillLight.position.set(-8, 3.2, 10);
    this.scene.add(fillLight);

    // 可配置工业地坪组件（始终位于网格下方，与可切换的网格地面独立协作）
    this.groundMat = new THREE.MeshStandardMaterial({
      color: initialTheme.groundColor,
      roughness: this.groundConfig.roughness,
      metalness: this.groundConfig.metalness,
    });
    this.groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(32, 24), this.groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = -0.004;
    this.groundMesh.receiveShadow = true;
    this.groundGroup.add(this.groundMesh, this.groundBorderGroup);
    this.scene.add(this.groundGroup);
    this.applyGroundConfig(this.groundConfig);

    this.scene.add(this.gridGroup);
    this.rebuildGrids(initialTheme.gridPrimary, initialTheme.gridSecondary);

    this.scene.add(this.nodesGroup);
    this.scene.add(this.pipesGroup);
    this.scene.add(this.portsOverlayGroup);
    this.scene.add(this.portSnapGroup);
    this.scene.add(this.alignGroup);
    this.scene.add(this.fxGroup);
    this.scene.add(this.labelsGroup);

    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.maxPolarAngle = Math.PI * 0.485;
    this.orbit.minDistance = 1.6;
    this.orbit.maxDistance = 42;
    const initPose = this.computePresetPose(
      new THREE.Vector3(7.5, 6.8, 8.5),
      new THREE.Vector3(0.5, 0.5, 0),
    );
    this.camera.position.set(...initPose.position);
    this.orbit.target.set(...initPose.target);
    this.orbit.update();

    this.transform = new TransformControls(this.camera, this.renderer.domElement);
    this.transform.setSize(0.85);
    this.applySnapSettings();
    this.transformHelper = this.transform.getHelper();
    this.scene.add(this.transformHelper);

    this.transform.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean(event.value);
      this.orbit.enabled = !dragging;
      if (dragging && this.selectedId) {
        const entry = this.entries.get(this.selectedId);
        if (entry) {
          this.transformDragStartQuat.copy(entry.object.quaternion);
          this.lastTransformSnap = undefined;
        }
      }
      if (!dragging && this.selectedId) {
        this.clearPortSnapVisuals();
        this.callbacks.onDragMove?.(null);
        const entry = this.entries.get(this.selectedId);
        if (entry) {
          const p = entry.object.position;
          const r = entry.object.rotation;
          const s = entry.object.scale;
          this.callbacks.onTransformCommit(
            this.selectedId,
            [Number(p.x.toFixed(3)), Number(p.y.toFixed(3)), Number(p.z.toFixed(3))],
            [Number(r.x.toFixed(4)), Number(r.y.toFixed(4)), Number(r.z.toFixed(4))],
            [Number(s.x.toFixed(3)), Number(s.y.toFixed(3)), Number(s.z.toFixed(3))],
          );
        }
      }
    });

    this.transform.addEventListener('objectChange', () => {
      if (this.applyingPortSnap) return;
      if (this.transform.dragging && this.transform.mode === 'translate' && this.selectedId) {
        const entry = this.entries.get(this.selectedId);
        if (entry) {
          this.applyingPortSnap = true;
          try {
            const snapRes = this.tryPortMagneticSnap(
              this.selectedId,
              entry,
              entry.object.position.clone(),
              this.transformDragStartQuat,
              false,
            );
            this.lastTransformSnap = snapRes.portSnap;
            if (snapRes.snapped) {
              entry.object.position.copy(snapRes.pos);
              entry.object.quaternion.copy(snapRes.quat);
            }
            this.positionLabel(entry.label, entry.object);
            this.callbacks.onDragMove?.({
              tag: entry.node.tag,
              x: Number(entry.object.position.x.toFixed(3)),
              z: Number(entry.object.position.z.toFixed(3)),
              alignedX: false,
              alignedZ: false,
              portSnap: this.lastTransformSnap,
            });
          } finally {
            this.applyingPortSnap = false;
          }
        }
      }
      if (this.selectionBox) this.selectionBox.update();
      if (this.selectedId) {
        const sel = this.entries.get(this.selectedId);
        if (sel) this.syncFxAnchorTransform(sel);
      }
      this.refreshAllPipes();
    });

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onWebGLContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onWebGLContextRestored);

    this.ro = new ResizeObserver(() => this.handleResize());
    this.ro.observe(host);
    this.handleResize();

    this.raf = requestAnimationFrame(this.tick);
  }

  private pointerDownPos = { x: 0, y: 0 };

  private updatePointerFromEvent(e: PointerEvent): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    return true;
  }

  private clearAlignGuides() {
    while (this.alignGroup.children.length > 0) {
      const line = this.alignGroup.children[0] as THREE.Line;
      this.alignGroup.remove(line);
      line.geometry?.dispose();
      (line.material as THREE.Material)?.dispose();
    }
  }

  private clearPortSnapVisuals() {
    while (this.portSnapGroup.children.length > 0) {
      const obj = this.portSnapGroup.children[0] as THREE.Mesh | THREE.Line;
      this.portSnapGroup.remove(obj);
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material?.dispose();
    }
  }

  /**
   * 拖拽过程中计算管口对管口磁力吸合（支持平面直拖跨高度吸合管件，以及三维平移靠近对接）
   */
  private tryPortMagneticSnap(
    dragNodeId: string,
    entry: NodeEntry,
    rawPos: THREE.Vector3,
    startQuat: THREE.Quaternion,
    isGroundDrag: boolean,
  ): {
    snapped: boolean;
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    portSnap?: DragFeedback['portSnap'];
  } {
    this.clearPortSnapVisuals();
    const myPorts = extractObjectPorts(entry.object);
    if (myPorts.length === 0) {
      return { snapped: false, pos: rawPos, quat: startQuat };
    }

    const isFitting = PORT_FITTING_KINDS.has(entry.node.kind);
    const allowVerticalAndFlip = isFitting || rawPos.y > 0.06;

    // 收集其余所有可见节点的世界端口用于距离检索与高亮引导
    const targetPorts: {
      nodeId: string;
      tag: string;
      portId: string;
      pos: THREE.Vector3;
      normal: THREE.Vector3;
    }[] = [];

    for (const [otherId, other] of this.entries) {
      if (otherId === dragNodeId || !other.node.visible) continue;
      const otherPorts = extractObjectPorts(other.object);
      for (const op of otherPorts) {
        const w = resolvePortWorld(other.object, op.id);
        if (w) {
          targetPorts.push({
            nodeId: otherId,
            tag: other.node.tag,
            portId: op.id,
            pos: w.pos,
            normal: w.normal,
          });
        }
      }
    }

    if (targetPorts.length === 0) {
      return { snapped: false, pos: rawPos, quat: startQuat };
    }

    const scale = entry.object.scale;
    let bestMatch: {
      myPort: (typeof myPorts)[number];
      tgt: (typeof targetPorts)[number];
      scoreDist: number;
    } | null = null;

    const SNAP_THRESHOLD = 0.30;
    for (const mp of myPorts) {
      const mpWorldRaw = mp.localPos.clone().multiply(scale).applyQuaternion(startQuat).add(rawPos);
      const mpNormRaw = mp.localNormal.clone().applyQuaternion(startQuat).normalize();
      for (const tp of targetPorts) {
        const dy = Math.abs(mpWorldRaw.y - tp.pos.y);
        const d3 = mpWorldRaw.distanceTo(tp.pos);
        const dxz = Math.hypot(mpWorldRaw.x - tp.pos.x, mpWorldRaw.z - tp.pos.z);

        // 地面平拖大型设备时禁止跨大幅度高度差吸附（避免整台表飞到另一只表头上），配件或已抬高设备则允许直接 XZ 靠近吸合目标高度
        const candidateDist =
          isGroundDrag && allowVerticalAndFlip ? dxz : dy > 0.22 && !allowVerticalAndFlip ? Infinity : d3;

        // 轻微偏好原本朝向更接近反向贴合的端口（避免同件两头距离相等时多余大旋转）
        const desiredDir = tp.normal.clone().negate();
        const alignPenalty = (1 - mpNormRaw.dot(desiredDir)) * 0.03;
        const score = candidateDist + alignPenalty;

        if (candidateDist < SNAP_THRESHOLD && (!bestMatch || score < bestMatch.scoreDist)) {
          bestMatch = { myPort: mp, tgt: tp, scoreDist: score };
        }
      }
    }

    // 在移动管件靠近其他设备时提示可用对接端口微光球
    for (const tp of targetPorts) {
      const isBest = bestMatch?.tgt === tp;
      if (!isBest && !isFitting && !bestMatch) continue;
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(isBest ? 0.088 : 0.055, 14, 12),
        new THREE.MeshBasicMaterial({
          color: isBest ? 0x10b981 : 0x38bdf8,
          transparent: true,
          opacity: isBest ? 0.78 : 0.35,
          depthWrite: false,
        }),
      );
      sphere.position.copy(tp.pos);
      this.portSnapGroup.add(sphere);
    }

    if (!bestMatch) {
      return { snapped: false, pos: rawPos, quat: startQuat };
    }

    const { myPort, tgt } = bestMatch;
    const desiredNormal = tgt.normal.clone().negate().normalize();
    const myStartNormal = myPort.localNormal.clone().applyQuaternion(startQuat).normalize();

    let finalQuat = startQuat.clone();
    if (allowVerticalAndFlip) {
      // 管件/配件：允许完整三维旋转将接头正对目标法线；180° 反向对接时优先绕竖轴保持姿态正向
      const alignQuat = new THREE.Quaternion();
      if (myStartNormal.dot(desiredNormal) < -0.999) {
        const rotAxis = Math.abs(myStartNormal.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        alignQuat.setFromAxisAngle(rotAxis, Math.PI);
      } else {
        alignQuat.setFromUnitVectors(myStartNormal, desiredNormal);
      }
      finalQuat = alignQuat.multiply(startQuat);
    } else {
      // 底座落地设备：仅在水平 XZ 平面绕 Y 轴调整朝向，确保机壳不倾倒
      const hCur = new THREE.Vector3(myStartNormal.x, 0, myStartNormal.z);
      const hDes = new THREE.Vector3(desiredNormal.x, 0, desiredNormal.z);
      if (hCur.lengthSq() > 0.04 && hDes.lengthSq() > 0.04) {
        const alignY = new THREE.Quaternion().setFromUnitVectors(hCur.normalize(), hDes.normalize());
        finalQuat = alignY.multiply(startQuat);
      }
    }

    const rotatedOffset = myPort.localPos.clone().multiply(scale).applyQuaternion(finalQuat);
    const snappedPos = tgt.pos.clone().sub(rotatedOffset);
    if (!allowVerticalAndFlip) {
      snappedPos.y = rawPos.y;
    }

    // 在对接点位生成醒目的翠绿色吸合圆环与对接提示线
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.016, 10, 24),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.95 }),
    );
    ring.position.copy(tgt.pos);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tgt.normal);
    this.portSnapGroup.add(ring);

    return {
      snapped: true,
      pos: snappedPos,
      quat: finalQuat,
      portSnap: {
        fromPort: myPort.id,
        toTag: tgt.tag,
        toPort: tgt.portId,
      },
    };
  }

  private drawAlignLine(p1: THREE.Vector3, p2: THREE.Vector3, colorHex: number) {
    const geo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
    this.alignGroup.add(new THREE.Line(geo, mat));
  }

  private onContextMenu = (e: MouseEvent) => {
    if (this.interactive) {
      e.preventDefault();
    }
  };

  private onWebGLContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLostChange?.(true);
  };

  private onWebGLContextRestored = () => {
    this.contextLost = false;
    this.handleResize();
    this.callbacks.onContextLostChange?.(false);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.flyTargetPos = null;
    this.flyTargetLook = null;

    if (e.button === 2) {
      this.rightDownPos = this.interactive ? { x: e.clientX, y: e.clientY } : null;
      return;
    }

    if (
      e.button !== 0 ||
      !this.interactive ||
      this.canvasLocked ||
      (this.tool !== 'select' && this.tool !== 'move') ||
      this.transform.dragging ||
      this.transform.axis !== null
    ) {
      return;
    }

    if (!this.updatePointerFromEvent(e)) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const pickables: THREE.Object3D[] = [];
    for (const entry of this.entries.values()) {
      if (entry.node.visible) pickables.push(entry.object);
    }
    const hits = this.raycaster.intersectObjects(pickables, true);
    if (hits.length === 0) return;

    const hit = hits[0];
    const nodeId = hit.object.userData.nodeId as string | undefined;
    if (!nodeId) return;
    const entry = this.entries.get(nodeId);
    if (!entry || entry.node.locked) return;

    let partLabel: string | null = null;
    if (entry.rig) {
      partLabel = entry.rig.pickFromObject(hit.object)?.labelZh ?? null;
    }
    this.callbacks.onSelectNode(nodeId, partLabel);

    // 投影到当前设备底面所在高度，直接抓起拖动
    this.groundPlane.constant = -entry.object.position.y;
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.hitVec)) return;

    this.directDrag.active = true;
    this.directDrag.nodeId = nodeId;
    this.directDrag.startY = entry.object.position.y;
    this.directDrag.startPos.copy(entry.object.position);
    this.directDrag.startQuat.copy(entry.object.quaternion);
    this.directDrag.offset.subVectors(entry.object.position, this.hitVec);
    this.directDrag.offset.y = 0;
    this.directDrag.moved = false;

    this.orbit.enabled = false;
    this.renderer.domElement.style.cursor = 'grabbing';
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer events
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.updatePointerFromEvent(e)) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    if (!this.directDrag.active || !this.directDrag.nodeId) {
      if (
        this.interactive &&
        !this.canvasLocked &&
        (this.tool === 'select' || this.tool === 'move') &&
        !this.transform.dragging &&
        this.transform.axis === null
      ) {
        const pickables: THREE.Object3D[] = [];
        for (const entry of this.entries.values()) {
          if (entry.node.visible && !entry.node.locked) pickables.push(entry.object);
        }
        const hits = this.raycaster.intersectObjects(pickables, true);
        this.renderer.domElement.style.cursor = hits.length > 0 ? 'grab' : 'default';
      } else {
        this.renderer.domElement.style.cursor = 'default';
      }
      return;
    }

    const entry = this.entries.get(this.directDrag.nodeId);
    if (!entry) return;

    this.groundPlane.constant = -this.directDrag.startY;
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.hitVec)) return;

    const rawX = this.hitVec.x + this.directDrag.offset.x;
    const rawZ = this.hitVec.z + this.directDrag.offset.z;

    let nx = this.snapEnabled ? Math.round(rawX / this.snapStep) * this.snapStep : rawX;
    let nz = this.snapEnabled ? Math.round(rawZ / this.snapStep) * this.snapStep : rawZ;

    // 智能轴线磁吸对齐（类似 Figma / 酷家乐）
    const ALIGN_THRESHOLD = 0.16;
    let alignedXTarget: THREE.Vector3 | null = null;
    let alignedZTarget: THREE.Vector3 | null = null;
    let bestDx = ALIGN_THRESHOLD;
    let bestDz = ALIGN_THRESHOLD;

    for (const [otherId, other] of this.entries) {
      if (otherId === this.directDrag.nodeId || !other.node.visible) continue;
      const dx = Math.abs(rawX - other.object.position.x);
      if (dx < bestDx) {
        bestDx = dx;
        nx = other.object.position.x;
        alignedXTarget = other.object.position;
      }
      const dz = Math.abs(rawZ - other.object.position.z);
      if (dz < bestDz) {
        bestDz = dz;
        nz = other.object.position.z;
        alignedZTarget = other.object.position;
      }
    }

    nx = Number(nx.toFixed(3));
    nz = Number(nz.toFixed(3));

    const candidatePos = new THREE.Vector3(nx, this.directDrag.startY, nz);
    const portSnapRes = this.tryPortMagneticSnap(
      this.directDrag.nodeId,
      entry,
      candidatePos,
      this.directDrag.startQuat,
      true,
    );

    if (portSnapRes.snapped) {
      entry.object.position.copy(portSnapRes.pos);
      entry.object.quaternion.copy(portSnapRes.quat);
      nx = Number(portSnapRes.pos.x.toFixed(3));
      nz = Number(portSnapRes.pos.z.toFixed(3));
      this.clearAlignGuides();
    } else {
      entry.object.position.copy(candidatePos);
      entry.object.quaternion.copy(this.directDrag.startQuat);
    }

    this.positionLabel(entry.label, entry.object);
    this.syncFxAnchorTransform(entry);
    if (this.selectionBox) this.selectionBox.setFromObject(entry.object);
    this.refreshAllPipes();

    if (!portSnapRes.snapped) {
      this.clearAlignGuides();
      if (alignedXTarget) {
        const zMin = Math.min(nz, alignedXTarget.z) - 1.0;
        const zMax = Math.max(nz, alignedXTarget.z) + 1.0;
        this.drawAlignLine(
          new THREE.Vector3(nx, 0.018, zMin),
          new THREE.Vector3(nx, 0.018, zMax),
          0x38bdf8,
        );
      }
      if (alignedZTarget) {
        const xMin = Math.min(nx, alignedZTarget.x) - 1.0;
        const xMax = Math.max(nx, alignedZTarget.x) + 1.0;
        this.drawAlignLine(
          new THREE.Vector3(xMin, 0.018, nz),
          new THREE.Vector3(xMax, 0.018, nz),
          0xf59e0b,
        );
      }
    }

    if (entry.object.position.distanceTo(this.directDrag.startPos) > 0.01) {
      this.directDrag.moved = true;
    }

    this.callbacks.onDragMove?.({
      tag: entry.node.tag,
      x: nx,
      z: nz,
      alignedX: !portSnapRes.snapped && Boolean(alignedXTarget),
      alignedZ: !portSnapRes.snapped && Boolean(alignedZTarget),
      portSnap: portSnapRes.portSnap,
    });
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.directDrag.active) {
      const nodeId = this.directDrag.nodeId;
      const moved = this.directDrag.moved;
      this.directDrag.active = false;
      this.directDrag.nodeId = null;
      this.directDrag.moved = false;
      this.orbit.enabled = true;
      this.renderer.domElement.style.cursor = 'grab';
      this.clearAlignGuides();
      this.clearPortSnapVisuals();
      this.callbacks.onDragMove?.(null);
      try {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (moved && nodeId) {
        const entry = this.entries.get(nodeId);
        if (entry) {
          const p = entry.object.position;
          const r = entry.object.rotation;
          const s = entry.object.scale;
          this.callbacks.onTransformCommit(
            nodeId,
            [Number(p.x.toFixed(3)), Number(p.y.toFixed(3)), Number(p.z.toFixed(3))],
            [Number(r.x.toFixed(4)), Number(r.y.toFixed(4)), Number(r.z.toFixed(4))],
            [Number(s.x.toFixed(3)), Number(s.y.toFixed(3)), Number(s.z.toFixed(3))],
          );
        }
      }
      return;
    }

    if (e.type === 'pointercancel') {
      this.rightDownPos = null;
      return;
    }

    if (e.button === 2) {
      const down = this.rightDownPos;
      this.rightDownPos = null;
      if (!down || !this.interactive || this.transform.dragging) return;
      const rdx = e.clientX - down.x;
      const rdy = e.clientY - down.y;
      if (rdx * rdx + rdy * rdy >= 25) return;
      if (!this.updatePointerFromEvent(e)) {
        this.callbacks.onContextMenuPick?.(null);
        return;
      }
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const pickables: THREE.Object3D[] = [];
      for (const entry of this.entries.values()) {
        if (entry.node.visible) pickables.push(entry.object);
      }
      const hits = this.raycaster.intersectObjects(pickables, true);
      if (hits.length > 0) {
        const nodeId = hits[0].object.userData.nodeId as string | undefined;
        if (nodeId) {
          this.callbacks.onContextMenuPick?.({
            kind: 'node',
            id: nodeId,
            clientX: e.clientX,
            clientY: e.clientY,
          });
          return;
        }
      }
      const pipeHits = this.raycaster.intersectObjects(this.pipesGroup.children, true);
      if (pipeHits.length > 0) {
        const pipeId = pipeHits[0].object.userData.pipeId as string | undefined;
        if (pipeId) {
          this.callbacks.onContextMenuPick?.({
            kind: 'pipe',
            id: pipeId,
            clientX: e.clientX,
            clientY: e.clientY,
          });
          return;
        }
      }
      this.callbacks.onContextMenuPick?.(null);
      return;
    }

    if (e.button !== 0) return;
    if (this.transform.dragging) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 25) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // 连管模式下优先拾取管口锚点
    if (this.tool === 'pipe' && this.interactive && !this.canvasLocked) {
      const portHits = this.raycaster.intersectObjects(this.portsOverlayGroup.children, false);
      if (portHits.length > 0) {
        const marker = portHits[0].object as THREE.Mesh;
        const pick = marker.userData.portPick as { nodeId: string; portId: string } | undefined;
        if (pick) {
          if (!this.pendingPipeStart) {
            this.pendingPipeStart = { ...pick, marker };
            (marker.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
            (marker.material as THREE.MeshStandardMaterial).emissive.setHex(0x16a34a);
            marker.scale.setScalar(1.35);
          } else if (this.pendingPipeStart.nodeId !== pick.nodeId) {
            this.callbacks.onPipeConnect(
              this.pendingPipeStart.nodeId,
              this.pendingPipeStart.portId,
              pick.nodeId,
              pick.portId,
            );
            this.pendingPipeStart = null;
            this.rebuildPortMarkers();
          }
          return;
        }
      }
      this.pendingPipeStart = null;
      this.rebuildPortMarkers();
    }

    const pickables: THREE.Object3D[] = [];
    for (const entry of this.entries.values()) {
      if (entry.node.visible) pickables.push(entry.object);
    }
    const hits = this.raycaster.intersectObjects(pickables, true);
    if (hits.length === 0) {
      const pipeHits = this.raycaster.intersectObjects(this.pipesGroup.children, true);
      if (pipeHits.length > 0) {
        const pipeId = pipeHits[0].object.userData.pipeId as string | undefined;
        if (pipeId) {
          this.callbacks.onSelectPipe(pipeId);
          return;
        }
      }
      this.callbacks.onSelectNode(null, null);
      return;
    }
    const hit = hits[0];
    const nodeId = hit.object.userData.nodeId as string | undefined;
    if (!nodeId) return;
    const entry = this.entries.get(nodeId);
    let partLabel: string | null = null;
    if (entry?.rig) {
      const part = entry.rig.pickFromObject(hit.object);
      partLabel = part?.labelZh ?? null;
    }
    this.callbacks.onSelectNode(nodeId, partLabel);
  };

  private clearGroundBorder() {
    while (this.groundBorderGroup.children.length > 0) {
      const c = this.groundBorderGroup.children[0];
      this.groundBorderGroup.remove(c);
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose();
        if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
        else c.material.dispose();
      }
    }
  }

  /** 应用可配置厂房地坪参数，始终独立于网格地面，确保网格地面保留 */
  applyGroundConfig(cfg?: GroundConfig) {
    const next = cfg ? { ...cfg } : createDefaultGroundConfig();
    this.groundConfig = next;

    if (!next.enabled || next.style === 'grid-only') {
      this.groundGroup.visible = false;
      this.rebuildGrids(this.lastTheme.gridPrimary, this.lastTheme.gridSecondary);
      return;
    }

    this.groundGroup.visible = true;
    const width = Math.max(8, next.width);
    const depth = Math.max(8, next.depth);

    this.groundMesh.geometry.dispose();
    if (next.shape === 'circle') {
      this.groundMesh.geometry = new THREE.CircleGeometry(width * 0.5, 64);
    } else {
      this.groundMesh.geometry = new THREE.PlaneGeometry(width, depth);
    }

    const repX = Math.max(2, Math.round(width / 4));
    const repZ = Math.max(2, Math.round((next.shape === 'circle' ? width : depth) / 4));
    applyGroundStyleToMaterial(
      this.groundMat,
      next.style,
      repX,
      repZ,
      next.roughness,
      next.metalness,
    );

    this.clearGroundBorder();
    if (next.showBorder) {
      const borderMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.78,
        roughness: 0.34,
      });
      if (next.shape === 'circle') {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(width * 0.5 - 0.14, width * 0.5 + 0.04, 64),
          borderMat,
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = -0.002;
        this.groundBorderGroup.add(ring);
      } else {
        const t = 0.12;
        const h = 0.014;
        const bars: [number, number, number, number][] = [
          [width + t * 2, t, 0, depth * 0.5 + t * 0.5],
          [width + t * 2, t, 0, -(depth * 0.5 + t * 0.5)],
          [t, depth, -(width * 0.5 + t * 0.5), 0],
          [t, depth, width * 0.5 + t * 0.5, 0],
        ];
        for (const [bw, bd, bx, bz] of bars) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(bw, h, bd), borderMat);
          m.position.set(bx, -0.003, bz);
          this.groundBorderGroup.add(m);
        }
      }
    }

    this.rebuildGrids(this.lastTheme.gridPrimary, this.lastTheme.gridSecondary);
  }

  private rebuildGrids(primaryHex: string, secondaryHex: string) {
    if (this.gridMajor) {
      this.gridGroup.remove(this.gridMajor);
      this.gridMajor.dispose();
    }
    if (this.gridMinor) {
      this.gridGroup.remove(this.gridMinor);
      this.gridMinor.dispose();
    }
    const maxSpan = Math.max(32, this.groundConfig.width + 6, this.groundConfig.depth + 6);
    const gridSize = Math.ceil(maxSpan / 4) * 4;

    this.gridMinor = new THREE.GridHelper(gridSize, gridSize * 2, secondaryHex, secondaryHex);
    this.gridMinor.position.y = 0.002;
    (this.gridMinor.material as THREE.Material).transparent = true;
    (this.gridMinor.material as THREE.Material).opacity = 0.45;

    this.gridMajor = new THREE.GridHelper(gridSize, Math.round(gridSize / 2), primaryHex, primaryHex);
    this.gridMajor.position.y = 0.004;
    (this.gridMajor.material as THREE.Material).transparent = true;
    (this.gridMajor.material as THREE.Material).opacity = 0.72;

    this.gridGroup.add(this.gridMinor, this.gridMajor);
  }

  applyTheme(theme: StudioScene3DTheme) {
    this.lastTheme = theme;
    this.scene.background = new THREE.Color(theme.background);
    this.scene.fog = new THREE.FogExp2(theme.fogColor, theme.fogDensity);
    this.scene.environmentIntensity = Math.max(theme.envIntensity, 1.05);
    if (!this.groundConfig.enabled || this.groundConfig.style === 'grid-only') {
      this.groundMat.color.set(theme.groundColor);
    }
    this.rebuildGrids(theme.gridPrimary, theme.gridSecondary);
  }

  setGridVisible(visible: boolean) {
    this.gridVisible = visible;
    this.gridGroup.visible = this.gridVisible;
  }

  setLabelsVisible(visible: boolean) {
    this.labelsVisible = visible;
    this.labelsGroup.visible = visible;
    for (const entry of this.entries.values()) {
      entry.label.visible = visible && entry.node.visible;
    }
  }

  setInteractive(interactive: boolean) {
    this.interactive = interactive;
    this.syncTransformAttachment();
    this.rebuildPortMarkers();
  }

  setCanvasLocked(locked: boolean) {
    this.canvasLocked = locked;
    if (locked && this.directDrag.active) {
      this.directDrag.active = false;
      this.directDrag.nodeId = null;
      this.orbit.enabled = true;
      this.clearAlignGuides();
      this.callbacks.onDragMove?.(null);
    }
    this.renderer.domElement.style.cursor = 'default';
    this.syncTransformAttachment();
    this.rebuildPortMarkers();
  }

  setTool(tool: TransformTool) {
    this.tool = tool;
    this.pendingPipeStart = null;
    this.syncTransformAttachment();
    this.rebuildPortMarkers();
  }

  setSnap(enabled: boolean, step = 0.25) {
    this.snapEnabled = enabled;
    this.snapStep = step;
    this.applySnapSettings();
  }

  private applySnapSettings() {
    this.transform.setTranslationSnap(this.snapEnabled ? this.snapStep : null);
    this.transform.setRotationSnap(this.snapEnabled ? THREE.MathUtils.degToRad(15) : null);
    this.transform.setScaleSnap(this.snapEnabled ? 0.1 : null);
  }

  setSelectedNode(nodeId: string | null) {
    this.selectedId = nodeId;
    if (this.selectionBox) {
      this.scene.remove(this.selectionBox);
      this.selectionBox.dispose();
      this.selectionBox = null;
    }
    for (const [id, entry] of this.entries) {
      entry.labelEl.dataset.selected = id === nodeId ? 'true' : 'false';
      this.refreshLabelVisual(entry);
      this.refreshNodeFx(entry);
    }
    if (nodeId) {
      const entry = this.entries.get(nodeId);
      if (entry && entry.node.visible) {
        this.selectionBox = new THREE.BoxHelper(entry.object, 0x38bdf8);
        this.scene.add(this.selectionBox);
      }
    }
    this.syncTransformAttachment();
  }

  private highlightedSection: string | null = null;

  private refreshLabelVisual(entry: NodeEntry) {
    const isSel = entry.node.id === this.selectedId;
    const inSec = Boolean(this.highlightedSection && entry.node.section === this.highlightedSection);
    const pointKeys = [
      ...entry.node.pointIds,
      ...(entry.node.customPoints?.map((c) => c.key) ?? []),
    ];
    const hasBad = pointKeys.some((pid) => this.telemetryMap[pid]?.quality === 'BAD');

    if (hasBad) {
      entry.labelEl.style.borderColor = 'rgba(239,68,68,0.92)';
      entry.labelEl.style.color = '#fecaca';
      entry.labelEl.style.background = 'rgba(127,29,29,0.88)';
    } else if (isSel || inSec) {
      entry.labelEl.style.borderColor = '#38bdf8';
      entry.labelEl.style.color = '#ffffff';
      entry.labelEl.style.background = 'rgba(2,132,199,0.88)';
    } else {
      entry.labelEl.style.borderColor = 'rgba(56,189,248,0.45)';
      entry.labelEl.style.color = '#e0f2fe';
      entry.labelEl.style.background = 'rgba(15,23,42,0.82)';
    }
  }

  highlightSection(section: string | null) {
    this.highlightedSection = section;
    const box = new THREE.Box3();
    let hitCount = 0;
    for (const entry of this.entries.values()) {
      this.refreshLabelVisual(entry);
      if (section && entry.node.section === section && entry.node.visible) {
        box.expandByObject(entry.object);
        hitCount++;
      }
    }
    if (section && hitCount > 0 && !box.isEmpty()) {
      const size = new THREE.Vector3();
      box.getSize(size);
      const minDistBase = Math.max(3.6, size.length() * 1.45) * 1.114;
      const pose = this.computeBoxPose(box, [0.65, 0.55, 0.72], minDistBase);
      this.flyTo(pose.position, pose.target);
    }
  }

  setOrbitLocked(locked: boolean) {
    this.orbit.enabled = !locked;
  }

  setSelectedPipe(pipeId: string | null) {
    this.selectedPipeId = pipeId;
    for (const bp of this.builtPipes.values()) {
      setPipeSelectedHighlight(bp, bp.id === pipeId);
    }
  }

  setTelemetryMap(map: Record<string, PointValue>) {
    this.telemetryMap = map;
    for (const entry of this.entries.values()) {
      this.refreshLabelVisual(entry);
      this.refreshNodeFx(entry);
    }
  }

  private syncTransformAttachment() {
    if (
      !this.interactive ||
      this.canvasLocked ||
      this.tool === 'select' ||
      this.tool === 'pipe' ||
      !this.selectedId
    ) {
      this.transform.detach();
      this.transformHelper.visible = false;
      return;
    }
    const entry = this.entries.get(this.selectedId);
    if (!entry || entry.node.locked || !entry.node.visible) {
      this.transform.detach();
      this.transformHelper.visible = false;
      return;
    }
    const mode = this.tool === 'move' ? 'translate' : this.tool === 'rotate' ? 'rotate' : 'scale';
    this.transform.setMode(mode);
    this.transform.attach(entry.object);
    this.transformHelper.visible = true;
  }

  syncNodes(nodes: SceneNode[]) {
    const incomingIds = new Set(nodes.map((n) => n.id));
    for (const [id, entry] of this.entries) {
      if (!incomingIds.has(id)) {
        if (this.transform.object === entry.object) this.transform.detach();
        this.nodesGroup.remove(entry.object);
        this.labelsGroup.remove(entry.label);
        if (entry.nodeFlow) disposeNodePipeFlow(entry.nodeFlow);
        entry.rig?.dispose?.();
        this.disposeNodeFx(entry.fx);
        disposeAssetObject(entry.object);
        this.entries.delete(id);
      }
    }

    for (const node of nodes) {
      const sourceKey = getAssetSourceKey(node.kind, node.customGlbId, node.customGlbUrl);
      const scaleTag =
        node.kind === 'FLOOR_SLAB' || node.kind === 'BASE_PAD'
          ? `${Math.round(node.scale[0] * 2)}:${Math.round(node.scale[2] * 2)}`
          : '';
      const textSig = node.kind === 'TEXT' ? `${node.tag}|${node.section}` : '';
      const pipeFlowSig =
        node.kind === 'PIPE' || node.kind === 'PIPE_ELBOW' || node.kind === 'SIGHT_GLASS'
          ? JSON.stringify(node.pipeFlow ?? null)
          : '';
      const sig = `${node.kind}|${node.customGlbId ?? ''}|${node.customGlbUrl ?? ''}|${node.color ?? ''}|${node.floorStyle ?? ''}|${scaleTag}|${textSig}|${pipeFlowSig}|${node.labelText ?? ''}|${sourceKey}`;
      const existing = this.entries.get(node.id);
      if (existing && existing.sig === sig) {
        existing.node = node;
        existing.object.position.set(...node.position);
        existing.object.rotation.set(...node.rotation);
        existing.object.scale.set(...node.scale);
        existing.object.visible = node.visible;
        existing.labelEl.textContent = node.tag;
        existing.label.visible = this.labelsVisible && node.visible;
        this.positionLabel(existing.label, existing.object);
        this.syncFxAnchorTransform(existing);
        this.refreshNodeFx(existing);
        continue;
      }

      if (existing) {
        if (this.transform.object === existing.object) this.transform.detach();
        this.nodesGroup.remove(existing.object);
        this.labelsGroup.remove(existing.label);
        if (existing.nodeFlow) disposeNodePipeFlow(existing.nodeFlow);
        existing.rig?.dispose?.();
        this.disposeNodeFx(existing.fx);
        disposeAssetObject(existing.object);
      }

      const object = instantiateAssetObject(node.kind, {
        nodeId: node.id,
        tag: node.tag,
        labelText: node.labelText ?? node.tag,
        section: node.section,
        customGlbId: node.customGlbId,
        customGlbUrl: node.customGlbUrl,
        colorHex: node.color,
        floorStyle: node.floorStyle,
        scale: node.scale,
      });
      object.position.set(...node.position);
      object.rotation.set(...node.rotation);
      object.scale.set(...node.scale);
      object.visible = node.visible;
      this.nodesGroup.add(object);

      let rig: TurbojetRig | null = null;
      if (node.kind === 'TURBOJET') {
        const mapping = getTurbojetMapping();
        if (mapping) rig = attachTurbojetRig(object, mapping);
      }

      const nodeFlow = attachNodePipeFlow(object, node);

      const labelEl = document.createElement('div');
      labelEl.textContent = node.tag;
      labelEl.style.cssText = [
        'pointer-events:auto',
        'cursor:pointer',
        'padding:2px 7px',
        'border-radius:999px',
        'font-family:"JetBrains Mono",Consolas,monospace',
        'font-size:10px',
        'font-weight:600',
        'letter-spacing:0.4px',
        'color:#e0f2fe',
        'background:rgba(15,23,42,0.82)',
        'border:1px solid rgba(56,189,248,0.45)',
        'box-shadow:0 2px 8px rgba(0,0,0,0.35)',
        'user-select:none',
        'white-space:nowrap',
      ].join(';');
      labelEl.dataset.selected = node.id === this.selectedId ? 'true' : 'false';
      labelEl.onclick = (ev) => {
        ev.stopPropagation();
        this.callbacks.onSelectNode(node.id, null);
      };

      const label = new CSS2DObject(labelEl);
      label.visible = this.labelsVisible && node.visible;
      this.labelsGroup.add(label);
      this.positionLabel(label, object);

      const fx = this.createNodeFxBundle(object);

      const nextEntry: NodeEntry = {
        node,
        sig,
        object,
        label,
        labelEl,
        nodeFlow,
        rig,
        fx,
      };
      this.entries.set(node.id, nextEntry);
      this.syncFxAnchorTransform(nextEntry);
      this.refreshNodeFx(nextEntry);
    }

    if (this.selectionBox && this.selectedId) {
      const sel = this.entries.get(this.selectedId);
      if (sel) this.selectionBox.setFromObject(sel.object);
    }
    this.syncTransformAttachment();
    this.refreshAllPipes();
    this.rebuildPortMarkers();
  }

  syncPipes(pipes: PipeEdge[]) {
    this.pipeList = pipes;
    this.refreshAllPipes();
  }

  private refreshAllPipes() {
    for (const bp of this.builtPipes.values()) {
      this.pipesGroup.remove(bp.group);
      disposeBuiltPipe(bp);
    }
    this.builtPipes.clear();

    for (const edge of this.pipeList) {
      const from = this.entries.get(edge.fromNodeId);
      const to = this.entries.get(edge.toNodeId);
      if (!from || !to || !from.node.visible || !to.node.visible) continue;
      const bp = buildPipeMesh(edge, from.object, to.object);
      if (!bp) continue;
      setPipeSelectedHighlight(bp, bp.id === this.selectedPipeId);
      this.pipesGroup.add(bp.group);
      this.builtPipes.set(edge.id, bp);
    }
  }

  private rebuildPortMarkers() {
    while (this.portsOverlayGroup.children.length > 0) {
      const child = this.portsOverlayGroup.children[0] as THREE.Mesh;
      this.portsOverlayGroup.remove(child);
      child.geometry?.dispose();
      (child.material as THREE.Material)?.dispose();
    }
    this.pendingPipeStart = null;
    if (this.tool !== 'pipe' || !this.interactive || this.canvasLocked) return;

    for (const [nodeId, entry] of this.entries) {
      if (!entry.node.visible) continue;
      const ports = extractObjectPorts(entry.object);
      for (const p of ports) {
        const resolved = resolvePortWorld(entry.object, p.id);
        if (!resolved) continue;
        const marker = new THREE.Mesh(
          new THREE.SphereGeometry(0.075, 14, 12),
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0ea5e9,
            emissiveIntensity: 0.85,
            roughness: 0.2,
          }),
        );
        marker.position.copy(resolved.pos);
        marker.userData.portPick = { nodeId, portId: p.id };
        this.portsOverlayGroup.add(marker);
      }
    }
  }

  async exportPlantGlb(filename: string): Promise<void> {
    const exportGroup = new THREE.Group();
    exportGroup.name = 'plant-station-export';
    const nodesClone = this.nodesGroup.clone(true);
    const pipesClone = this.pipesGroup.clone(true);
    exportGroup.add(nodesClone, pipesClone);
    try {
      await exportGroupToGlb(exportGroup, filename);
    } finally {
      disposeAssetObject(nodesClone);
      pipesClone.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }
  }

  private createNodeFxBundle(object: THREE.Object3D): NodeFxBundle {
    const anchor = new THREE.Group();
    this.fxGroup.add(anchor);
    const wear = attachIndustrialWearModifier(object);
    return {
      anchor,
      pulseRing: createGroundPulseRing(),
      hexFence: createHexFenceBarrier(),
      wear,
      plume: createVolumetricLeakPlume(),
      arc: createElectricalArcFx(),
      footprintR: 0.9,
      height: 1.5,
    };
  }

  private syncFxAnchorTransform(entry: NodeEntry) {
    entry.object.updateMatrixWorld(true);
    entry.fx.wear.syncTransform();
    const box = new THREE.Box3().setFromObject(entry.object);
    if (box.isEmpty()) {
      entry.fx.anchor.position.set(entry.object.position.x, 0.015, entry.object.position.z);
      entry.fx.footprintR = 0.85;
      entry.fx.height = 1.4;
      return;
    }
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    entry.fx.anchor.position.set(center.x, Math.max(0.015, box.min.y + 0.015), center.z);
    entry.fx.footprintR = Math.max(0.65, Math.hypot(size.x, size.z) * 0.56);
    entry.fx.height = Math.max(1.0, size.y * 1.15);
  }

  private refreshNodeFx(entry: NodeEntry) {
    const { node, fx } = entry;
    fx.anchor.visible = node.visible;
    if (!node.visible) return;

    const vfx = node.visualFx;
    fx.wear.setState(vfx?.wearLevel ?? 0, vfx?.heatLevel ?? 0);

    const pointKeys = [...node.pointIds, ...(node.customPoints?.map((c) => c.key) ?? [])];
    const hasBad = pointKeys.some((pid) => this.telemetryMap[pid]?.quality === 'BAD');
    const isSel = node.id === this.selectedId;
    const isFloor = node.kind === 'FLOOR_SLAB' || node.kind === 'BASE_PAD';

    // 1. 地面脉冲光环（告警红橙脉冲 / 选中青蓝科技环）
    const showAlertRing = !isFloor && (hasBad || Boolean(vfx?.alertFence) || Boolean(vfx?.leakActive));
    const showSelectRing = !isFloor && isSel;
    if (showAlertRing || showSelectRing) {
      if (!fx.pulseRing.mesh.parent) fx.anchor.add(fx.pulseRing.mesh);
      fx.pulseRing.mesh.visible = true;
      fx.pulseRing.setState(
        fx.footprintR * (showAlertRing ? 1.38 : 1.22),
        showAlertRing ? 0xef4444 : 0x38bdf8,
        showAlertRing,
      );
    } else {
      fx.pulseRing.mesh.visible = false;
    }

    // 2. 六边形安全电子围栏
    const showFence = !isFloor && (hasBad || Boolean(vfx?.alertFence));
    if (showFence) {
      if (!fx.hexFence.mesh.parent) fx.anchor.add(fx.hexFence.mesh);
      fx.hexFence.mesh.visible = true;
      fx.hexFence.setDimensions(
        fx.footprintR * 1.16,
        fx.height * 1.12,
        hasBad ? 0xef4444 : 0xf59e0b,
      );
    } else {
      fx.hexFence.mesh.visible = false;
    }

    // 3. 气体/蒸汽泄漏体积烟羽 + 共享阵风场
    const isGasKind =
      node.kind === 'GAS_DETECTOR' ||
      node.kind === 'TANK' ||
      node.kind === 'HENG_GUANG_SKID' ||
      node.kind === 'FS';
    const isSteamKind = node.kind === 'HEAT_EXCHANGER' || node.kind === 'DOSING_TANK';
    const showLeak = Boolean(vfx?.leakActive) || (hasBad && (isGasKind || isSteamKind));
    if (showLeak) {
      if (!fx.plume.mesh.parent) fx.anchor.add(fx.plume.mesh);
      fx.plume.setConfig({
        active: true,
        windAngleDeg: vfx?.windAngleDeg ?? 35,
        colorHex: isSteamKind ? 0xe0f2fe : 0xfde68a,
        scaleXZ: Math.max(1.4, fx.footprintR * 1.9),
        height: Math.max(1.8, fx.height * 1.45),
        originY: Math.max(0.25, fx.height * 0.52),
      });
    } else {
      fx.plume.mesh.visible = false;
    }

    // 4. 高压电弧/电晕告警 & 工艺焊接火花
    const isHVKind =
      node.kind === 'TRANSFORMER' || node.kind === 'PCS' || node.kind === 'DIST_ROOM';
    const showWeld = node.kind === 'ROBOT_STATION' && (hasBad || (vfx?.heatLevel ?? 0) > 0.25);
    const showCorona = isHVKind && hasBad;
    if (showWeld || showCorona) {
      if (!fx.arc.group.parent) fx.anchor.add(fx.arc.group);
      fx.arc.setState(
        true,
        showWeld ? 'weld' : 'corona',
        Math.max(0.65, fx.footprintR * 0.9),
        fx.height * (showWeld ? 0.55 : 0.78),
      );
    } else {
      fx.arc.group.visible = false;
    }
  }

  private disposeNodeFx(fx: NodeFxBundle) {
    this.fxGroup.remove(fx.anchor);
    fx.pulseRing.dispose();
    fx.hexFence.dispose();
    fx.plume.dispose();
    fx.arc.dispose();
  }

  private positionLabel(label: CSS2DObject, obj: THREE.Object3D) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) {
      label.position.set(obj.position.x, obj.position.y + 0.8, obj.position.z);
    } else {
      const center = new THREE.Vector3();
      box.getCenter(center);
      label.position.set(center.x, box.max.y + 0.22, center.z);
    }
  }

  /** 将屏幕坐标投影到 y = planeY 水平面，返回吸附后世界坐标 */
  projectClientToGround(clientX: number, clientY: number, planeY = 0): Vec3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.groundPlane.constant = -planeY;
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.hitVec)) return null;
    const snap = (v: number) =>
      this.snapEnabled ? Math.round(v / this.snapStep) * this.snapStep : Number(v.toFixed(2));
    return [snap(this.hitVec.x), planeY, snap(this.hitVec.z)];
  }

  updateDragGhost(clientX: number, clientY: number, kind: CatalogKind | null) {
    if (!kind) {
      this.clearDragGhost();
      return;
    }
    const item = getCatalogItem(kind);
    const placeY = item?.placeY ?? 0;
    const pt = this.projectClientToGround(clientX, clientY, placeY);
    if (!pt) {
      if (this.ghostRoot) this.ghostRoot.visible = false;
      if (this.ghostRing) this.ghostRing.visible = false;
      return;
    }
    if (this.ghostKind !== kind || !this.ghostRoot) {
      this.clearDragGhost();
      this.ghostKind = kind;
      const preview = instantiateAssetObject(kind, { nodeId: '__ghost__', tag: 'GHOST' });
      preview.traverse((c) => {
        c.userData.pickable = false;
        if (c instanceof THREE.Mesh) {
          c.castShadow = false;
          c.receiveShadow = false;
          c.material = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.42,
            emissive: 0x0284c7,
            emissiveIntensity: 0.45,
          });
        }
      });
      this.ghostRoot = new THREE.Group();
      this.ghostRoot.add(preview);
      this.scene.add(this.ghostRoot);

      const box = new THREE.Box3().setFromObject(preview);
      const size = new THREE.Vector3();
      box.getSize(size);
      const rx = Math.max(0.4, size.x * 0.55);
      const rz = Math.max(0.4, size.z * 0.55);
      const pts = [
        new THREE.Vector3(-rx, 0.02, -rz),
        new THREE.Vector3(rx, 0.02, -rz),
        new THREE.Vector3(rx, 0.02, rz),
        new THREE.Vector3(-rx, 0.02, rz),
      ];
      this.ghostRing = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x38bdf8 }),
      );
      this.scene.add(this.ghostRing);
    }
    this.ghostRoot.visible = true;
    this.ghostRoot.position.set(pt[0], pt[1], pt[2]);
    if (this.ghostRing) {
      this.ghostRing.visible = true;
      this.ghostRing.position.set(pt[0], 0.01, pt[2]);
    }
  }

  clearDragGhost() {
    if (this.ghostRoot) {
      this.scene.remove(this.ghostRoot);
      disposeAssetObject(this.ghostRoot);
      this.ghostRoot = null;
    }
    if (this.ghostRing) {
      this.scene.remove(this.ghostRing);
      this.ghostRing.geometry.dispose();
      (this.ghostRing.material as THREE.Material).dispose();
      this.ghostRing = null;
    }
    this.ghostKind = null;
  }

  flyTo(position: Vec3, target: Vec3) {
    this.flyTargetPos = new THREE.Vector3(...position);
    this.flyTargetLook = new THREE.Vector3(...target);
  }

  getCameraPose(): { position: Vec3; target: Vec3 } {
    const p = this.camera.position;
    const t = this.orbit.target;
    return {
      position: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))],
      target: [Number(t.x.toFixed(2)), Number(t.y.toFixed(2)), Number(t.z.toFixed(2))],
    };
  }

  captureThumbnailDataUrl(maxWidth = 480): string | undefined {
    if (this.disposed) return undefined;
    try {
      this.renderer.render(this.scene, this.camera);
      const src = this.renderer.domElement;
      if (!src.width || !src.height) return undefined;
      const scale = Math.min(1, maxWidth / src.width);
      const w = Math.max(160, Math.round(src.width * scale));
      const h = Math.max(90, Math.round(src.height * scale));
      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const ctx = offscreen.getContext('2d');
      if (!ctx) return undefined;
      ctx.drawImage(src, 0, 0, w, h);
      return offscreen.toDataURL('image/jpeg', 0.8);
    } catch {
      return undefined;
    }
  }

  /**
   * 更新左右浮层面板占位宽度（像素）。
   * 仅用于后续相机预设/聚焦构图时避让面板遮挡，不立即改动投影矩阵或相机位姿，
   * 确保收起/展开面板时 3D 画面纹丝不动、零跳动。
   */
  setSafeInsets(left: number, right: number) {
    this.safeInsets = {
      left: Math.max(0, left),
      right: Math.max(0, right),
    };
  }

  private getViewportSafeMetrics() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    const aspect = w / h;
    const left = Math.min(this.safeInsets.left, w * 0.42);
    const right = Math.min(this.safeInsets.right, w * 0.42);
    const safeW = Math.max(120, w - left - right);
    const safeRatio = safeW / w;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const shiftNdc = (right - left) / w;
    return { w, h, aspect, safeRatio, tanHalfFov, shiftNdc };
  }

  private applyLateralSafeOffset(
    eyePos: THREE.Vector3,
    lookTarget: THREE.Vector3,
    shiftNdc: number,
    tanHalfFov: number,
    aspect: number,
  ): { position: Vec3; target: Vec3 } {
    const viewDir = lookTarget.clone().sub(eyePos);
    const eyeDist = Math.max(0.001, viewDir.length());
    viewDir.divideScalar(eyeDist);
    const rightVec = new THREE.Vector3().crossVectors(viewDir, new THREE.Vector3(0, 1, 0));
    if (rightVec.lengthSq() < 1e-6) {
      rightVec.set(1, 0, 0);
    } else {
      rightVec.normalize();
    }
    const halfWorldW = eyeDist * tanHalfFov * aspect;
    const shiftWorld = shiftNdc * halfWorldW;
    const finalPos = eyePos.clone().addScaledVector(rightVec, shiftWorld);
    const finalLook = lookTarget.clone().addScaledVector(rightVec, shiftWorld);
    return {
      position: [finalPos.x, finalPos.y, finalPos.z],
      target: [finalLook.x, finalLook.y, finalLook.z],
    };
  }

  private computePresetPose(
    basePos: THREE.Vector3,
    baseLook: THREE.Vector3,
  ): { position: Vec3; target: Vec3 } {
    const { aspect, safeRatio, tanHalfFov, shiftNdc } = this.getViewportSafeMetrics();
    const eyeOffset = basePos.clone().sub(baseLook);
    const effectiveAspect = aspect * safeRatio;
    if (effectiveAspect < 0.95) {
      const scale = Math.min(1.65, 0.95 / Math.max(0.45, effectiveAspect));
      eyeOffset.multiplyScalar(scale);
    }
    const eyePos = baseLook.clone().add(eyeOffset);
    return this.applyLateralSafeOffset(eyePos, baseLook, shiftNdc, tanHalfFov, aspect);
  }

  private computeBoxPose(
    box: THREE.Box3,
    rawDir: [number, number, number],
    minDistBase: number,
  ): { position: Vec3; target: Vec3 } {
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    const eyeOffsetDir = new THREE.Vector3(...rawDir).normalize();
    const viewDir = eyeOffsetDir.clone().negate();
    const rightVec = new THREE.Vector3().crossVectors(viewDir, new THREE.Vector3(0, 1, 0));
    if (rightVec.lengthSq() < 1e-6) {
      rightVec.set(1, 0, 0);
    } else {
      rightVec.normalize();
    }
    const upVec = new THREE.Vector3().crossVectors(rightVec, viewDir).normalize();

    const projHalfW =
      0.5 * (Math.abs(rightVec.x) * size.x + Math.abs(rightVec.y) * size.y + Math.abs(rightVec.z) * size.z);
    const projHalfH =
      0.5 * (Math.abs(upVec.x) * size.x + Math.abs(upVec.y) * size.y + Math.abs(upVec.z) * size.z);

    const { aspect, safeRatio, tanHalfFov, shiftNdc } = this.getViewportSafeMetrics();
    const distV = projHalfH / Math.max(0.01, tanHalfFov * 0.62);
    const distH = projHalfW / Math.max(0.01, tanHalfFov * aspect * safeRatio * 0.68);
    const eyeDist = Math.max(minDistBase, distV, distH);

    const eyePos = center.clone().addScaledVector(eyeOffsetDir, eyeDist);
    return this.applyLateralSafeOffset(eyePos, center, shiftNdc, tanHalfFov, aspect);
  }

  applyCameraPreset(view: CameraPresetView) {
    if (view === 'iso') {
      const pose = this.computePresetPose(
        new THREE.Vector3(7.5, 6.8, 8.5),
        new THREE.Vector3(0.5, 0.5, 0),
      );
      this.flyTo(pose.position, pose.target);
      return;
    }
    if (view === 'top') {
      const pose = this.computePresetPose(
        new THREE.Vector3(0.5, 13.5, 0.01),
        new THREE.Vector3(0.5, 0, 0),
      );
      this.flyTo(pose.position, pose.target);
      return;
    }
    if (view === 'front') {
      const pose = this.computePresetPose(
        new THREE.Vector3(0.5, 2.8, 10.5),
        new THREE.Vector3(0.5, 0.8, 0),
      );
      this.flyTo(pose.position, pose.target);
      return;
    }
    if (view === 'focus') {
      const entry = this.selectedId ? this.entries.get(this.selectedId) : null;
      if (!entry) {
        const pose = this.computePresetPose(
          new THREE.Vector3(7.5, 6.8, 8.5),
          new THREE.Vector3(0.5, 0.5, 0),
        );
        this.flyTo(pose.position, pose.target);
        return;
      }
      const box = new THREE.Box3().setFromObject(entry.object);
      const size = new THREE.Vector3();
      box.getSize(size);
      const minDistBase = Math.max(2.4, size.length() * 1.75) * 1.21;
      const pose = this.computeBoxPose(box, [0.72, 0.58, 0.78], minDistBase);
      this.flyTo(pose.position, pose.target);
    }
  }

  getTurbojetRig(nodeId: string): TurbojetRig | null {
    return this.entries.get(nodeId)?.rig ?? null;
  }

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    if (w === this.lastViewportW && h === this.lastViewportH) return;
    this.lastViewportW = w;
    this.lastViewportH = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.css2d.setSize(w, h);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.flyTargetPos && this.flyTargetLook) {
      const k = 1 - Math.exp(-6.5 * dt);
      this.camera.position.lerp(this.flyTargetPos, k);
      this.orbit.target.lerp(this.flyTargetLook, k);
      if (
        this.camera.position.distanceTo(this.flyTargetPos) < 0.04 &&
        this.orbit.target.distanceTo(this.flyTargetLook) < 0.04
      ) {
        this.camera.position.copy(this.flyTargetPos);
        this.orbit.target.copy(this.flyTargetLook);
        this.flyTargetPos = null;
        this.flyTargetLook = null;
      }
    }

    this.orbit.update();

    this.fxElapsed += dt;
    for (const entry of this.entries.values()) {
      if (entry.rig) entry.rig.tick(dt);
      if (entry.nodeFlow) tickNodePipeFlow(entry.nodeFlow, dt, this.telemetryMap);
      if (this.transform.dragging && this.transform.object === entry.object) {
        this.positionLabel(entry.label, entry.object);
        this.syncFxAnchorTransform(entry);
      }
      if (entry.fx.anchor.visible) {
        if (entry.fx.pulseRing.mesh.visible) entry.fx.pulseRing.update(this.fxElapsed);
        if (entry.fx.hexFence.mesh.visible) entry.fx.hexFence.update(this.fxElapsed);
        if (entry.fx.plume.mesh.visible) entry.fx.plume.update(this.fxElapsed);
        if (entry.fx.arc.group.visible) entry.fx.arc.update(this.fxElapsed);
      }
    }

    for (const bp of this.builtPipes.values()) {
      tickBuiltPipeFlow(bp, dt, this.telemetryMap);
    }

    if (!this.contextLost) {
      this.renderer.render(this.scene, this.camera);
      this.css2d.render(this.scene, this.camera);
      if (this.perfMonitoring) {
        this.perfFrames += 1;
        const elapsed = now - this.perfLastSampleTime;
        if (elapsed >= 500) {
          this.callbacks.onPerfSample?.({
            fps: Math.max(1, Math.round((this.perfFrames * 1000) / elapsed)),
            calls: this.renderer.info.render.calls,
            triangles: this.renderer.info.render.triangles,
          });
          this.perfFrames = 0;
          this.perfLastSampleTime = now;
        }
      }
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  applyRenderSettings(cfg: RenderQualitySettings) {
    if (this.disposed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, Math.max(0.5, cfg.maxDpr));
    this.renderer.setPixelRatio(dpr);
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h);
    this.renderer.toneMappingExposure = Math.max(0.5, Math.min(2.0, cfg.exposure));
    this.renderer.shadowMap.enabled = cfg.shadowsEnabled;
    this.keyLight.castShadow = cfg.shadowsEnabled;
    this.renderer.shadowMap.needsUpdate = true;
  }

  setPerfMonitoring(enabled: boolean) {
    this.perfMonitoring = enabled;
    this.perfFrames = 0;
    this.perfLastSampleTime = performance.now();
    if (!enabled) {
      this.callbacks.onPerfSample?.(null);
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onWebGLContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onWebGLContextRestored);
    this.clearAlignGuides();
    this.clearPortSnapVisuals();
    this.clearDragGhost();
    if (this.selectionBox) this.selectionBox.dispose();
    this.transform.dispose();
    this.orbit.dispose();
    this.clearGroundBorder();
    this.gridMajor?.dispose();
    this.gridMinor?.dispose();
    this.groundMesh.geometry.dispose();
    this.groundMat.dispose();
    for (const bp of this.builtPipes.values()) {
      disposeBuiltPipe(bp);
    }
    this.builtPipes.clear();
    for (const entry of this.entries.values()) {
      if (entry.nodeFlow) disposeNodePipeFlow(entry.nodeFlow);
      entry.rig?.dispose?.();
      this.disposeNodeFx(entry.fx);
      disposeAssetObject(entry.object);
    }
    this.entries.clear();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.host) {
      this.host.removeChild(this.renderer.domElement);
    }
    if (this.css2d.domElement.parentElement === this.host) {
      this.host.removeChild(this.css2d.domElement);
    }
  }
}
