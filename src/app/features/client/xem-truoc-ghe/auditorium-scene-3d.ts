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

  // Dynamic seat meshes for highlight & hiding active viewer's own chair
  private seatList: SuatChieuSeatItem[] = [];
  private seatMeshByGheId = new Map<
    number,
    {
      group: THREE.Group;
      headrestMat: THREE.MeshStandardMaterial;
      baseHeadrestColor: number;
      baseEmissive: number;
      worldPos: THREE.Vector3;
    }
  >();

  private screenMesh: THREE.Mesh | null = null;
  private screenMaterial: THREE.MeshBasicMaterial | null = null;
  private screenCutoutMaterial: THREE.MeshBasicMaterial | null = null;
  private screenTexture: THREE.Texture | null = null;
  private trailerCssObject: CSS3DObject | null = null;
  private trailerIframeEl: HTMLIFrameElement | null = null;
  private activeSeatId: number | null = null;
  private selectedIds = new Set<number>();

  // Smooth camera flight & mouse-follow look state
  private currentCamPos = new THREE.Vector3(0, 3.6, 10.5);
  private targetCamPos = new THREE.Vector3(0, 3.6, 10.5);
  private currentLookTarget = new THREE.Vector3(0, 3.85, 0.18);
  private targetLookBase = new THREE.Vector3(0, 3.85, 0.18);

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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
   */
  setScreenTrailer(youtubeVideoId: string | null, muted: boolean): void {
    if (!this.screenMesh || !this.screenMaterial || !this.screenCutoutMaterial) return;

    if (!youtubeVideoId) {
      this.clearTrailerCssObject();
      this.screenMesh.material = this.screenMaterial;
      return;
    }

    const embedUrl = `https://www.youtube.com/embed/${youtubeVideoId}?autoplay=1&mute=${muted ? 1 : 0}&controls=0&rel=0&modestbranding=1&playsinline=1&loop=1&playlist=${youtubeVideoId}`;

    if (this.trailerIframeEl && this.trailerCssObject) {
      if (this.trailerIframeEl.src !== embedUrl) {
        this.trailerIframeEl.src = embedUrl;
      }
      this.screenMesh.material = this.screenCutoutMaterial;
      return;
    }

    const cssWidthPx = 1280;
    const cssHeightPx = Math.round((cssWidthPx * this.screenHeight) / Math.max(1, this.screenWidth));

    const wrapper = document.createElement('div');
    wrapper.style.width = `${cssWidthPx}px`;
    wrapper.style.height = `${cssHeightPx}px`;
    wrapper.style.backgroundColor = '#05070a';
    wrapper.style.overflow = 'hidden';
    wrapper.style.pointerEvents = 'none';

    const iframe = document.createElement('iframe');
    iframe.src = embedUrl;
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = '0';
    iframe.style.pointerEvents = 'none';
    iframe.allow =
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;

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
    this.screenMesh.material = this.screenCutoutMaterial;
  }

  private clearTrailerCssObject(): void {
    if (this.trailerCssObject) {
      this.cssScene.remove(this.trailerCssObject);
      if (this.trailerIframeEl) {
        this.trailerIframeEl.src = 'about:blank';
      }
      this.trailerCssObject = null;
      this.trailerIframeEl = null;
    }
  }

  focusSeat(seat: SuatChieuSeatItem, instant = false): OpticalTelemetry3D {
    this.activeSeatId = seat.gheId;
    this.refreshSeatHighlights();

    const pos = this.computeEyePosition(seat);
    this.targetCamPos.copy(pos);
    this.targetLookBase.set(0, this.screenCenterY, this.screenZ);

    if (instant || !this.hasInitializedCamera) {
      this.currentCamPos.copy(pos);
      this.currentLookTarget.copy(this.targetLookBase);
      this.hasInitializedCamera = true;
    }

    return this.computeTelemetry(seat);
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
    // Low ambient theater darkness
    const ambient = new THREE.AmbientLight(0x283248, 0.72);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0x3a4d7a, 0x160a0d, 0.45);
    this.scene.add(hemi);

    // Soft bluish light spilling out from the cinema screen onto front rows
    const screenBounce = new THREE.PointLight(0x9fb8ff, 3.6, this.roomDepth * 1.15, 1.4);
    screenBounce.position.set(0, this.screenCenterY, 2.2);
    this.scene.add(screenBounce);

    // Warm wall sconce lights along left & right walls
    const sconceCount = Math.max(3, Math.min(5, Math.ceil(this.soHang / 2)));
    for (let i = 0; i < sconceCount; i++) {
      const z = 3.2 + (i * (this.roomDepth - 5.2)) / Math.max(1, sconceCount - 1);
      const y = 2.6 + (i / Math.max(1, sconceCount - 1)) * (this.soHang - 1) * this.rowRiseY * 0.72;

      const leftLight = new THREE.PointLight(0xffae52, 1.35, 8.5, 1.8);
      leftLight.position.set(-this.roomWidth / 2 + 0.55, y, z);
      this.scene.add(leftLight);

      const rightLight = new THREE.PointLight(0xffae52, 1.35, 8.5, 1.8);
      rightLight.position.set(this.roomWidth / 2 - 0.55, y, z);
      this.scene.add(rightLight);
    }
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

    // Vertical acoustic wall ribs + warm sconce fixtures along both side walls
    const ribGeo = new THREE.BoxGeometry(0.14, this.roomHeight - 0.4, 0.36);
    const sconceMat = new THREE.MeshBasicMaterial({ color: 0xffc778 });
    const sconceGeo = new THREE.BoxGeometry(0.08, 0.65, 0.14);

    let idx = 0;
    for (let z = 1.6; z < this.roomDepth - 1.2; z += 1.45) {
      const lRib = new THREE.Mesh(ribGeo, ribMat);
      lRib.position.set(-this.roomWidth / 2 + 0.07, this.roomHeight / 2, z);
      this.scene.add(lRib);

      const rRib = new THREE.Mesh(ribGeo, ribMat);
      rRib.position.set(this.roomWidth / 2 - 0.07, this.roomHeight / 2, z);
      this.scene.add(rRib);

      if (idx % 2 === 1) {
        const progress = Math.min(1, z / this.roomDepth);
        const sy = 2.6 + progress * (this.soHang - 1) * this.rowRiseY * 0.7;

        const lSconce = new THREE.Mesh(sconceGeo, sconceMat);
        lSconce.position.set(-this.roomWidth / 2 + 0.16, sy, z);
        this.scene.add(lSconce);

        const rSconce = new THREE.Mesh(sconceGeo, sconceMat);
        rSconce.position.set(this.roomWidth / 2 - 0.16, sy, z);
        this.scene.add(rSconce);
      }
      idx++;
    }

    // Ceiling transverse acoustic baffles
    const beamGeo = new THREE.BoxGeometry(this.roomWidth - 0.2, 0.24, 0.28);
    for (let z = 2.2; z < this.roomDepth - 1.0; z += 2.2) {
      const beam = new THREE.Mesh(beamGeo, ribMat);
      beam.position.set(0, this.roomHeight - 0.12, z);
      this.scene.add(beam);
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

    // Stadium stepped tiers for each row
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

      // Glowing amber LED step markers along aisles
      for (const ax of aisleXs) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.028, 0.04), ledMat);
        led.position.set(ax, tierY + 0.02, tierZ - this.rowPitchZ / 2 + 0.02);
        this.scene.add(led);
      }
    }
  }

  private buildSeats3D(seats: SuatChieuSeatItem[]): void {
    // Shared geometries for high performance
    const cushionGeo = new THREE.BoxGeometry(0.52, 0.12, 0.46);
    const backGeo = new THREE.BoxGeometry(0.54, 0.64, 0.11);
    const headGeo = new THREE.BoxGeometry(0.5, 0.16, 0.13);
    const armGeo = new THREE.BoxGeometry(0.07, 0.26, 0.42);
    const legGeo = new THREE.BoxGeometry(0.08, 0.34, 0.08);

    const coupleCushionGeo = new THREE.BoxGeometry(0.6, 0.13, 0.48);
    const coupleBackGeo = new THREE.BoxGeometry(0.62, 0.66, 0.12);
    const coupleHeadGeo = new THREE.BoxGeometry(0.58, 0.17, 0.14);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x16181e,
      roughness: 0.72,
      metalness: 0.35,
    });

    const stdFabricMat = new THREE.MeshStandardMaterial({
      color: 0x8e1824,
      roughness: 0.82,
    });
    const vipFabricMat = new THREE.MeshStandardMaterial({
      color: 0xa61d2c,
      roughness: 0.78,
    });
    const coupleFabricMat = new THREE.MeshStandardMaterial({
      color: 0x0f6b63,
      roughness: 0.8,
    });
    const takenFabricMat = new THREE.MeshStandardMaterial({
      color: 0x3b2227,
      roughness: 0.88,
    });

    for (const seat of seats) {
      if (!seat.trangThai) continue;

      const rowIdx = this.rowToIndex(seat.hangGhe);
      const x = this.colToX(seat.cotGhe);
      const floorY = rowIdx * this.rowRiseY;
      const z = this.frontRowZ + rowIdx * this.rowPitchZ;

      const kind = this.getSeatKind(seat.tenLoaiGhe);
      const isCouple = kind === 'couple';
      const isTaken = seat.trangThaiDat === 'da-dat';

      const bodyMat = isTaken
        ? takenFabricMat
        : kind === 'vip'
          ? vipFabricMat
          : isCouple
            ? coupleFabricMat
            : stdFabricMat;

      const baseHeadColor = isTaken
        ? 0x45272d
        : kind === 'vip'
          ? 0xd97706
          : isCouple
            ? 0x29a195
            : 0xa41f2d;

      const headrestMat = new THREE.MeshStandardMaterial({
        color: baseHeadColor,
        roughness: 0.72,
        emissive: new THREE.Color(0x000000),
      });

      const group = new THREE.Group();
      group.position.set(x, floorY, z);

      // Pedestal
      const leg = new THREE.Mesh(legGeo, frameMat);
      leg.position.set(0, 0.17, 0.04);
      group.add(leg);

      // Seat cushion
      const cushion = new THREE.Mesh(isCouple ? coupleCushionGeo : cushionGeo, bodyMat);
      cushion.position.set(0, 0.4, -0.02);
      group.add(cushion);

      // Reclined plush backrest
      const back = new THREE.Mesh(isCouple ? coupleBackGeo : backGeo, bodyMat);
      back.position.set(0, 0.72, 0.2);
      back.rotation.x = 0.14;
      group.add(back);

      // Headrest bolster (top accent visible from rows behind!)
      const head = new THREE.Mesh(isCouple ? coupleHeadGeo : headGeo, headrestMat);
      head.position.set(0, 1.07, 0.25);
      head.rotation.x = 0.12;
      group.add(head);

      // Left & Right armrests
      const armOffset = isCouple ? 0.31 : 0.28;
      const lArm = new THREE.Mesh(armGeo, frameMat);
      lArm.position.set(-armOffset, 0.56, 0.02);
      group.add(lArm);

      const rArm = new THREE.Mesh(armGeo, frameMat);
      rArm.position.set(armOffset, 0.56, 0.02);
      group.add(rArm);

      this.scene.add(group);
      this.seatMeshByGheId.set(seat.gheId, {
        group,
        headrestMat,
        baseHeadrestColor: baseHeadColor,
        baseEmissive: 0x000000,
        worldPos: new THREE.Vector3(x, floorY + this.eyeHeightAboveFloor, z),
      });
    }
  }

  private refreshSeatHighlights(): void {
    for (const [gheId, entry] of this.seatMeshByGheId.entries()) {
      // Hide the exact chair the camera is sitting in so it never blocks camera lens
      entry.group.visible = gheId !== this.activeSeatId;

      if (this.selectedIds.has(gheId)) {
        entry.headrestMat.color.setHex(0x9fb8ff);
        entry.headrestMat.emissive.setHex(0x2646b8);
      } else {
        entry.headrestMat.color.setHex(entry.baseHeadrestColor);
        entry.headrestMat.emissive.setHex(entry.baseEmissive);
      }
    }
  }

  // ==================== ANIMATION LOOP ====================

  private startLoop(): void {
    const animate = () => {
      if (this.disposed) return;

      // Smoothly fly camera toward target seat position
      this.currentCamPos.lerp(this.targetCamPos, 0.1);
      this.currentLookTarget.lerp(this.targetLookBase, 0.1);

      // Smoothly interpolate mouse head-look
      this.currentMouseX += (this.targetMouseX - this.currentMouseX) * 0.095;
      this.currentMouseY += (this.targetMouseY - this.currentMouseY) * 0.095;

      this.camera.position.copy(this.currentCamPos);

      // Compute look direction + mouse-driven head yaw/pitch around screen sightline
      const toScreen = new THREE.Vector3().subVectors(this.currentLookTarget, this.currentCamPos);
      const dist = Math.max(1, toScreen.length());
      const baseYaw = Math.atan2(-toScreen.x, -toScreen.z);
      const basePitch = Math.atan2(toScreen.y, Math.hypot(toScreen.x, toScreen.z));

      // Moving mouse right turns viewer's head right (-yaw in Three.js Y-up), up tilts head up (+pitch)
      const yaw = baseYaw - this.currentMouseX * 0.44; // ±25° natural head turn
      const pitch = Math.max(
        -0.52,
        Math.min(0.55, basePitch - this.currentMouseY * 0.28)
      ); // ±16° natural vertical tilt

      const cosP = Math.cos(pitch);
      const lookDir = new THREE.Vector3(
        -Math.sin(yaw) * cosP,
        Math.sin(pitch),
        -Math.cos(yaw) * cosP
      );
      const finalTarget = this.currentCamPos.clone().addScaledVector(lookDir, dist);
      this.camera.lookAt(finalTarget);

      if (this.trailerCssObject) {
        this.cssRenderer.render(this.cssScene, this.camera);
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
    this.seatMeshByGheId.clear();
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
