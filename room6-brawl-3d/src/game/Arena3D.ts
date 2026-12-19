import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type ArenaId = 'room6' | 'geonosis';

interface DustMote {
  mesh: THREE.Mesh;
  baseY: number;
  speed: number;
  phase: number;
}

export class Arena3D {
  private scene: THREE.Scene;
  private roomGroup = new THREE.Group();
  private photoGroup = new THREE.Group();
  private geonosisGroup = new THREE.Group();
  private geonosisLoaded = false;
  private geonosisLoading: Promise<void> | null = null;
  private hasPhotoBackdrop = false;
  private activeArena: ArenaId = 'room6';
  private fanGroup = new THREE.Group();
  private fanShadow!: THREE.Mesh;
  private occupiedSignMat!: THREE.MeshBasicMaterial;
  private occupiedLight!: THREE.PointLight;
  private hemiLight!: THREE.HemisphereLight;
  private mainLight!: THREE.DirectionalLight;
  private tubeFill!: THREE.PointLight;
  private frontBounce!: THREE.DirectionalLight;
  private duskRim!: THREE.DirectionalLight;
  private motes: DustMote[] = [];
  private lowGraphics = false;
  private superDimActive = false;
  private lightingPreset: 'daylight' | 'night' = 'daylight';
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.setupLighting(scene);
    this.buildProceduralRoom();
    this.buildDustMotes(scene);

    scene.add(this.roomGroup);
    this.photoGroup.visible = false;
    scene.add(this.photoGroup);
    this.geonosisGroup.visible = false;
    scene.add(this.geonosisGroup);

