import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FilesetResolver, HandLandmarker, HandLandmarkerResult } from '@mediapipe/tasks-vision';
import { CONFIG } from '../constants';
import { AppMode, AppState } from '../types';

interface Scene3DProps {
  newImages: FileList | null;
  onLoaded: () => void;
}

class Particle {
  mesh: THREE.Mesh | THREE.Group;
  type: string;
  isDust: boolean;
  posTree: THREE.Vector3;
  posScatter: THREE.Vector3;
  baseScale: number;
  spinSpeed: THREE.Vector3;
  id: number;

  constructor(mesh: THREE.Mesh | THREE.Group, type: string, isDust = false, id: number) {
    this.mesh = mesh;
    this.type = type;
    this.isDust = isDust;
    this.id = id;
    
    this.posTree = new THREE.Vector3();
    this.posScatter = new THREE.Vector3();
    this.baseScale = mesh.scale.x;

    const speedMult = (type === 'PHOTO') ? 0.3 : 2.0;
    this.spinSpeed = new THREE.Vector3(
      (Math.random() - 0.5) * speedMult,
      (Math.random() - 0.5) * speedMult,
      (Math.random() - 0.5) * speedMult
    );

    this.calculatePositions();
  }

  calculatePositions() {
    // Tree: Spiral
    const h = CONFIG.particles.treeHeight;
    const halfH = h / 2;
    let t = Math.random();
    t = Math.pow(t, 0.8);
    const y = (t * h) - halfH;
    let rMax = CONFIG.particles.treeRadius * (1.0 - t);
    if (rMax < 0.5) rMax = 0.5;
    const angle = t * 50 * Math.PI + Math.random() * Math.PI;
    const r = rMax * (0.8 + Math.random() * 0.4);
    this.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);

    // Scatter: Sphere
    let rScatter = this.isDust ? (12 + Math.random() * 20) : (8 + Math.random() * 12);
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    this.posScatter.set(
      rScatter * Math.sin(phi) * Math.cos(theta),
      rScatter * Math.sin(phi) * Math.sin(theta),
      rScatter * Math.cos(phi)
    );
  }

  update(dt: number, elapsedTime: number, mode: AppMode, focusTargetMesh: THREE.Object3D | null, camera: THREE.Camera, mainGroupMatrix: THREE.Matrix4) {
    let target = this.posTree;

    if (mode === AppMode.SCATTER) {
      target = this.posScatter;
    } else if (mode === AppMode.FOCUS) {
      if (this.mesh === focusTargetMesh) {
        const desiredWorldPos = new THREE.Vector3(0, 2, 35);
        const invMatrix = new THREE.Matrix4().copy(mainGroupMatrix).invert();
        target = desiredWorldPos.applyMatrix4(invMatrix);
      } else {
        target = this.posScatter;
      }
    }

    // Move
    const lerpSpeed = (mode === AppMode.FOCUS && this.mesh === focusTargetMesh) ? 5.0 : 2.0;
    this.mesh.position.lerp(target, lerpSpeed * dt);

    // Rotate
    if (mode === AppMode.SCATTER) {
      this.mesh.rotation.x += this.spinSpeed.x * dt;
      this.mesh.rotation.y += this.spinSpeed.y * dt;
      this.mesh.rotation.z += this.spinSpeed.z * dt;
    } else if (mode === AppMode.TREE) {
      this.mesh.rotation.x = THREE.MathUtils.lerp(this.mesh.rotation.x, 0, dt);
      this.mesh.rotation.z = THREE.MathUtils.lerp(this.mesh.rotation.z, 0, dt);
      this.mesh.rotation.y += 0.5 * dt;
    }

    if (mode === AppMode.FOCUS && this.mesh === focusTargetMesh) {
      this.mesh.lookAt(camera.position);
    }

    // Scale
    let s = this.baseScale;
    if (this.isDust) {
      s = this.baseScale * (0.8 + 0.4 * Math.sin(elapsedTime * 4 + this.id));
      if (mode === AppMode.TREE) s = 0;
    } else if (mode === AppMode.SCATTER && this.type === 'PHOTO') {
      s = this.baseScale * 2.5;
    } else if (mode === AppMode.FOCUS) {
      if (this.mesh === focusTargetMesh) s = 4.5;
      else s = this.baseScale * 0.8;
    }

    this.mesh.scale.lerp(new THREE.Vector3(s, s, s), 4 * dt);
  }
}

