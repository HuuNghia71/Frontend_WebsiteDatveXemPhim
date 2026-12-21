import * as THREE from 'three';
import { CSS3DObject, CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { SuatChieuSeatItem } from '../../../core/models/suat-chieu.model';

export interface Auditorium3DConfig {
  soHang: number;
  soCot: number;
  seats: SuatChieuSeatItem[];
  movieTitle: string;
  roomName: string;
  screenImageUrl: string | null;
}

export interface OpticalTelemetry3D {
  distanceMeters: number;
  distanceLabel: string;
  fovDeg: number;
  fovLabel: string;
  verticalTiltDeg: number;
  verticalTiltLabel: string;
  offsetMeters: number;
  offsetLabel: string;
  offsetDirLabel: string;
  screenSizeLabel: string;
  qualityScore: number;
  qualityLabel: string;
}

/**
 * Physically-scaled 3D Cinema Auditorium Simulator powered by Three.js.
 * Coordinate convention (1 unit = 1 meter):
 *  - Screen sits at z = 0.18, centered on X = 0.
 *  - Seating rows extend along +Z (Row A at z = 4.6m, +1.18m per row).
 *  - Stadium risers climb along +Y (+0.42m per row).
 */
export class AuditoriumScene3D {
  // Real-world cinema architectural dimensions (meters)
  private readonly seatPitchX = 0.68;
  private readonly rowPitchZ = 1.18;
  private readonly rowRiseY = 0.42;
  private readonly frontRowZ = 4.6;
  private readonly eyeHeightAboveFloor = 1.18;
  private readonly screenZ = 0.18;

  private soHang = 8;
  private soCot = 12;
  private roomWidth = 12;
  private roomDepth = 16;
  private roomHeight = 8.4;
  private screenWidth = 10;
  private screenHeight = 5;
  private screenCenterY = 3.85;

  private readonly container: HTMLElement;
  private readonly cssRenderer: CSS3DRenderer;
  private readonly cssScene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly resizeObserver: ResizeObserver;

  // Instanced 3D seat meshes (reduces ~600-900 draw calls down to 5 draw calls!)
  private seatList: SuatChieuSeatItem[] = [];
  private seatInstanceByGheId = new Map<
    number,
    {
      index: number;
      isCouple: boolean;
      baseHeadColor: number;
      x: number;
      floorY: number;
      z: number;
      legMatrix: THREE.Matrix4;
      lArmMatrix: THREE.Matrix4;
      rArmMatrix: THREE.Matrix4;
      cushionMatrix: THREE.Matrix4;
      backMatrix: THREE.Matrix4;
      headMatrix: THREE.Matrix4;
    }
  >();
  private legsInstanced: THREE.InstancedMesh | null = null;
  private armsInstanced: THREE.InstancedMesh | null = null;
  private cushionsInstanced: THREE.InstancedMesh | null = null;
  private backsInstanced: THREE.InstancedMesh | null = null;
  private headsInstanced: THREE.InstancedMesh | null = null;
  private highlightCapsGroup: THREE.Group | null = null;
  private highlightCapGeo: THREE.BoxGeometry | null = null;
  private highlightSelectedMat: THREE.MeshBasicMaterial | null = null;
  private highlightOverviewMat: THREE.MeshBasicMaterial | null = null;
  private hiddenSeatGheId: number | null = null;
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly tmpColor = new THREE.Color();

  private screenMesh: THREE.Mesh | null = null;
  private screenMaterial: THREE.MeshBasicMaterial | null = null;
  private screenCutoutMaterial: THREE.MeshBasicMaterial | null = null;
  private screenTexture: THREE.Texture | null = null;
  private trailerCssObject: CSS3DObject | null = null;
  private trailerIframeEl: HTMLIFrameElement | null = null;
  private currentTrailerVideoId: string | null = null;
  private currentTrailerMuted = true;
  private trailerMountTimer: ReturnType<typeof setTimeout> | null = null;
  private trailerRevealTimer: ReturnType<typeof setTimeout> | null = null;
  private isTrailerBooting = false;
  private cssDirty = true;
  private lastCssRenderTime = 0;
  private readonly lastCssCamPos = new THREE.Vector3(NaN, NaN, NaN);
  private readonly lastCssLookTarget = new THREE.Vector3(NaN, NaN, NaN);
  private lastCssFov = -1;
  private activeSeatId: number | null = null;
  private selectedIds = new Set<number>();
  private isOverview = false;

  // Smooth camera flight & mouse-follow look state (deltaTime-based, zero per-frame allocations)
  private currentCamPos = new THREE.Vector3(0, 3.6, 10.5);
  private targetCamPos = new THREE.Vector3(0, 3.6, 10.5);
  private currentLookTarget = new THREE.Vector3(0, 3.85, 0.18);
  private targetLookBase = new THREE.Vector3(0, 3.85, 0.18);
  private readonly tmpToScreen = new THREE.Vector3();
  private readonly tmpLookDir = new THREE.Vector3();
  private readonly tmpFinalTarget = new THREE.Vector3();
  private currentFov = 62;
  private targetFov = 62;
  private lastFrameTime = 0;

  private targetMouseX = 0; // -1..1
  private targetMouseY = 0; // -1..1
  private currentMouseX = 0;
  private currentMouseY = 0;

  private hasInitializedCamera = false;
  private rafId: number | null = null;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = null; // Transparent so NoBlending screen cutout reveals live 3D YouTube trailer behind WebGL
    this.scene.fog = new THREE.FogExp2(0x07090d, 0.018);

    this.cssScene = new THREE.Scene();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 80);

    // Layer 1 (behind WebGL): CSS3DRenderer for projecting real YouTube trailer directly onto the 3D screen
    this.cssRenderer = new CSS3DRenderer();
    this.cssRenderer.setSize(width, height);
    this.cssRenderer.domElement.style.position = 'absolute';
    this.cssRenderer.domElement.style.inset = '0';
    this.cssRenderer.domElement.style.zIndex = '1';
    this.cssRenderer.domElement.style.pointerEvents = 'none';
    this.cssRenderer.domElement.style.overflow = 'hidden';

    // Layer 2 (above CSS3D): WebGLRenderer with alpha cutout on the screen plane so 3D seats naturally occlude video
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.inset = '0';
    this.renderer.domElement.style.zIndex = '2';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.pointerEvents = 'none';

    container.appendChild(this.cssRenderer.domElement);
    container.appendChild(this.renderer.domElement);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  buildAuditorium(config: Auditorium3DConfig): void {
    this.clearScene();

    this.soHang = Math.max(3, config.soHang || 8);
    this.soCot = Math.max(4, config.soCot || 12);
    this.seatList = config.seats;

    const seatingWidth = this.soCot * this.seatPitchX;
    this.roomWidth = Math.max(10.6, seatingWidth + 3.4);
    const backRowZ = this.frontRowZ + (this.soHang - 1) * this.rowPitchZ;
    this.roomDepth = backRowZ + 3.2;
    const backStepY = (this.soHang - 1) * this.rowRiseY;
    this.roomHeight = Math.max(7.6, backStepY + 4.3);

    // Cinema screen scales realistically to auditorium width
    this.screenWidth = Math.min(this.roomWidth - 1.5, Math.max(8.6, seatingWidth * 1.08));
    this.screenHeight = Number((this.screenWidth / 2.02).toFixed(2));
    const screenBottomY = 1.35;
    this.screenCenterY = screenBottomY + this.screenHeight / 2;

    this.buildLighting();
    this.buildRoomShell();
    this.buildCinemaScreen(config.movieTitle, config.roomName, config.screenImageUrl);
    this.buildSteppedFloorAndAisleLights(config.seats);
    this.buildSeats3D(config.seats);
  }

  setSelectedSeats(selectedSeatIds: number[]): void {
    this.selectedIds = new Set(selectedSeatIds);
    this.refreshSeatHighlights();
  }

  /**
   * Projects a live YouTube trailer directly onto the 3D cinema screen plane (in exact 3D perspective),
   * or switches back to the movie's backdrop image when videoId is null.
   * Uses staggered mount + backdrop-until-ready + youtube-nocookie + throttled CSS3D updates
   * so starting playback NEVER freezes the 3D scene.
   */
  setScreenTrailer(youtubeVideoId: string | null, muted: boolean, deferMountMs = 0): void {
    if (!this.screenMesh || !this.screenMaterial || !this.screenCutoutMaterial) return;

    if (this.trailerMountTimer) {
      clearTimeout(this.trailerMountTimer);
      this.trailerMountTimer = null;
    }

    if (!youtubeVideoId) {
      this.clearTrailerCssObject();
      this.screenMesh.material = this.screenMaterial;
      return;
    }

    // Same video already mounted: toggle mute instantly via YouTube postMessage (zero reload!)
    if (
      this.trailerIframeEl &&
      this.trailerCssObject &&
      this.currentTrailerVideoId === youtubeVideoId
    ) {
      if (this.currentTrailerMuted !== muted) {
        this.currentTrailerMuted = muted;
        this.postYoutubeCommand(muted ? 'mute' : 'unMute');
        if (!muted) {
          this.postYoutubeCommand('playVideo');
        }
      }
      if (!this.isTrailerBooting) {
        this.screenMesh.material = this.screenCutoutMaterial;
      }
      return;
    }

    // Defer initial iframe creation slightly so WebGL finishes compiling shaders & draws first smooth frames
    if (deferMountMs > 0) {
      this.screenMesh.material = this.screenMaterial;
      this.trailerMountTimer = setTimeout(() => {
        this.trailerMountTimer = null;
        if (!this.disposed) {
          this.setScreenTrailer(youtubeVideoId, muted, 0);
        }
      }, deferMountMs);
      return;
    }

    const embedUrl = `https://www.youtube-nocookie.com/embed/${youtubeVideoId}?autoplay=1&mute=${muted ? 1 : 0}&enablejsapi=1&controls=0&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3&loop=1&playlist=${youtubeVideoId}`;

    if (this.trailerRevealTimer) {
      clearTimeout(this.trailerRevealTimer);
      this.trailerRevealTimer = null;
    }

    // Switch screen to transparent cutout immediately so trailer shows right away (no poster wait)
    this.isTrailerBooting = false;
    this.screenMesh.material = this.screenCutoutMaterial;

    if (this.trailerIframeEl && this.trailerCssObject) {
      this.currentTrailerVideoId = youtubeVideoId;
      this.currentTrailerMuted = muted;
      this.trailerIframeEl.onload = () => {
        this.cssDirty = true;
      };
      this.trailerIframeEl.src = embedUrl;
      this.cssDirty = true;
      return;
    }

    // 854px surface cuts GPU compositor raster memory by ~55% vs 1280px while staying sharp on the 3D screen
    const cssWidthPx = 854;
    const cssHeightPx = Math.round((cssWidthPx * this.screenHeight) / Math.max(1, this.screenWidth));

    const wrapper = document.createElement('div');
    wrapper.style.width = `${cssWidthPx}px`;
    wrapper.style.height = `${cssHeightPx}px`;
    wrapper.style.backgroundColor = '#05070a';
    wrapper.style.overflow = 'hidden';
    wrapper.style.pointerEvents = 'none';
    wrapper.style.contain = 'strict';
    wrapper.style.willChange = 'transform';

    const iframe = document.createElement('iframe');
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = '0';
    iframe.style.pointerEvents = 'none';
    iframe.loading = 'eager';
    iframe.allow =
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;
    iframe.onload = () => {
      this.cssDirty = true;
    };
    iframe.src = embedUrl;

    wrapper.appendChild(iframe);

    const cssObj = new CSS3DObject(wrapper);
    cssObj.position.set(0, this.screenCenterY, this.screenZ);
    cssObj.scale.set(
      this.screenWidth / cssWidthPx,
      this.screenHeight / cssHeightPx,
      1
    );

    this.cssScene.add(cssObj);
    this.trailerCssObject = cssObj;
    this.trailerIframeEl = iframe;
    this.currentTrailerVideoId = youtubeVideoId;
    this.currentTrailerMuted = muted;
    this.cssDirty = true;
    this.cssRenderer.render(this.cssScene, this.camera);
  }

  private postYoutubeCommand(func: 'mute' | 'unMute' | 'playVideo'): void {
    try {
      this.trailerIframeEl?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args: [] }),
        '*'
      );
    } catch {
      // ignore cross-origin postMessage errors if iframe not ready yet
    }
  }

  private clearTrailerCssObject(): void {
    if (this.trailerMountTimer) {
      clearTimeout(this.trailerMountTimer);
      this.trailerMountTimer = null;
    }
    if (this.trailerRevealTimer) {
      clearTimeout(this.trailerRevealTimer);
      this.trailerRevealTimer = null;
    }
    this.isTrailerBooting = false;
    if (this.trailerCssObject) {
      this.cssScene.remove(this.trailerCssObject);
      if (this.trailerIframeEl) {
        this.trailerIframeEl.onload = null;
        this.trailerIframeEl.src = 'about:blank';
      }
      this.trailerCssObject = null;
      this.trailerIframeEl = null;
      this.currentTrailerVideoId = null;
    }
  }

  focusSeat(seat: SuatChieuSeatItem, instant = false): OpticalTelemetry3D {
    this.isOverview = false;
    this.targetFov = 62;
    this.activeSeatId = seat.gheId;
    this.refreshSeatHighlights();

    const pos = this.computeEyePosition(seat);
    this.targetCamPos.copy(pos);
    this.targetLookBase.set(0, this.screenCenterY, this.screenZ);

    if (instant || !this.hasInitializedCamera) {
      this.currentCamPos.copy(pos);
      this.currentLookTarget.copy(this.targetLookBase);
      this.currentFov = 62;
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
      this.hasInitializedCamera = true;
    }

    return this.computeTelemetry(seat);
  }

  /**
   * Smoothly flies the 3D camera up to an elevated wide-angle rear vantage point
   * showing the entire auditorium, screen, walls, aisles, and all 3D seats.
   */
  focusOverview(): void {
    this.isOverview = true;
    this.targetFov = 72;
    this.refreshSeatHighlights();

    const backStepY = (this.soHang - 1) * this.rowRiseY;
    const overviewY = Math.min(this.roomHeight - 1.05, backStepY + 3.25);
    const overviewZ = this.roomDepth - 0.85;

    this.targetCamPos.set(0, overviewY, overviewZ);
    this.targetLookBase.set(0, Math.max(2.1, this.screenCenterY - 0.85), this.frontRowZ * 0.52);
  }

  computeTelemetry(seat: SuatChieuSeatItem): OpticalTelemetry3D {
    const eye = this.computeEyePosition(seat);
    const dz = Math.max(0.5, eye.z - this.screenZ);
    const dy = this.screenCenterY - eye.y;
    const dx = eye.x;

    // 1. Exact 3D Euclidean distance from viewer's eyes to screen center
    const distanceMeters = Math.hypot(dx, dy, dz);

    // 2. Exact horizontal FOV subtended by the 3D cinema screen width from this seat
    const leftEdgeAngle = Math.atan2(-this.screenWidth / 2 - dx, dz);
    const rightEdgeAngle = Math.atan2(this.screenWidth / 2 - dx, dz);
    const fovDeg = Math.round(((rightEdgeAngle - leftEdgeAngle) * 180) / Math.PI);

    // 3. Exact vertical gaze tilt (+ = looking UP, - = looking DOWN)
    const horizDist = Math.hypot(dx, dz);
    const verticalTiltDeg = Math.round((Math.atan2(dy, horizDist) * 180) / Math.PI);
    const verticalTiltLabel =
      Math.abs(verticalTiltDeg) <= 2
        ? 'Ngang tầm mắt'
        : verticalTiltDeg > 0
          ? `Ngước +${verticalTiltDeg}°`
          : `Nhìn xuống ${Math.abs(verticalTiltDeg)}°`;

    // 4. Exact lateral offset from auditorium centerline
    const offsetMeters = Math.abs(dx);
    const offsetDirLabel =
      offsetMeters < 0.35
        ? 'chính giữa tâm'
        : dx < 0
          ? 'lệch trái tâm'
          : 'lệch phải tâm';

    // 5. THX/SMPTE ergonomic viewing score (ideal FOV ~ 42°–58°, low lateral offset, mild tilt)
    const fovPenalty = Math.abs(fovDeg - 50) * 1.15;
    const offsetPenalty = (offsetMeters / Math.max(1, this.roomWidth * 0.5)) * 34;
    const tiltPenalty = Math.max(0, Math.abs(verticalTiltDeg) - 6) * 2.1;
    const qualityScore = Math.max(25, Math.min(99, Math.round(100 - fovPenalty - offsetPenalty - tiltPenalty)));

    const qualityLabel =
      qualityScore >= 85
        ? 'Góc nhìn vàng'
        : qualityScore >= 68
          ? 'Góc nhìn tốt'
          : qualityScore >= 50
            ? 'Góc nhìn khá'
            : 'Sát / lệch góc';

    return {
      distanceMeters,
      distanceLabel: `${distanceMeters.toFixed(1)} m`,
      fovDeg,
      fovLabel: `${fovDeg}°`,
      verticalTiltDeg,
      verticalTiltLabel,
      offsetMeters,
      offsetLabel: `${offsetMeters.toFixed(1)} m`,
      offsetDirLabel,
      screenSizeLabel: `${this.screenWidth.toFixed(1)}m × ${this.screenHeight.toFixed(1)}m`,
      qualityScore,
      qualityLabel,
    };
  }

  setMouseLook(normX: number, normY: number): void {
    this.targetMouseX = Math.max(-1, Math.min(1, normX));
    this.targetMouseY = Math.max(-1, Math.min(1, normY));
  }

  resetMouseLook(): void {
    this.targetMouseX = 0;
    this.targetMouseY = 0;
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.clearScene();
    this.renderer.dispose();
    if (this.cssRenderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.cssRenderer.domElement);
    }
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  // ==================== SCENE BUILDERS ====================

  private buildLighting(): void {
    // Balanced ambient + hemisphere fill for rich theater depth with minimal shader cost
    const ambient = new THREE.AmbientLight(0x2d3850, 0.85);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0x415688, 0x1a0c10, 0.55);
    this.scene.add(hemi);

    // Soft bluish light spilling out from the cinema screen onto front & mid rows
    const screenBounce = new THREE.PointLight(0x9fb8ff, 3.8, this.roomDepth * 1.2, 1.35);
    screenBounce.position.set(0, this.screenCenterY, 2.2);
    this.scene.add(screenBounce);

    // 2 balanced warm wall sconce lights (left & right) instead of 8-10 overlapping PointLights
    const midZ = this.frontRowZ + (this.soHang - 1) * this.rowPitchZ * 0.55;
    const midY = 2.8 + (this.soHang - 1) * this.rowRiseY * 0.45;
    const wallLightRange = Math.max(12, this.roomDepth * 0.95);

    const leftLight = new THREE.PointLight(0xffae52, 2.35, wallLightRange, 1.45);
    leftLight.position.set(-this.roomWidth / 2 + 0.75, midY, midZ);
    this.scene.add(leftLight);

    const rightLight = new THREE.PointLight(0xffae52, 2.35, wallLightRange, 1.45);
    rightLight.position.set(this.roomWidth / 2 - 0.75, midY, midZ);
    this.scene.add(rightLight);
  }

  private buildRoomShell(): void {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x13161b,
      roughness: 0.92,
      metalness: 0.05,
    });

    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x1c2129,
      roughness: 0.85,
      metalness: 0.1,
    });

    const ceilingMat = new THREE.MeshStandardMaterial({
      color: 0x0c0e12,
      roughness: 0.95,
    });

    // Front wall (behind screen)
    const frontWall = new THREE.Mesh(
      new THREE.PlaneGeometry(this.roomWidth, this.roomHeight),
      wallMat
    );
    frontWall.position.set(0, this.roomHeight / 2, 0);
    this.scene.add(frontWall);

    // Back wall
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(this.roomWidth, this.roomHeight),
      wallMat
    );
    backWall.position.set(0, this.roomHeight / 2, this.roomDepth);
    backWall.rotation.y = Math.PI;
    this.scene.add(backWall);

    // Projector booth window on back wall
    const boothGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xb7c4ff })
    );
    boothGlow.position.set(0, this.roomHeight - 1.25, this.roomDepth - 0.04);
    boothGlow.rotation.y = Math.PI;
    this.scene.add(boothGlow);

    // Left & Right acoustic walls
    const sideGeo = new THREE.PlaneGeometry(this.roomDepth, this.roomHeight);
    const leftWall = new THREE.Mesh(sideGeo, wallMat);
    leftWall.position.set(-this.roomWidth / 2, this.roomHeight / 2, this.roomDepth / 2);
    leftWall.rotation.y = Math.PI / 2;
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(sideGeo, wallMat);
    rightWall.position.set(this.roomWidth / 2, this.roomHeight / 2, this.roomDepth / 2);
    rightWall.rotation.y = -Math.PI / 2;
    this.scene.add(rightWall);

    // Ceiling
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(this.roomWidth, this.roomDepth),
      ceilingMat
    );
    ceiling.position.set(0, this.roomHeight, this.roomDepth / 2);
    ceiling.rotation.x = Math.PI / 2;
    this.scene.add(ceiling);

    // Vertical acoustic wall ribs + warm sconce fixtures (instanced into 2 draw calls!)
    const ribGeo = new THREE.BoxGeometry(0.14, this.roomHeight - 0.4, 0.36);
    const sconceMat = new THREE.MeshBasicMaterial({ color: 0xffc778 });
    const sconceGeo = new THREE.BoxGeometry(0.08, 0.65, 0.14);

    const ribPositions: THREE.Vector3[] = [];
    const sconcePositions: THREE.Vector3[] = [];

    let idx = 0;
    for (let z = 1.6; z < this.roomDepth - 1.2; z += 1.45) {
      ribPositions.push(new THREE.Vector3(-this.roomWidth / 2 + 0.07, this.roomHeight / 2, z));
      ribPositions.push(new THREE.Vector3(this.roomWidth / 2 - 0.07, this.roomHeight / 2, z));

      if (idx % 2 === 1) {
        const progress = Math.min(1, z / this.roomDepth);
        const sy = 2.6 + progress * (this.soHang - 1) * this.rowRiseY * 0.7;
        sconcePositions.push(new THREE.Vector3(-this.roomWidth / 2 + 0.16, sy, z));
        sconcePositions.push(new THREE.Vector3(this.roomWidth / 2 - 0.16, sy, z));
      }
      idx++;
    }

    const dummy = new THREE.Object3D();
    if (ribPositions.length > 0) {
      const ribsInst = new THREE.InstancedMesh(ribGeo, ribMat, ribPositions.length);
      ribPositions.forEach((p, i) => {
        dummy.position.copy(p);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        ribsInst.setMatrixAt(i, dummy.matrix);
      });
      ribsInst.instanceMatrix.needsUpdate = true;
      this.scene.add(ribsInst);
    }

    if (sconcePositions.length > 0) {
      const sconcesInst = new THREE.InstancedMesh(sconceGeo, sconceMat, sconcePositions.length);
      sconcePositions.forEach((p, i) => {
        dummy.position.copy(p);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sconcesInst.setMatrixAt(i, dummy.matrix);
      });
      sconcesInst.instanceMatrix.needsUpdate = true;
      this.scene.add(sconcesInst);
    }

    // Ceiling transverse acoustic baffles (1 instanced draw call)
    const beamZs: number[] = [];
    for (let z = 2.2; z < this.roomDepth - 1.0; z += 2.2) {
      beamZs.push(z);
    }
    if (beamZs.length > 0) {
      const beamGeo = new THREE.BoxGeometry(this.roomWidth - 0.2, 0.24, 0.28);
      const beamsInst = new THREE.InstancedMesh(beamGeo, ribMat, beamZs.length);
      beamZs.forEach((z, i) => {
        dummy.position.set(0, this.roomHeight - 0.12, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        beamsInst.setMatrixAt(i, dummy.matrix);
      });
      beamsInst.instanceMatrix.needsUpdate = true;
      this.scene.add(beamsInst);
    }

    // Classic green EXIT signs at front left & right corners
    const exitTex = this.createExitSignTexture();
    const exitMat = new THREE.MeshBasicMaterial({ map: exitTex });
    const exitGeo = new THREE.PlaneGeometry(0.62, 0.24);

    const exitLeft = new THREE.Mesh(exitGeo, exitMat);
    exitLeft.position.set(-this.roomWidth / 2 + 0.65, 2.35, 0.06);
    this.scene.add(exitLeft);

    const exitRight = new THREE.Mesh(exitGeo, exitMat);
    exitRight.position.set(this.roomWidth / 2 - 0.65, 2.35, 0.06);
    this.scene.add(exitRight);
  }

  private buildCinemaScreen(
    movieTitle: string,
    roomName: string,
    screenImageUrl: string | null
  ): void {
    // Black velvet masking bezel around screen
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x050608,
      roughness: 0.95,
    });
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(this.screenWidth + 0.52, this.screenHeight + 0.48, 0.14),
      bezelMat
    );
    bezel.position.set(0, this.screenCenterY, this.screenZ - 0.09);
    this.scene.add(bezel);

    // Front theater stage platform below screen
    const stageMat = new THREE.MeshStandardMaterial({
      color: 0x111318,
      roughness: 0.9,
    });
    const stage = new THREE.Mesh(
      new THREE.BoxGeometry(this.roomWidth - 0.4, 0.62, 2.4),
      stageMat
    );
    stage.position.set(0, 0.31, 1.2);
    this.scene.add(stage);

    // Subtle cobalt stage edge LED accent
    const stageLed = new THREE.Mesh(
      new THREE.BoxGeometry(this.screenWidth * 0.96, 0.03, 0.04),
      new THREE.MeshBasicMaterial({ color: 0x6b88ff })
    );
    stageLed.position.set(0, 0.63, 2.38);
    this.scene.add(stageLed);

    // Cinema Screen Canvas Texture (procedural instant texture + async movie image upgrade)
    const fallbackTex = this.createMovieScreenCanvasTexture(movieTitle, roomName, null);
    this.screenTexture = fallbackTex;
    this.screenMaterial = new THREE.MeshBasicMaterial({
      map: fallbackTex,
      toneMapped: false,
      fog: false,
    });
    // Cutout material: writes pure transparent RGBA(0,0,0,0) only where screen passes depth test (fog: false prevents premultiplied haze)
    this.screenCutoutMaterial = new THREE.MeshBasicMaterial({
      color: 0x000000,
      opacity: 0,
      blending: THREE.NoBlending,
      side: THREE.FrontSide,
      fog: false,
    });

    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.screenWidth, this.screenHeight),
      this.screenMaterial
    );
    screenMesh.position.set(0, this.screenCenterY, this.screenZ);
    screenMesh.renderOrder = 1; // Draws after walls/bezel (cuts hole) & fails depth test behind closer 3D seats
    this.screenMesh = screenMesh;
    this.scene.add(screenMesh);

    if (screenImageUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this.disposed || !this.screenMaterial) return;
        const upgraded = this.createMovieScreenCanvasTexture(movieTitle, roomName, img);
        this.screenTexture?.dispose();
        this.screenTexture = upgraded;
        this.screenMaterial.map = upgraded;
        this.screenMaterial.needsUpdate = true;
      };
      img.src = screenImageUrl;
    }
  }

  private buildSteppedFloorAndAisleLights(seats: SuatChieuSeatItem[]): void {
    const carpetMat = new THREE.MeshStandardMaterial({
      color: 0x171419,
      roughness: 0.96,
    });
    const riserMat = new THREE.MeshStandardMaterial({
      color: 0x0e0f13,
      roughness: 0.92,
    });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

    // Flat floor near screen
    const frontFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(this.roomWidth, this.frontRowZ + 0.5),
      carpetMat
    );
    frontFloor.rotation.x = -Math.PI / 2;
    frontFloor.position.set(0, 0, (this.frontRowZ + 0.5) / 2);
    this.scene.add(frontFloor);

    // Detect interior aisle columns (columns where >70% of rows have no active seat)
    const activeByCol = new Map<number, number>();
    for (const s of seats) {
      if (s.trangThai) {
        activeByCol.set(s.cotGhe, (activeByCol.get(s.cotGhe) ?? 0) + 1);
      }
    }
    const aisleXs: number[] = [
      -this.roomWidth / 2 + 0.9,
      this.roomWidth / 2 - 0.9,
    ];
    for (let c = 1; c <= this.soCot; c++) {
      if ((activeByCol.get(c) ?? 0) <= this.soHang * 0.25) {
        aisleXs.push(this.colToX(c));
      }
    }

    // Stadium stepped tiers + instanced glowing amber aisle LED step markers
    const ledPositions: THREE.Vector3[] = [];
    for (let r = 0; r < this.soHang; r++) {
      const tierY = r * this.rowRiseY;
      const tierZ = this.frontRowZ + r * this.rowPitchZ;
      const depth = r === this.soHang - 1 ? this.rowPitchZ + 2.8 : this.rowPitchZ + 0.04;
      const height = Math.max(0.18, tierY + 0.18);

      const stepBox = new THREE.Mesh(
        new THREE.BoxGeometry(this.roomWidth, height, depth),
        r % 2 === 0 ? carpetMat : riserMat
      );
      stepBox.position.set(0, tierY - height / 2, tierZ + (depth - this.rowPitchZ) / 2);
      this.scene.add(stepBox);

      for (const ax of aisleXs) {
        ledPositions.push(new THREE.Vector3(ax, tierY + 0.02, tierZ - this.rowPitchZ / 2 + 0.02));
      }
    }

    if (ledPositions.length > 0) {
      const ledGeo = new THREE.BoxGeometry(0.46, 0.028, 0.04);
      const ledsInst = new THREE.InstancedMesh(ledGeo, ledMat, ledPositions.length);
      const dummy = new THREE.Object3D();
      ledPositions.forEach((p, i) => {
        dummy.position.copy(p);
        dummy.updateMatrix();
        ledsInst.setMatrixAt(i, dummy.matrix);
      });
      ledsInst.instanceMatrix.needsUpdate = true;
      this.scene.add(ledsInst);
    }
  }

  private buildSeats3D(seats: SuatChieuSeatItem[]): void {
    const activeSeats = seats.filter((s) => s.trangThai);
    const count = activeSeats.length;
    if (count === 0) return;

    // Unit-width geometries scaled per instance (standard vs couple) — ONLY 5 draw calls for all seats!
    const legGeo = new THREE.BoxGeometry(0.08, 0.34, 0.08);
    const armGeo = new THREE.BoxGeometry(0.07, 0.26, 0.42);
    const cushionGeo = new THREE.BoxGeometry(1, 0.12, 0.46);
    const backGeo = new THREE.BoxGeometry(1, 0.64, 0.11);
    const headGeo = new THREE.BoxGeometry(1, 0.16, 0.13);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x16181e,
      roughness: 0.72,
      metalness: 0.35,
    });
    const fabricMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
    });
    const headrestMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
    });

    const legsInst = new THREE.InstancedMesh(legGeo, frameMat, count);
    const armsInst = new THREE.InstancedMesh(armGeo, frameMat, count * 2);
    const cushionsInst = new THREE.InstancedMesh(cushionGeo, fabricMat, count);
    const backsInst = new THREE.InstancedMesh(backGeo, fabricMat, count);
    const headsInst = new THREE.InstancedMesh(headGeo, headrestMat, count);

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    activeSeats.forEach((seat, idx) => {
      const rowIdx = this.rowToIndex(seat.hangGhe);
      const x = this.colToX(seat.cotGhe);
      const floorY = rowIdx * this.rowRiseY;
      const z = this.frontRowZ + rowIdx * this.rowPitchZ;

      const kind = this.getSeatKind(seat.tenLoaiGhe);
      const isCouple = kind === 'couple';
      const isTaken = seat.trangThaiDat === 'da-dat';

      const bodyColorHex = isTaken
        ? 0x3b2227
        : kind === 'vip'
          ? 0xa61d2c
          : isCouple
            ? 0x0f6b63
            : 0x8e1824;

      const headColorHex = isTaken
        ? 0x45272d
        : kind === 'vip'
          ? 0xd97706
          : isCouple
            ? 0x29a195
            : 0xa41f2d;

      // Pedestal
      dummy.position.set(x, floorY + 0.17, z + 0.04);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      const legMatrix = dummy.matrix.clone();
      legsInst.setMatrixAt(idx, legMatrix);

      // Left & Right armrests
      const armOffset = isCouple ? 0.31 : 0.28;
      dummy.position.set(x - armOffset, floorY + 0.56, z + 0.02);
      dummy.updateMatrix();
      const lArmMatrix = dummy.matrix.clone();
      armsInst.setMatrixAt(idx * 2, lArmMatrix);

      dummy.position.set(x + armOffset, floorY + 0.56, z + 0.02);
      dummy.updateMatrix();
      const rArmMatrix = dummy.matrix.clone();
      armsInst.setMatrixAt(idx * 2 + 1, rArmMatrix);

      // Seat cushion
      dummy.position.set(x, floorY + 0.4, z - 0.02);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(isCouple ? 0.6 : 0.52, isCouple ? 1.08 : 1, isCouple ? 1.04 : 1);
      dummy.updateMatrix();
      const cushionMatrix = dummy.matrix.clone();
      cushionsInst.setMatrixAt(idx, cushionMatrix);
      color.setHex(bodyColorHex);
      cushionsInst.setColorAt(idx, color);

      // Reclined plush backrest
      dummy.position.set(x, floorY + 0.72, z + 0.2);
      dummy.rotation.set(0.14, 0, 0);
      dummy.scale.set(isCouple ? 0.62 : 0.54, isCouple ? 1.03 : 1, isCouple ? 1.09 : 1);
      dummy.updateMatrix();
      const backMatrix = dummy.matrix.clone();
      backsInst.setMatrixAt(idx, backMatrix);
      backsInst.setColorAt(idx, color);

      // Headrest bolster
      dummy.position.set(x, floorY + 1.07, z + 0.25);
      dummy.rotation.set(0.12, 0, 0);
      dummy.scale.set(isCouple ? 0.58 : 0.5, isCouple ? 1.06 : 1, isCouple ? 1.08 : 1);
      dummy.updateMatrix();
      const headMatrix = dummy.matrix.clone();
      headsInst.setMatrixAt(idx, headMatrix);
      color.setHex(headColorHex);
      headsInst.setColorAt(idx, color);

      this.seatInstanceByGheId.set(seat.gheId, {
        index: idx,
        isCouple,
        baseHeadColor: headColorHex,
        x,
        floorY,
        z,
        legMatrix,
        lArmMatrix,
        rArmMatrix,
        cushionMatrix,
        backMatrix,
        headMatrix,
      });
    });

    legsInst.instanceMatrix.needsUpdate = true;
    armsInst.instanceMatrix.needsUpdate = true;
    cushionsInst.instanceMatrix.needsUpdate = true;
    backsInst.instanceMatrix.needsUpdate = true;
    headsInst.instanceMatrix.needsUpdate = true;
    if (cushionsInst.instanceColor) cushionsInst.instanceColor.needsUpdate = true;
    if (backsInst.instanceColor) backsInst.instanceColor.needsUpdate = true;
    if (headsInst.instanceColor) headsInst.instanceColor.needsUpdate = true;

    this.legsInstanced = legsInst;
    this.armsInstanced = armsInst;
    this.cushionsInstanced = cushionsInst;
    this.backsInstanced = backsInst;
    this.headsInstanced = headsInst;

    this.scene.add(legsInst, armsInst, cushionsInst, backsInst, headsInst);

    // Lightweight glowing highlight caps ONLY for selected seats (<=8) and overview beacon (1)
    this.highlightCapGeo = new THREE.BoxGeometry(1, 0.168, 0.138);
    this.highlightSelectedMat = new THREE.MeshBasicMaterial({ color: 0xb7c4ff });
    this.highlightOverviewMat = new THREE.MeshBasicMaterial({ color: 0x6bd8cb });
    this.highlightCapsGroup = new THREE.Group();
    this.scene.add(this.highlightCapsGroup);
  }

  private setSeatVisibilityByGheId(gheId: number, visible: boolean): void {
    const entry = this.seatInstanceByGheId.get(gheId);
    if (
      !entry ||
      !this.legsInstanced ||
      !this.armsInstanced ||
      !this.cushionsInstanced ||
      !this.backsInstanced ||
      !this.headsInstanced
    ) {
      return;
    }

    const i = entry.index;
    this.legsInstanced.setMatrixAt(i, visible ? entry.legMatrix : this.zeroMatrix);
    this.armsInstanced.setMatrixAt(i * 2, visible ? entry.lArmMatrix : this.zeroMatrix);
    this.armsInstanced.setMatrixAt(i * 2 + 1, visible ? entry.rArmMatrix : this.zeroMatrix);
    this.cushionsInstanced.setMatrixAt(i, visible ? entry.cushionMatrix : this.zeroMatrix);
    this.backsInstanced.setMatrixAt(i, visible ? entry.backMatrix : this.zeroMatrix);
    this.headsInstanced.setMatrixAt(i, visible ? entry.headMatrix : this.zeroMatrix);

    this.legsInstanced.instanceMatrix.needsUpdate = true;
    this.armsInstanced.instanceMatrix.needsUpdate = true;
    this.cushionsInstanced.instanceMatrix.needsUpdate = true;
    this.backsInstanced.instanceMatrix.needsUpdate = true;
    this.headsInstanced.instanceMatrix.needsUpdate = true;
  }

  private refreshSeatHighlights(): void {
    // 1. Update hidden seat (hide viewer's own chair only in seat view; show all in overview)
    const nextHidden = this.isOverview ? null : this.activeSeatId;
    if (this.hiddenSeatGheId !== nextHidden) {
      if (this.hiddenSeatGheId !== null) {
        this.setSeatVisibilityByGheId(this.hiddenSeatGheId, true);
      }
      if (nextHidden !== null) {
        this.setSeatVisibilityByGheId(nextHidden, false);
      }
      this.hiddenSeatGheId = nextHidden;
    }

    // 2. Rebuild lightweight glowing highlight caps for selected seats + overview beacon
    if (
      !this.highlightCapsGroup ||
      !this.highlightCapGeo ||
      !this.highlightSelectedMat ||
      !this.highlightOverviewMat
    ) {
      return;
    }
    while (this.highlightCapsGroup.children.length > 0) {
      this.highlightCapsGroup.remove(this.highlightCapsGroup.children[0]);
    }

    const highlightedIds = new Set<number>(this.selectedIds);
    if (this.isOverview && this.activeSeatId !== null) {
      highlightedIds.add(this.activeSeatId);
    }

    for (const gheId of highlightedIds) {
      if (gheId === nextHidden) continue;
      const entry = this.seatInstanceByGheId.get(gheId);
      if (!entry) continue;

      const isOverviewBeacon = this.isOverview && gheId === this.activeSeatId;
      const cap = new THREE.Mesh(
        this.highlightCapGeo,
        isOverviewBeacon ? this.highlightOverviewMat : this.highlightSelectedMat
      );
      cap.position.set(entry.x, entry.floorY + 1.07, entry.z + 0.25);
      cap.rotation.set(0.12, 0, 0);
      cap.scale.set(
        entry.isCouple ? 0.585 : 0.505,
        entry.isCouple ? 1.07 : 1.01,
        entry.isCouple ? 1.09 : 1.02
      );
      this.highlightCapsGroup.add(cap);
    }

    if (this.headsInstanced?.instanceColor) {
      for (const [gheId, entry] of this.seatInstanceByGheId.entries()) {
        if (this.isOverview && gheId === this.activeSeatId) {
          this.tmpColor.setHex(0x86f2e4);
        } else if (this.selectedIds.has(gheId)) {
          this.tmpColor.setHex(0xb7c4ff);
        } else {
          this.tmpColor.setHex(entry.baseHeadColor);
        }
        this.headsInstanced.setColorAt(entry.index, this.tmpColor);
      }
      this.headsInstanced.instanceColor.needsUpdate = true;
    }
  }

  // ==================== ANIMATION LOOP ====================

  private startLoop(): void {
    this.lastFrameTime = performance.now();

    const animate = (now: number) => {
      if (this.disposed) return;

      // Frame-rate independent deltaTime (smooth at 60Hz, 120Hz, 144Hz, or 200Hz!)
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;

      const camAlpha = 1 - Math.exp(-6.5 * dt);
      const mouseAlpha = 1 - Math.exp(-6.2 * dt);

      // Smoothly fly camera toward target seat / overview position
      this.currentCamPos.lerp(this.targetCamPos, camAlpha);
      this.currentLookTarget.lerp(this.targetLookBase, camAlpha);

      // Smoothly transition lens FOV between seat eye view (62°) and wide overview (72°)
      if (Math.abs(this.targetFov - this.currentFov) > 0.04) {
        this.currentFov += (this.targetFov - this.currentFov) * camAlpha;
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }

      // Smoothly interpolate mouse head-look
      this.currentMouseX += (this.targetMouseX - this.currentMouseX) * mouseAlpha;
      this.currentMouseY += (this.targetMouseY - this.currentMouseY) * mouseAlpha;

      this.camera.position.copy(this.currentCamPos);

      // Compute look direction + mouse-driven head yaw/pitch (zero heap allocations)
      this.tmpToScreen.subVectors(this.currentLookTarget, this.currentCamPos);
      const dist = Math.max(1, this.tmpToScreen.length());
      const baseYaw = Math.atan2(-this.tmpToScreen.x, -this.tmpToScreen.z);
      const basePitch = Math.atan2(
        this.tmpToScreen.y,
        Math.hypot(this.tmpToScreen.x, this.tmpToScreen.z)
      );

      const yawRange = this.isOverview ? 0.54 : 0.44;
      const pitchRange = this.isOverview ? 0.34 : 0.28;
      const minPitch = this.isOverview ? -0.72 : -0.52;

      const yaw = baseYaw - this.currentMouseX * yawRange;
      const pitch = Math.max(
        minPitch,
        Math.min(0.55, basePitch - this.currentMouseY * pitchRange)
      );

      const cosP = Math.cos(pitch);
      this.tmpLookDir.set(-Math.sin(yaw) * cosP, Math.sin(pitch), -Math.cos(yaw) * cosP);
      this.tmpFinalTarget.copy(this.currentCamPos).addScaledVector(this.tmpLookDir, dist);
      this.camera.lookAt(this.tmpFinalTarget);

      if (this.trailerCssObject && !this.isTrailerBooting) {
        const camMoved =
          this.cssDirty ||
          this.lastCssCamPos.distanceToSquared(this.camera.position) > 1e-6 ||
          this.lastCssLookTarget.distanceToSquared(this.tmpFinalTarget) > 1e-5 ||
          Math.abs(this.lastCssFov - this.camera.fov) > 0.01;

        // Throttle CSS3D DOM matrix3d writes to ~60Hz & skip completely when camera is stationary
        // so Chrome's hardware video decoder never stalls re-uploading the iframe texture at 200Hz!
        if (camMoved && (this.cssDirty || now - this.lastCssRenderTime >= 16)) {
          this.cssRenderer.render(this.cssScene, this.camera);
          this.lastCssCamPos.copy(this.camera.position);
          this.lastCssLookTarget.copy(this.tmpFinalTarget);
          this.lastCssFov = this.camera.fov;
          this.lastCssRenderTime = now;
          this.cssDirty = false;
        }
      }
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(animate);
    };

    this.rafId = requestAnimationFrame(animate);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.cssRenderer.setSize(width, height);
    this.cssDirty = true;
  }

  // ==================== PROCEDURAL TEXTURES ====================

  private createMovieScreenCanvasTexture(
    movieTitle: string,
    roomName: string,
    image: HTMLImageElement | null
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 640;
    const ctx = canvas.getContext('2d')!;

    if (image) {
      // Cover-fit movie backdrop onto 16:8 widescreen canvas
      const imgRatio = image.width / Math.max(1, image.height);
      const canvasRatio = canvas.width / canvas.height;
      let drawW = canvas.width;
      let drawH = canvas.height;
      let offsetX = 0;
      let offsetY = 0;

      if (imgRatio > canvasRatio) {
        drawW = canvas.height * imgRatio;
        offsetX = (canvas.width - drawW) / 2;
      } else {
        drawH = canvas.width / imgRatio;
        offsetY = (canvas.height - drawH) / 2;
      }
      ctx.drawImage(image, offsetX, offsetY, drawW, drawH);

      // Subtle cinema vignette & bottom subtitle bar
      const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
      grad.addColorStop(0, 'rgba(6, 9, 14, 0.22)');
      grad.addColorStop(0.55, 'rgba(6, 9, 14, 0.08)');
      grad.addColorStop(1, 'rgba(6, 9, 14, 0.82)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      const grad = ctx.createRadialGradient(640, 290, 40, 640, 320, 740);
      grad.addColorStop(0, '#2a3c6b');
      grad.addColorStop(0.52, '#141c2c');
      grad.addColorStop(1, '#080b10');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Cinema caption overlay
    ctx.textAlign = 'center';
    ctx.fillStyle = '#86f2e4';
    ctx.font = '600 22px "Spline Sans Mono", monospace';
    ctx.fillText(`AURA CINEMA • ${roomName.toUpperCase()}`, canvas.width / 2, canvas.height - 96);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 48px "Outfit", sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 18;
    ctx.fillText(movieTitle.toUpperCase(), canvas.width / 2, canvas.height - 38);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  private createExitSignTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#064e3b';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 88);
    ctx.fillStyle = '#a7f3d0';
    ctx.font = '700 50px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', 128, 50);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ==================== GEOMETRY HELPERS ====================

  private computeEyePosition(seat: SuatChieuSeatItem): THREE.Vector3 {
    const rowIdx = this.rowToIndex(seat.hangGhe);
    const x = this.colToX(seat.cotGhe);
    const y = rowIdx * this.rowRiseY + this.eyeHeightAboveFloor;
    const z = this.frontRowZ + rowIdx * this.rowPitchZ;
    return new THREE.Vector3(x, y, z);
  }

  private colToX(cotGhe: number): number {
    return (cotGhe - (this.soCot + 1) / 2) * this.seatPitchX;
  }

  private rowToIndex(hangGhe: string): number {
    if (!hangGhe) return 0;
    const idx = hangGhe.trim().toUpperCase().charCodeAt(0) - 65;
    return Math.max(0, Math.min(this.soHang - 1, idx));
  }

  private getSeatKind(tenLoaiGhe: string): 'standard' | 'vip' | 'couple' {
    const lower = (tenLoaiGhe || '').toLowerCase();
    if (lower.includes('vip')) return 'vip';
    if (lower.includes('doi') || lower.includes('đôi') || lower.includes('sweet')) return 'couple';
    return 'standard';
  }

  private clearScene(): void {
    this.clearTrailerCssObject();
    this.seatInstanceByGheId.clear();
    this.legsInstanced = null;
    this.armsInstanced = null;
    this.cushionsInstanced = null;
    this.backsInstanced = null;
    this.headsInstanced = null;
    this.highlightCapsGroup = null;
    this.highlightCapGeo?.dispose();
    this.highlightCapGeo = null;
    this.highlightSelectedMat?.dispose();
    this.highlightSelectedMat = null;
    this.highlightOverviewMat?.dispose();
    this.highlightOverviewMat = null;
    this.hiddenSeatGheId = null;

    this.screenTexture?.dispose();
    this.screenTexture = null;
    this.screenMaterial?.dispose();
    this.screenMaterial = null;
    this.screenCutoutMaterial?.dispose();
    this.screenCutoutMaterial = null;
    this.screenMesh = null;

    while (this.scene.children.length > 0) {
      const obj = this.scene.children[0];
      this.scene.remove(obj);
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry?.dispose();
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m.dispose());
          } else {
            child.material?.dispose();
          }
        }
      });
    }
  }
}