    void this.tryLoadPhotoBackdrop();
  }

  private setupLighting(scene: THREE.Scene): void {
    // Warm ceiling bounce + bright beige tile floor bounce (eliminates dark under-chin & arm shadows)
    this.hemiLight = new THREE.HemisphereLight(0xfff8eb, 0xcab59c, 1.65);
    scene.add(this.hemiLight);

    // Main warm fluorescent tube directional light angled slightly forward to flatter faces & skin
    this.mainLight = new THREE.DirectionalLight(0xfff6e0, 1.85);
    this.mainLight.position.set(1.6, 5.4, 5.6);
    this.mainLight.castShadow = true;
    this.mainLight.shadow.mapSize.set(1024, 1024);
    this.mainLight.shadow.camera.near = 1;
    this.mainLight.shadow.camera.far = 18;
    this.mainLight.shadow.camera.left = -8.5;
    this.mainLight.shadow.camera.right = 8.5;
    this.mainLight.shadow.camera.top = 6;
    this.mainLight.shadow.camera.bottom = -4;
    this.mainLight.shadow.bias = -0.0005;
    scene.add(this.mainLight);

    // Warm overhead tube fill centered above the fighting ring
    this.tubeFill = new THREE.PointLight(0xfff3d4, 3.2, 24);
    this.tubeFill.position.set(0, 4.9, 2.0);
    scene.add(this.tubeFill);

    // Soft front room-wall bounce fill so 3D characters' faces & skin match the bright hostel room
    this.frontBounce = new THREE.DirectionalLight(0xfff4e0, 1.05);
    this.frontBounce.position.set(-0.8, 2.0, 7.2);
    scene.add(this.frontBounce);

    // Warm sunset/evening glow from windows + clean cool rim light for crisp silhouettes
    this.duskRim = new THREE.DirectionalLight(0xfdba74, 0.85);
    this.duskRim.position.set(-5.8, 3.6, -3.2);
    scene.add(this.duskRim);

    const coolEdgeRim = new THREE.DirectionalLight(0x93c5fd, 0.7);
    coolEdgeRim.position.set(5.5, 4.0, -3.5);
    scene.add(coolEdgeRim);
  }

  private buildProceduralRoom(): void {
    // 1. Matte-beige ceramic tile floor with grout & soft specular reflection
    const { map: floorMap, bump: floorBump } = this.makeCeramicTileTextures();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMap,
      bumpMap: floorBump,
      bumpScale: 0.018,
      roughness: 0.48,
      metalness: 0.06,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 11), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.roomGroup.add(floor);

    // Painted/chalked circular arcade fighting ring on center tiled floor
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(2.85, 2.98, 48), ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.set(0, 0.015, 0.4);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.22, 36),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.set(0, 0.016, 0.4);

    const centerLine = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 5.7), ringMat);
    centerLine.rotation.x = -Math.PI / 2;
    centerLine.position.set(0, 0.015, 0.4);
    this.roomGroup.add(outerRing, innerRing, centerLine);

    // 2. Two-tone weathered hostel plaster walls (cream upper + tan/ochre dado band)
    const wallTex = this.makeTwoToneWallTexture();
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.86 });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(18, 6.2), wallMat);
    backWall.position.set(0, 3.1, -4.3);
    backWall.receiveShadow = true;
    this.roomGroup.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 6.2), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-8.6, 3.1, 1.0);
    this.roomGroup.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(11, 6.2), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(8.6, 3.1, 1.0);
    this.roomGroup.add(rightWall);

    // Off-white ceiling
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 11),
      new THREE.MeshStandardMaterial({ color: 0xcfc5b2, roughness: 0.9 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 6.0;
    this.roomGroup.add(ceiling);

    // Exposed surface electrical conduit pipes + switchboards + fuse box
    this.addConduitsAndSwitches();

    // 3. Fluorescent Tube Lights (ceiling + back-left wall)
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    const ceilTube = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.1, 0.16), tubeMat);
    ceilTube.position.set(-1.5, 5.9, 0.5);
    const wallTube = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.09, 0.1), tubeMat);
    wallTube.position.set(-3.8, 4.75, -4.22);
    this.roomGroup.add(ceilTube, wallTube);

    // 4. Classic 3-Blade Off-White Indian Ceiling Fan + Moving Soft Shadow
    this.addCeilingFan();

    // 5. Two Gridded Dusk Windows (left wall + back-center wall) & Fabric Curtains
    const duskTex = this.makeDuskSkyTexture();
    this.addWindow(new THREE.Vector3(-8.52, 3.4, -1.6), Math.PI / 2, 2.3, 1.6, duskTex, 0x88292f); // Maroon curtain
    this.addWindow(new THREE.Vector3(-0.3, 3.45, -4.24), 0, 2.0, 1.5, duskTex, 0x2c6b78); // Teal-blue curtain
    // Mustard-yellow curtain near back-left corner
    this.addCurtainPanel(-4.9, 3.4, -4.16, 0, 0.65, 2.0, 0xc48628);
    this.addCurtainPanel(-2.7, 3.4, -4.16, 0, 0.65, 2.0, 0xc48628);

    // 6. Left Wall Wooden Shelf (speakers + books) & Colorful Wall Posters
    this.addWallShelfAndPosters();

    // 7. Teal/Blue Steel Almirah with Suitcase & Boxes on Top (back-right wall)
    this.addAlmirah(2.3, -3.65);

    // 8. Clothesline Rope with Hanging T-Shirts & Yellow Towel (back-right)
    this.addClothesline(3.7, 3.55, -4.15);

    // 9. Exact 6 Iron-Frame Hostel Beds + Plaid Blankets + Under-Bed Boxes/Slippers + Nightstands + Roommate Props
    this.addSixHostelBedsAndProps();

    // 10. Right-Wall Dark Brown Washroom Door + Metal Handle + OCCUPIED Plaque + Chrome Jet Spray
    this.addWashroomDoor();
  }

  private addConduitsAndSwitches(): void {
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
    const hPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 16, 6), pipeMat);
    hPipe.rotation.z = Math.PI / 2;
    hPipe.position.set(0, 5.15, -4.26);
    const vPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 3.0, 6), pipeMat);
    vPipe.position.set(5.4, 3.65, -4.26);
    this.roomGroup.add(hPipe, vPipe);

    // White intercom / fuse box + switchboards
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 });
    const fuseBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.12), boxMat);
    fuseBox.position.set(5.4, 4.7, -4.22);
    const switch1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.06), boxMat);
    switch1.position.set(-1.7, 1.85, -4.25);
    const switch2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.06), boxMat);
    switch2.position.set(6.7, 2.55, -4.25);
    this.roomGroup.add(fuseBox, switch1, switch2);
  }

  private addCeilingFan(): void {
    const fanMat = new THREE.MeshStandardMaterial({ color: 0xe7e0d3, roughness: 0.45 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.65, 8), fanMat);
    rod.position.y = 0.32;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 12), fanMat);
    this.fanGroup.add(rod, hub);

    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.y = (i * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.03, 0.24), fanMat);
      blade.position.x = 0.88;
      pivot.add(blade);
      this.fanGroup.add(pivot);
    }
    this.fanGroup.position.set(2.5, 5.45, -0.4);
    this.roomGroup.add(this.fanGroup);

    this.fanShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 3.2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.08, depthWrite: false })
    );
    this.fanShadow.rotation.x = -Math.PI / 2;
    this.fanShadow.position.set(2.5, 0.02, -0.2);
    this.roomGroup.add(this.fanShadow);
  }

  private addWindow(
    pos: THREE.Vector3,
    rotY: number,
    w: number,
    h: number,
    duskTex: THREE.CanvasTexture,
    curtainColor: number
  ): void {
    const g = new THREE.Group();
    g.position.copy(pos);
    g.rotation.y = rotY;

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 })
    );
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: duskTex })
    );
    glass.position.z = 0.06;

    // Window grid bars
    const barMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.06), barMat);
    vBar.position.z = 0.07;
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.06), barMat);
    hBar.position.z = 0.07;

    g.add(frame, glass, vBar, hBar);
    this.roomGroup.add(g);

    // Flanking wrinkled curtains
    const offset = w / 2 + 0.15;
    if (rotY === 0) {
      this.addCurtainPanel(pos.x - offset, pos.y, pos.z + 0.1, 0, 0.45, h + 0.4, curtainColor);
      this.addCurtainPanel(pos.x + offset, pos.y, pos.z + 0.1, 0, 0.45, h + 0.4, curtainColor);
    } else {
      this.addCurtainPanel(pos.x + 0.12, pos.y, pos.z - offset, rotY, 0.55, h + 0.45, curtainColor);
      this.addCurtainPanel(pos.x + 0.12, pos.y, pos.z + offset, rotY, 0.55, h + 0.45, curtainColor);
    }
  }

  private addCurtainPanel(x: number, y: number, z: number, rotY: number, w: number, h: number, color: number): void {
    const bump = this.makeCreaseBump();
    const curtain = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.08),
      new THREE.MeshStandardMaterial({ color, bumpMap: bump, bumpScale: 0.04, roughness: 0.9 })
    );
    curtain.position.set(x, y, z);
    curtain.rotation.y = rotY;
    curtain.castShadow = true;
    this.roomGroup.add(curtain);
  }

  private addWallShelfAndPosters(): void {
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.08, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.75 })
    );
    shelf.position.set(-5.8, 3.35, -4.1);
    this.roomGroup.add(shelf);

    // Small speakers & books on shelf
    const spkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const spk1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.2), spkMat);
    spk1.position.set(-6.4, 3.55, -4.08);
    const spk2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.2), spkMat);
    spk2.position.set(-5.1, 3.55, -4.08);
    const books = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.24, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c })
    );
    books.position.set(-5.8, 3.51, -4.08);
    this.roomGroup.add(spk1, spk2, books);

    // Vintage/sports wall posters
    const posters: [number, number, number, number][] = [
      [-5.9, 4.05, -4.24, 0x1d4ed8],
      [-6.3, 2.75, -4.24, 0x991b1b],
      [-5.4, 2.75, -4.24, 0xe2e8f0],
      [-2.1, 3.4, -4.24, 0xd97706],
    ];
    for (const [px, py, pz, col] of posters) {
      const p = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.82, 0.02),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 })
      );
      p.position.set(px, py, pz);
      this.roomGroup.add(p);
    }
  }

  private addAlmirah(x: number, z: number): void {
    const almirahMat = new THREE.MeshStandardMaterial({ color: 0x2b6e78, roughness: 0.6, metalness: 0.2 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.9, 0.75), almirahMat);
    body.position.set(x, 1.45, z);
    body.castShadow = true;
    body.receiveShadow = true;
    this.roomGroup.add(body);

    // Suitcase + cardboard box stacked on top
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.42, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xa17c52, roughness: 0.9 })
    );
    box.position.set(x - 0.25, 3.11, z);
    const suitcase = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.3, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.7 })
    );
    suitcase.position.set(x + 0.32, 3.05, z);
    this.roomGroup.add(box, suitcase);
  }

  private addClothesline(x: number, y: number, z: number): void {
    const rope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 2.7, 6),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
    );
    rope.rotation.z = Math.PI / 2;
    rope.position.set(x + 1.35, y, z);
    this.roomGroup.add(rope);

    const items: [number, number, number][] = [
      [x + 0.35, 0xfacc15, 0.55], // Yellow towel
      [x + 1.0, 0x475569, 0.72],  // Grey shirt
      [x + 1.7, 0x64748b, 0.65],  // Dark trousers/shirt
      [x + 2.35, 0x38bdf8, 0.62], // Blue t-shirt
    ];
    for (const [ix, col, h] of items) {
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, h, 0.05),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 })
      );
      cloth.position.set(ix, y - h / 2, z);
      this.roomGroup.add(cloth);
    }
  }

  private addSixHostelBedsAndProps(): void {
    const plaidRed = this.makePlaidTexture('#b94a48', '#e7d8c9');
    const plaidGreen = this.makePlaidTexture('#2f6f4e', '#a7c4b5');
    const plaidYellow = this.makePlaidTexture('#ca8a04', '#fde68a');
    const plaidBlue = this.makePlaidTexture('#2563eb', '#bfdbfe');
    const plaidCream = this.makePlaidTexture('#a89078', '#f5f0e1');
    const plaidTeal = this.makePlaidTexture('#0f766e', '#99f6e4');

    // 1. Souvik (left front) + glowing mini skull lamp
    this.addIronBed(-6.8, -0.4, Math.PI / 2, plaidRed, true, true);
    this.addNightstand(-7.9, 1.0);
    const skull = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xe9d5ff })
    );
    skull.position.set(-7.9, 0.85, 1.0);
    this.roomGroup.add(skull);

    // 2. Atul (back-left) + vintage Indian Bhala leaning on left wall
    this.addIronBed(-4.5, -3.2, 0, plaidGreen, true, false);
    this.addNightstand(-5.7, -3.65);
    const bhala = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x92400e })
    );
    bhala.position.set(-5.05, 1.1, -4.05);
    bhala.rotation.z = -0.1;
    this.roomGroup.add(bhala);

    // 3. Arjun (back-center-left) + hanging hand wraps
    this.addIronBed(-2.0, -3.2, 0, plaidCream, true, true);
    const wraps = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.035, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    wraps.position.set(-2.6, 0.72, -3.85);
    this.roomGroup.add(wraps);

    // 4. Saptak (back-center-right) + cricket bat & red ball
    this.addIronBed(0.5, -3.2, 0, plaidTeal, true, false);
    const bat = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.92, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xeab308 })
    );
    bat.position.set(-5.35, 0.48, -3.9);
    bat.rotation.z = 0.16;
    const cBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xdc2626 })
    );
    cBall.position.set(0.5, 0.07, -2.55);
    this.roomGroup.add(bat, cBall);

    // 5. Anshu (back-right) + stitched football
    this.addIronBed(4.8, -3.2, 0, plaidBlue, true, true);
    const fBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc })
    );
    fBall.position.set(4.5, 0.17, -2.1);
    this.roomGroup.add(fBall);

    // 6. Rakshit (right front)
    this.addIronBed(7.2, 0.2, -Math.PI / 2, plaidYellow, true, false);
    this.addNightstand(7.9, -1.2);
  }

  private addIronBed(
    x: number,
    z: number,
    rotY: number,
    blanketTex: THREE.CanvasTexture,
    hasBox: boolean,
    hasSlippers: boolean
  ): void {
    const bed = new THREE.Group();
    bed.position.set(x, 0, z);
    bed.rotation.y = rotY;

    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.5 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 1.15), ironMat);
    frame.position.y = 0.32;
    frame.castShadow = true;

    const headRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 1.15), ironMat);
    headRail.position.set(-0.92, 0.43, 0);
    const footRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 1.15), ironMat);
    footRail.position.set(0.92, 0.33, 0);

    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(1.82, 0.14, 1.08),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 })
    );
    mattress.position.y = 0.42;

    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.16, 1.1),
      new THREE.MeshStandardMaterial({ map: blanketTex, roughness: 0.88 })
    );
    blanket.position.set(0.2, 0.45, 0);
    blanket.castShadow = true;

    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.13, 0.78),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
    );
    pillow.position.set(-0.62, 0.54, 0);

    bed.add(frame, headRail, footRail, mattress, blanket, pillow);

    if (hasBox) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 0.24, 0.52),
        new THREE.MeshStandardMaterial({ color: 0xa17c52, roughness: 0.9 })
      );
      box.position.set(0, 0.12, 0);
      bed.add(box);
    }
    if (hasSlippers) {
      const slipMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.1), slipMat);
      s1.position.set(-0.4, 0.02, 0.72);
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.1), slipMat);
      s2.position.set(-0.14, 0.02, 0.74);
      bed.add(s1, s2);
    }

    this.roomGroup.add(bed);
  }

  private addNightstand(x: number, z: number): void {
    const stand = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.65, 0.55),
      new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.8 })
    );
    stand.position.set(x, 0.32, z);
    stand.castShadow = true;
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 })
    );
    bottle.position.set(x, 0.77, z);
    this.roomGroup.add(stand, bottle);
  }

  private addWashroomDoor(): void {
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 2.8, 1.38),
      new THREE.MeshStandardMaterial({ color: 0x4a3022, roughness: 0.65 })
    );
    door.position.set(8.52, 1.4, -2.5);
    this.roomGroup.add(door);

    // Metal lever handle
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.05, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 })
    );
    handle.position.set(8.42, 1.3, -1.95);
    this.roomGroup.add(handle);

    // Coiled chrome jet spray beside door
    const jetNozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 })
    );
    jetNozzle.position.set(8.46, 1.25, -1.65);
    const hose = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.018, 6, 14),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6 })
    );
    hose.rotation.y = Math.PI / 2;
    hose.position.set(8.46, 1.04, -1.65);
    this.roomGroup.add(jetNozzle, hose);

    // OCCUPIED Plaque/Sign
    this.occupiedSignMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.62), this.occupiedSignMat);
    plaque.position.set(8.48, 2.25, -2.5);
    this.roomGroup.add(plaque);

    this.occupiedLight = new THREE.PointLight(0xef4444, 0, 3.5);
    this.occupiedLight.position.set(8.0, 2.25, -2.5);
    this.roomGroup.add(this.occupiedLight);
  }

  private buildDustMotes(scene: THREE.Scene): void {
    const geo = new THREE.SphereGeometry(0.025, 4, 4);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.4 });
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      const baseY = 0.8 + Math.random() * 3.5;
      mesh.position.set(-6.5 + Math.random() * 13, baseY, -2.5 + Math.random() * 2.5);
      scene.add(mesh);
      this.motes.push({ mesh, baseY, speed: 0.6 + Math.random() * 0.8, phase: Math.random() * Math.PI * 2 });
    }
  }

  private async tryLoadPhotoBackdrop(): Promise<void> {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => resolve(i);
      i.onerror = () => resolve(null);
      i.src = './arena/room_bg.jpg';
    });
    if (!img || img.naturalWidth === 0) return;

    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    // Seamless parallax-lit stage backdrop inside camera frame
    const bgPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(18.5, 10.4),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    bgPlane.position.set(0, 2.8, -4.6);

    // Transparent floor shadow catcher so fighters feel grounded inside the photo
    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 10),
      new THREE.ShadowMaterial({ opacity: 0.36 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.receiveShadow = true;

    this.photoGroup.add(bgPlane, shadowCatcher);
    this.hasPhotoBackdrop = true;
    if (this.activeArena === 'room6') {
      this.roomGroup.visible = false;
      this.photoGroup.visible = true;
    }
  }

  public getArena(): ArenaId {
    return this.activeArena;
  }

  public async setArena(id: ArenaId, onStatus?: (msg: string) => void): Promise<void> {
    this.activeArena = id;
    if (id === 'geonosis' && !this.geonosisLoaded) {
      onStatus?.('Loading Geonosis Arena...');
      await this.loadGeonosisArena();
      onStatus?.('');
    }
    const isGeo = id === 'geonosis' && this.geonosisLoaded;
    this.geonosisGroup.visible = isGeo;
    this.roomGroup.visible = !isGeo && !this.hasPhotoBackdrop;
    this.photoGroup.visible = !isGeo && this.hasPhotoBackdrop;
    for (const m of this.motes) m.mesh.visible = !isGeo && !this.lowGraphics;
    this.fanShadow.visible = !isGeo && !this.lowGraphics;
    this.occupiedLight.visible = !isGeo;
    this.applyBaseLighting();
  }

  private loadGeonosisArena(): Promise<void> {
    if (this.geonosisLoaded) return Promise.resolve();
    if (this.geonosisLoading) return this.geonosisLoading;
    const loader = new GLTFLoader();
    this.geonosisLoading = new Promise((resolve) => {
      loader.load(
        './models/geonosis_arena.glb',
        (gltf) => {
          const root = gltf.scene;
          // Normalize massive raw centimeter export (119,365 units) down so the open sandy pit spans ~19m wide!
          const GEO_SCALE = 0.00058;
          root.scale.setScalar(GEO_SCALE);
          root.updateMatrixWorld(true);

          // Seat the exact flat inner sand floor (Floor.002) at y = 0.0 and center open pit behind fighters!
          let floorNode: THREE.Object3D | null = null;
          root.traverse((obj) => {
            if (!floorNode && obj.name.startsWith('Floor.002')) floorNode = obj;
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = false;
              obj.receiveShadow = obj.name.startsWith('Floor');
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial) {
                  m.side = THREE.DoubleSide;
                  if (m.map) m.map.anisotropy = 4;
                }
              }
            }
          });
          // Fallback exact measured floor Y in Three.js Y-up (Blender z=751.841 -> y=751.841)
          const floorY = floorNode
            ? new THREE.Box3().setFromObject(floorNode).min.y
            : 751.841 * GEO_SCALE;
          // Measured offset puts front 3 execution posts behind camera (z > +10) & towering arches right behind fighters!
          root.position.set(1.2, -floorY - 0.02, 2.2);
          this.geonosisGroup.add(root);

          // Crisp subtle chalk/sand fighting ring on the Geonosis floor for clean arcade spacing
          const ringMat = new THREE.MeshBasicMaterial({
            color: 0xfde68a,
            transparent: true,
            opacity: 0.34,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const outerRing = new THREE.Mesh(new THREE.RingGeometry(2.9, 3.04, 48), ringMat);
          outerRing.rotation.x = -Math.PI / 2;
          outerRing.position.set(0, 0.025, 0.4);
          const centerLine = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 5.8), ringMat);
          centerLine.rotation.x = -Math.PI / 2;
          centerLine.position.set(0, 0.025, 0.4);
          this.geonosisGroup.add(outerRing, centerLine);

          this.geonosisLoaded = true;
          resolve();
        },
        undefined,
        () => {
          this.geonosisLoaded = false;
          this.activeArena = 'room6';
          resolve();
        }
      );
    });
    return this.geonosisLoading;
  }

  setLowGraphics(low: boolean): void {
    this.lowGraphics = low;
    this.mainLight.castShadow = !low;
    const isGeo = this.activeArena === 'geonosis' && this.geonosisLoaded;
    this.fanShadow.visible = !low && !isGeo;
    for (const m of this.motes) m.mesh.visible = !low && !isGeo;
  }

  setShadowsEnabled(enabled: boolean): void {
    this.mainLight.castShadow = enabled;
    this.fanShadow.visible = enabled;
  }

  setRakshitActive(active: boolean): void {
    this.occupiedSignMat.color.setHex(active ? 0xef4444 : 0xe2e8f0);
    this.occupiedLight.intensity = active ? 2.2 : 0;
  }

  public setLightingPreset(preset: 'daylight' | 'night'): void {
    this.lightingPreset = preset;
    this.applyBaseLighting();
  }

  public getLightingPreset(): 'daylight' | 'night' {
    return this.lightingPreset;
  }

  private applyBaseLighting(): void {
    const isNight = this.lightingPreset === 'night';
    const isGeo = this.activeArena === 'geonosis' && this.geonosisLoaded;
    if (isGeo) {
      if (isNight) {
        this.scene.background = new THREE.Color(0x2d1a24);
        this.scene.fog = new THREE.FogExp2(0x2d1a24, 0.011);
        this.hemiLight.color.setHex(0xfdba74);
        this.hemiLight.groundColor.setHex(0x5c3428);
        this.hemiLight.intensity = 1.25;
        this.mainLight.color.setHex(0xffd2a6);
        this.mainLight.intensity = 1.65;
        this.frontBounce.color.setHex(0xfed7aa);
        this.frontBounce.intensity = 0.92;
        this.duskRim.color.setHex(0x60a5fa);
        this.duskRim.intensity = 1.1;
        this.tubeFill.intensity = 0;
      } else {
        this.scene.background = new THREE.Color(0xd99262);
        this.scene.fog = new THREE.FogExp2(0xd99262, 0.0085);
        this.hemiLight.color.setHex(0xffedd5);
        this.hemiLight.groundColor.setHex(0xb46d46);
        this.hemiLight.intensity = 1.78;
        this.mainLight.color.setHex(0xfff1d6);
        this.mainLight.intensity = 2.15;
        this.frontBounce.color.setHex(0xfff4e0);
        this.frontBounce.intensity = 1.18;
        this.duskRim.color.setHex(0xf97316);
        this.duskRim.intensity = 1.05;
        this.tubeFill.intensity = 0;
      }
      return;
    }

    this.scene.background = new THREE.Color(0x0b0e19);
    this.scene.fog = null;
    if (isNight) {
      this.hemiLight.color.setHex(0xdbeafe);
      this.hemiLight.groundColor.setHex(0x64748b);
      this.hemiLight.intensity = 1.15;
      this.mainLight.color.setHex(0xfff1d6);
      this.mainLight.intensity = 1.45;
      this.frontBounce.color.setHex(0xcbd5e1);
      this.frontBounce.intensity = 0.8;
      this.duskRim.color.setHex(0x60a5fa);
      this.duskRim.intensity = 1.15;
      this.tubeFill.color.setHex(0xfef3c7);
      this.tubeFill.intensity = 3.4;
    } else {
      this.hemiLight.color.setHex(0xfff8eb);
      this.hemiLight.groundColor.setHex(0xcab59c);
      this.hemiLight.intensity = 1.65;
      this.mainLight.color.setHex(0xfff6e0);
      this.mainLight.intensity = 1.85;
      this.frontBounce.color.setHex(0xfff4e0);
      this.frontBounce.intensity = 1.05;
      this.duskRim.color.setHex(0xfdba74);
      this.duskRim.intensity = 0.85;
      this.tubeFill.color.setHex(0xfff3d4);
      this.tubeFill.intensity = 3.2;
    }
  }

  setSuperDim(dimmed: boolean, tintHex = 0xfff8eb): void {
    this.superDimActive = dimmed;
    if (!dimmed) {
      this.applyBaseLighting();
      return;
    }
    this.hemiLight.intensity = this.lightingPreset === 'night' ? 0.65 : 0.92;
    this.hemiLight.color.setHex(tintHex);
    this.mainLight.intensity = this.lightingPreset === 'night' ? 0.9 : 1.15;
    this.frontBounce.intensity = this.lightingPreset === 'night' ? 0.48 : 0.62;
  }

  update(dt: number): void {
    this.time += dt;
    this.fanGroup.rotation.y += dt * 2.2;
    this.fanShadow.rotation.z = -this.fanGroup.rotation.y;

    // Subtle tube-light flicker during Supers (Room 6 only)
    const isGeo = this.activeArena === 'geonosis' && this.geonosisLoaded;
    if (isGeo) {
      this.tubeFill.intensity = 0;
    } else if (this.superDimActive && !this.lowGraphics) {
      this.tubeFill.intensity = 2.6 + Math.sin(this.time * 45) * 0.45;
    } else {
      this.tubeFill.intensity = 3.2;
    }

    if (!this.lowGraphics) {
      for (const m of this.motes) {
        m.mesh.position.y = m.baseY + Math.sin(this.time * m.speed + m.phase) * 0.25;
      }
    }
  }

  private makeTwoToneWallTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    // Upper cream/beige plaster
    ctx.fillStyle = '#d9cdb4';
    ctx.fillRect(0, 0, 512, 395);
    // Lower tan/ochre dado band
    ctx.fillStyle = '#bfa87e';
    ctx.fillRect(0, 395, 512, 117);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, 392, 512, 4);
    // Faint plaster smudges & cracks
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(90, 72, 50, ${Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 24, 12);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeCeramicTileTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#b8a68e';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 18, 18);
    }
    ctx.strokeStyle = 'rgba(70, 58, 45, 0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, 128, 128);
    ctx.strokeRect(128, 0, 128, 128);
    ctx.strokeRect(0, 128, 128, 128);
    ctx.strokeRect(128, 128, 128, 128);

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(8, 5);

    const bump = new THREE.CanvasTexture(c);
    bump.wrapS = THREE.RepeatWrapping;
    bump.wrapT = THREE.RepeatWrapping;
    bump.repeat.set(8, 5);
    return { map, bump };
  }

  private makeDuskSkyTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#1e2b58');
    grad.addColorStop(0.6, '#4c4f8a');
    grad.addColorStop(1, '#c0846a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    // Distant building silhouettes + warm streetlight dots
    ctx.fillStyle = '#1e2438';
    ctx.fillRect(10, 130, 55, 126);
    ctx.fillRect(78, 105, 70, 151);
    ctx.fillRect(160, 145, 80, 111);
    ctx.fillStyle = '#fde047';
    for (let x = 22; x < 230; x += 28) {
      ctx.fillRect(x, 180 + (x % 3) * 14, 5, 5);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makePlaidTexture(base: string, stripe: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = stripe;
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 128; i += 24) {
      ctx.fillRect(i, 0, 8, 128);
      ctx.fillRect(0, i, 128, 8);
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeCreaseBump(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#c8c8c8';
    ctx.lineWidth = 4;
    for (let x = 16; x < 128; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 4, 128);
      ctx.stroke();
    }
    return new THREE.CanvasTexture(c);
  }
}