export const Scene3D: React.FC<Scene3DProps> = ({ newImages, onLoaded }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stateRef = useRef<AppState>({
    mode: AppMode.TREE,
    focusIndex: -1,
    focusTarget: null,
    hand: { detected: false, x: 0, y: 0 },
    rotation: { x: 0, y: 0 }
  });
  const particlesRef = useRef<Particle[]>([]);
  const photoGroupRef = useRef<THREE.Group>(new THREE.Group());
  
  // Refs for ThreeJS objects to access them in cleanup/logic
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const mainGroupRef = useRef<THREE.Group | null>(null);

  // Initialize Scene
  useEffect(() => {
    if (!containerRef.current) return;

    // --- THREE JS SETUP ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.colors.bg);
    scene.fog = new THREE.FogExp2(CONFIG.colors.bg, 0.01);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 2, CONFIG.camera.z);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ReinhardToneMapping;
    renderer.toneMappingExposure = 2.2;
    containerRef.current.appendChild(renderer.domElement);

    const mainGroup = new THREE.Group();
    scene.add(mainGroup);
    mainGroupRef.current = mainGroup;

    // --- ENVIRONMENT & LIGHTS ---
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;

    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambient);
    const innerLight = new THREE.PointLight(0xffaa00, 2, 20);
    innerLight.position.set(0, 5, 0);
    mainGroup.add(innerLight);
    const spotGold = new THREE.SpotLight(0xffcc66, 1200);
    spotGold.position.set(30, 40, 40);
    scene.add(spotGold);
    const spotBlue = new THREE.SpotLight(0x6688ff, 600);
    spotBlue.position.set(-30, 20, -30);
    scene.add(spotBlue);

    // --- POST PROCESSING ---
    const renderScene = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.5, 0.4, 0.85);
    bloomPass.threshold = 0.7;
    bloomPass.strength = 0.45;
    bloomPass.radius = 0.4;
    const composer = new EffectComposer(renderer);
    composer.addPass(renderScene);
    composer.addPass(bloomPass);

    // --- ASSETS ---
    const createCaneTexture = () => {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 128, 128);
        ctx.fillStyle = '#880000';
        ctx.beginPath();
        for (let i = -128; i < 256; i += 32) {
          ctx.moveTo(i, 0); ctx.lineTo(i + 32, 128); ctx.lineTo(i + 16, 128); ctx.lineTo(i - 16, 0);
        }
        ctx.fill();
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(3, 3);
      return t;
    };
    const caneTexture = createCaneTexture();

    // --- PARTICLES ---
    const sphereGeo = new THREE.SphereGeometry(0.5, 32, 32);
    const boxGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 0.3, 0),
      new THREE.Vector3(0.1, 0.5, 0), new THREE.Vector3(0.3, 0.4, 0)
    ]);
    const candyGeo = new THREE.TubeGeometry(curve, 16, 0.08, 8, false);

    const goldMat = new THREE.MeshStandardMaterial({
      color: CONFIG.colors.champagneGold, metalness: 1.0, roughness: 0.1,
      envMapIntensity: 2.0, emissive: 0x443300, emissiveIntensity: 0.3
    });
    const greenMat = new THREE.MeshStandardMaterial({
      color: CONFIG.colors.deepGreen, metalness: 0.2, roughness: 0.8,
      emissive: 0x002200, emissiveIntensity: 0.2
    });
    const redMat = new THREE.MeshPhysicalMaterial({
      color: CONFIG.colors.accentRed, metalness: 0.3, roughness: 0.2, clearcoat: 1.0,
      emissive: 0x330000
    });
    const candyMat = new THREE.MeshStandardMaterial({ map: caneTexture, roughness: 0.4 });

    for (let i = 0; i < CONFIG.particles.count; i++) {
      const rand = Math.random();
      let mesh, type;
      if (rand < 0.40) { mesh = new THREE.Mesh(boxGeo, greenMat); type = 'BOX'; }
      else if (rand < 0.70) { mesh = new THREE.Mesh(boxGeo, goldMat); type = 'GOLD_BOX'; }
      else if (rand < 0.92) { mesh = new THREE.Mesh(sphereGeo, goldMat); type = 'GOLD_SPHERE'; }
      else if (rand < 0.97) { mesh = new THREE.Mesh(sphereGeo, redMat); type = 'RED'; }
      else { mesh = new THREE.Mesh(candyGeo, candyMat); type = 'CANE'; }

      const s = 0.4 + Math.random() * 0.5;
      mesh.scale.set(s, s, s);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      mainGroup.add(mesh);
      particlesRef.current.push(new Particle(mesh, type, false, i));
    }

    // Star
    const starGeo = new THREE.OctahedronGeometry(1.2, 0);
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xffdd88, emissive: 0xffaa00, emissiveIntensity: 1.0, metalness: 1.0, roughness: 0
    });
    const star = new THREE.Mesh(starGeo, starMat);
    star.position.set(0, CONFIG.particles.treeHeight / 2 + 1.2, 0);
    mainGroup.add(star);

    // Dust
    const dustGeo = new THREE.TetrahedronGeometry(0.08, 0);
    const dustMat = new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.8 });
    for (let i = 0; i < CONFIG.particles.dustCount; i++) {
      const mesh = new THREE.Mesh(dustGeo, dustMat);
      mesh.scale.setScalar(0.5 + Math.random());
      mainGroup.add(mesh);
      particlesRef.current.push(new Particle(mesh, 'DUST', true, i + 5000));
    }

    mainGroup.add(photoGroupRef.current);

    // Default Photo
    const createDefaultPhoto = () => {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 512;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = '#eebb66'; ctx.lineWidth = 15; ctx.strokeRect(20, 20, 472, 472);
        ctx.font = '500 60px Times New Roman'; ctx.fillStyle = '#eebb66';
        ctx.textAlign = 'center';
        ctx.fillText("JOYEUX", 256, 230);
        ctx.fillText("NOEL", 256, 300);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      addPhotoToScene(tex);
    };
    
    // --- HELPERS ---
    const addPhotoToScene = (texture: THREE.Texture) => {
        const frameGeo = new THREE.BoxGeometry(1.4, 1.4, 0.05);
        const frameMat = new THREE.MeshStandardMaterial({ color: CONFIG.colors.champagneGold, metalness: 1.0, roughness: 0.1 });
        const frame = new THREE.Mesh(frameGeo, frameMat);
        const photoGeo = new THREE.PlaneGeometry(1.2, 1.2);
        const photoMat = new THREE.MeshBasicMaterial({ map: texture });
        const photo = new THREE.Mesh(photoGeo, photoMat);
        photo.position.z = 0.04;
        const group = new THREE.Group();
        group.add(frame); group.add(photo);
        const s = 0.8; group.scale.set(s, s, s);
        
        photoGroupRef.current.add(group);
        particlesRef.current.push(new Particle(group, 'PHOTO', false, Date.now() + Math.random()));
    };

    createDefaultPhoto();
    
    // Expose addPhoto function to the ref logic (indirectly via newImages prop)
    (window as any).addPhotoToScene = addPhotoToScene;

    // --- ANIMATION LOOP ---
    const clock = new THREE.Clock();
    
    const animate = () => {
      requestAnimationFrame(animate);
      const dt = clock.getDelta();
      const st = stateRef.current;

      // Rotation Logic
      if (st.mode === AppMode.SCATTER && st.hand.detected) {
        const targetRotY = st.hand.x * Math.PI * 0.9;
        const targetRotX = st.hand.y * Math.PI * 0.25;
        st.rotation.y += (targetRotY - st.rotation.y) * 3.0 * dt;
        st.rotation.x += (targetRotX - st.rotation.x) * 3.0 * dt;
      } else {
        if (st.mode === AppMode.TREE) {
          st.rotation.y += 0.3 * dt;
          st.rotation.x += (0 - st.rotation.x) * 2.0 * dt;
        } else {
          st.rotation.y += 0.1 * dt;
        }
      }

      mainGroup.rotation.y = st.rotation.y;
      mainGroup.rotation.x = st.rotation.x;

      particlesRef.current.forEach(p => p.update(dt, clock.elapsedTime, st.mode, st.focusTarget, camera, mainGroup.matrixWorld));
      composer.render();
    };

    animate();
    onLoaded();

    // Resize Handler
    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      composer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      containerRef.current?.removeChild(renderer.domElement);
      renderer.dispose();
      (window as any).addPhotoToScene = null;
    };
  }, []); // Run only once

  // --- MEDIAPIPE INIT ---
  useEffect(() => {
    let handLandmarker: HandLandmarker | null = null;
    let animationFrameId: number;

    const setupMediaPipe = async () => {
      try {
        // IMPORTANT: For intranet/offline, copy node_modules/@mediapipe/tasks-vision/wasm to public/wasm
        const vision = await FilesetResolver.forVisionTasks(
          "/wasm" // Point to local WASM files in public folder
        );
        
        handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            // UPDATED: Point to local model file. You must download this file to public/models/hand_landmarker.task
            modelAssetPath: "/models/hand_landmarker.task",
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numHands: 1
        });

        if (navigator.mediaDevices?.getUserMedia && videoRef.current) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true });
          videoRef.current.srcObject = stream;
          videoRef.current.addEventListener("loadeddata", predictWebcam);
        }
      } catch (err) {
        console.warn("MediaPipe failed to load. Ensure WASM files are in /public/wasm and the model file is in /public/models/hand_landmarker.task", err);
      }
    };

    let lastVideoTime = -1;
    const predictWebcam = () => {
      if (videoRef.current && handLandmarker && videoRef.current.currentTime !== lastVideoTime) {
        lastVideoTime = videoRef.current.currentTime;
        const result = handLandmarker.detectForVideo(videoRef.current, performance.now());
        processGestures(result);
      }
      animationFrameId = requestAnimationFrame(predictWebcam);
    };

    const processGestures = (result: HandLandmarkerResult) => {
      const st = stateRef.current;
      if (result.landmarks && result.landmarks.length > 0) {
        st.hand.detected = true;
        const lm = result.landmarks[0];
        st.hand.x = (lm[9].x - 0.5) * 2;
        st.hand.y = (lm[9].y - 0.5) * 2;

        const thumb = lm[4]; const index = lm[8]; const wrist = lm[0];
        const pinchDist = Math.hypot(thumb.x - index.x, thumb.y - index.y);
        const tips = [lm[8], lm[12], lm[16], lm[20]];
        let avgDist = 0;
        tips.forEach(t => avgDist += Math.hypot(t.x - wrist.x, t.y - wrist.y));
        avgDist /= 4;

        if (pinchDist < 0.05) {
          if (st.mode !== AppMode.FOCUS) {
            st.mode = AppMode.FOCUS;
            const photos = particlesRef.current.filter(p => p.type === 'PHOTO');
            if (photos.length) {
                // Find a random photo or cycle
                st.focusTarget = photos[Math.floor(Math.random() * photos.length)].mesh;
            }
          }
        } else if (avgDist < 0.25) {
          st.mode = AppMode.TREE;
          st.focusTarget = null;
        } else if (avgDist > 0.4) {
          st.mode = AppMode.SCATTER;
          st.focusTarget = null;
        }
      } else {
        st.hand.detected = false;
      }
    };

    setupMediaPipe();

    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      if (handLandmarker) handLandmarker.close();
    };
  }, []);

  // --- HANDLE NEW IMAGES ---
  useEffect(() => {
    if (newImages && (window as any).addPhotoToScene) {
      Array.from(newImages).forEach(f => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (ev.target?.result) {
            new THREE.TextureLoader().load(ev.target.result as string, (t) => {
              t.colorSpace = THREE.SRGBColorSpace;
              (window as any).addPhotoToScene(t);
            });
          }
        }
        reader.readAsDataURL(f);
      });
    }
  }, [newImages]);

  return (
    <>
      <div ref={containerRef} className="absolute inset-0 z-0" />
      <video ref={videoRef} autoPlay playsInline muted className="hidden" />
    </>
  );
};