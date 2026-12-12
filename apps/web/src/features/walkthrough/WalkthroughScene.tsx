import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import SunCalc from 'suncalc';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import type { FurnitureInst, PlanDocument, Room } from '@aih/shared';
import { playStep } from '@/lib/sound';
import { HouseView } from '@/three/HouseView';
import { findRoomAt, nearestDoor, resolveWalkCollision, stairHeightAt } from './collision';

export interface PeerAvatar {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
}

interface WalkthroughSceneProps {
  plan: PlanDocument;
  hour: number;
  flashlight: boolean;
  lampsOn: boolean;
  openDoors: Set<string>;
  graphics: 'low' | 'medium' | 'high';
  stereo: boolean;
  joyMove: { x: number; y: number };
  joyLook: { x: number; y: number };
  tourActive: boolean;
  tourPaused: boolean;
  tourIndex: number;
  peers: PeerAvatar[];
  fov: number;
  onHudUpdate: (info: {
    x: number;
    z: number;
    floor: number;
    yaw: number;
    room: Room | null;
    nearDoorId: string | null;
    targetFurniture: FurnitureInst | null;
    fps: number;
  }) => void;
  onPoseEmit?: (pose: { x: number; z: number; yaw: number }) => void;
  onTourNext?: (nextIdx: number) => void;
}

function SpinningFans({ plan }: { plan: PlanDocument }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const fans = useMemo(() => plan.furniture.filter((f) => f.procedural === 'fan'), [plan.furniture]);
  useFrame((_, delta) => {
    for (const g of refs.current) {
      if (g) g.rotation.y += delta * 6.5;
    }
  });
  return (
    <group>
      {fans.map((fan, i) => (
        <group
          key={fan.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          position={[fan.position.x, fan.floor * 3 + 2.75, fan.position.z]}
        >
          <mesh>
            <boxGeometry args={[1.1, 0.03, 0.1]} />
            <meshStandardMaterial color="#c6a15b" metalness={0.5} roughness={0.3} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <boxGeometry args={[1.1, 0.03, 0.1]} />
            <meshStandardMaterial color="#c6a15b" metalness={0.5} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function WalkthroughScene({
  plan,
  hour,
  flashlight,
  lampsOn,
  openDoors,
  graphics,
  stereo,
  joyMove,
  joyLook,
  tourActive,
  tourPaused,
  tourIndex,
  peers,
  fov,
  onHudUpdate,
  onPoseEmit,
  onTourNext,
}: WalkthroughSceneProps) {
  const { camera, gl, scene } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const baseFloorY = useRef(0);
  const velY = useRef(0);
  const hopOffset = useRef(0);
  const stepTimer = useRef(0);
  const hudTimer = useRef(0);
  const fpsFrames = useRef(0);
  const fpsAcc = useRef(0);
  const lastFps = useRef(60);
  const dragging = useRef(false);
  const lastPtr = useRef({ x: 0, y: 0 });
  const tourT = useRef(0);
  const spotRef = useRef<THREE.SpotLight>(null);
  const spotTarget = useMemo(() => new THREE.Object3D(), []);

  // Spawn just outside/inside main entrance or living room center
  useEffect(() => {
    const startX = plan.entrance ? plan.entrance.x - plan.entrance.dir.x * 1.4 : plan.plot.width / 2;
    const startZ = plan.entrance ? plan.entrance.y - plan.entrance.dir.y * 1.4 : plan.plot.depth / 2;
    camera.position.set(startX, 1.65, startZ);
    yawRef.current = 0;
    pitchRef.current = 0;
    baseFloorY.current = 0;
    scene.add(spotTarget);
    return () => {
      scene.remove(spotTarget);
    };
  }, [plan.id, plan.entrance, plan.plot.width, plan.plot.depth, camera, scene, spotTarget]);

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, [camera, fov]);

  // Keyboard & Mouse Look (Pointer Lock + fallback drag look)
  useEffect(() => {
    const dom = gl.domElement;
    const onDownKey = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
      if (e.code === 'Space' && hopOffset.current <= 0.01) velY.current = 3.2;
    };
    const onUpKey = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === dom) {
        yawRef.current -= e.movementX * 0.0022;
        pitchRef.current = Math.max(-1.35, Math.min(1.35, pitchRef.current - e.movementY * 0.0022));
      } else if (dragging.current) {
        const dx = e.clientX - lastPtr.current.x;
        const dy = e.clientY - lastPtr.current.y;
        lastPtr.current = { x: e.clientX, y: e.clientY };
        yawRef.current -= dx * 0.0035;
        pitchRef.current = Math.max(-1.35, Math.min(1.35, pitchRef.current - dy * 0.0035));
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      dragging.current = true;
      lastPtr.current = { x: e.clientX, y: e.clientY };
    };
    const onMouseUp = () => {
      dragging.current = false;
    };

    window.addEventListener('keydown', onDownKey);
    window.addEventListener('keyup', onUpKey);
    window.addEventListener('mousemove', onMouseMove);
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('keydown', onDownKey);
      window.removeEventListener('keyup', onUpKey);
      window.removeEventListener('mousemove', onMouseMove);
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [gl]);

  // Sun calculation for walkthrough time-of-day
  const sun = useMemo(() => {
    const d = new Date('2026-06-21T00:00:00+05:30');
    d.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0);
    const pos = SunCalc.getPosition(d, plan.location.lat, plan.location.lng);
    const r = 24;
    const alt = Math.max(-0.25, pos.altitude);
    return {
      x: r * Math.cos(alt) * Math.sin(pos.azimuth + Math.PI),
      y: Math.max(1.5, r * Math.sin(alt)),
      z: r * Math.cos(alt) * Math.cos(pos.azimuth + Math.PI),
      night: pos.altitude <= 0.04,
    };
  }, [hour, plan.location.lat, plan.location.lng]);

  // Tour waypoints (center of every room)
  const tourRooms = useMemo(() => plan.rooms.filter((r) => r.polygon.length >= 3), [plan.rooms]);

  useFrame(({ clock }, dt) => {
    const delta = Math.min(0.05, dt);
    fpsFrames.current += 1;
    fpsAcc.current += delta;
    if (fpsAcc.current >= 0.5) {
      lastFps.current = Math.round(fpsFrames.current / fpsAcc.current);
      fpsFrames.current = 0;
      fpsAcc.current = 0;
    }

    if (tourActive && !tourPaused && tourRooms.length > 0) {
      const targetRoom = tourRooms[tourIndex % tourRooms.length];
      const cx = targetRoom.polygon.reduce((s, p) => s + p.x, 0) / targetRoom.polygon.length;
      const cz = targetRoom.polygon.reduce((s, p) => s + p.y, 0) / targetRoom.polygon.length;
      const desired = new THREE.Vector3(cx, targetRoom.floor * 3 + 1.62, cz);
      camera.position.lerp(desired, delta * 1.4);
      const nextRoom = tourRooms[(tourIndex + 1) % tourRooms.length];
      const nx = nextRoom.polygon.reduce((s, p) => s + p.x, 0) / nextRoom.polygon.length;
      const nz = nextRoom.polygon.reduce((s, p) => s + p.y, 0) / nextRoom.polygon.length;
      camera.lookAt(nx, nextRoom.floor * 3 + 1.4, nz);
      tourT.current += delta;
      if (tourT.current > 4.2 && camera.position.distanceTo(desired) < 0.7) {
        tourT.current = 0;
        onTourNext?.((tourIndex + 1) % tourRooms.length);
      }
    } else {
      // Mobile right-stick look
      yawRef.current -= joyLook.x * delta * 2.2;
      pitchRef.current = Math.max(-1.35, Math.min(1.35, pitchRef.current - joyLook.y * delta * 1.6));

      const k = keys.current;
      const fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + joyMove.y;
      const strafe = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + joyMove.x;
      const running = Boolean(k.ShiftLeft || k.ShiftRight);
      const crouching = Boolean(k.KeyC || k.ControlLeft);

      const speed = running ? 5.2 : crouching ? 1.8 : 3.2;
      const sin = Math.sin(yawRef.current);
      const cos = Math.cos(yawRef.current);
      const moveX = (-sin * fwd + cos * strafe) * speed * delta;
      const moveZ = (-cos * fwd - sin * strafe) * speed * delta;

      const curFloor = Math.max(0, Math.round(baseFloorY.current / 3));
      const resolved = resolveWalkCollision(
        plan,
        { x: camera.position.x, z: camera.position.z },
        { x: camera.position.x + moveX, z: camera.position.z + moveZ },
        curFloor,
        openDoors,
      );

      // Stair height following
      const nextFloorY = stairHeightAt(plan, resolved.x, resolved.z, baseFloorY.current);
      baseFloorY.current = THREE.MathUtils.lerp(baseFloorY.current, nextFloorY, 0.2);

      // Hop physics
      if (hopOffset.current > 0 || velY.current > 0) {
        hopOffset.current += velY.current * delta;
        velY.current -= 9.8 * delta;
        if (hopOffset.current <= 0) {
          hopOffset.current = 0;
          velY.current = 0;
        }
      }

      const moving = Math.hypot(moveX, moveZ) > 0.004;
      const headBob = moving ? Math.sin(clock.getElapsedTime() * (running ? 13 : 8.5)) * 0.04 : 0;
      if (moving) {
        stepTimer.current += delta;
        if (stepTimer.current > (running ? 0.32 : 0.48)) {
          stepTimer.current = 0;
          playStep();
        }
      }

      const eyeH = crouching ? 1.05 : 1.65;
      camera.position.set(resolved.x, baseFloorY.current + eyeH + hopOffset.current + headBob, resolved.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yawRef.current;
      camera.rotation.x = pitchRef.current;
    }

    // Flashlight updates
    if (spotRef.current) {
      spotRef.current.position.copy(camera.position);
      const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
      spotTarget.position.copy(camera.position).add(dir.multiplyScalar(4));
      spotRef.current.target = spotTarget;
    }

    // Dual-viewport cardboard stereoscopic mode
    if (stereo) {
      const size = new THREE.Vector2();
      gl.getSize(size);
      gl.setScissorTest(true);
      const halfW = size.x / 2;
      const savedPos = camera.position.clone();
      const right = new THREE.Vector3(1, 0, 0).applyEuler(camera.rotation).multiplyScalar(0.032);

      camera.position.copy(savedPos).sub(right);
      gl.setViewport(0, 0, halfW, size.y);
      gl.setScissor(0, 0, halfW, size.y);
      gl.render(scene, camera);

      camera.position.copy(savedPos).add(right);
      gl.setViewport(halfW, 0, halfW, size.y);
      gl.setScissor(halfW, 0, halfW, size.y);
      gl.render(scene, camera);

      camera.position.copy(savedPos);
      gl.setScissorTest(false);
    } else {
      gl.setScissorTest(false);
      gl.setViewport(0, 0, gl.domElement.clientWidth, gl.domElement.clientHeight);
    }

    // HUD & peer pose broadcast throttled ~12Hz
    hudTimer.current += delta;
    if (hudTimer.current >= 0.08) {
      hudTimer.current = 0;
      const curFloor = Math.max(0, Math.round(baseFloorY.current / 3));
      const room = findRoomAt(plan, camera.position.x, camera.position.z, curFloor);
      const door = nearestDoor(plan, camera.position.x, camera.position.z, curFloor);
      const lookDir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
      let targetFurniture: FurnitureInst | null = null;
      let bestDist = 2.6;
      for (const f of plan.furniture.filter((x) => x.floor === curFloor)) {
        const toF = new THREE.Vector3(f.position.x - camera.position.x, 0, f.position.z - camera.position.z);
        const d = toF.length();
        if (d < bestDist && toF.normalize().dot(lookDir) > 0.72) {
          bestDist = d;
          targetFurniture = f;
        }
      }
      onHudUpdate({
        x: camera.position.x,
        z: camera.position.z,
        floor: curFloor,
        yaw: yawRef.current,
        room,
        nearDoorId: door?.opening.id ?? null,
        targetFurniture,
        fps: lastFps.current,
      });
      onPoseEmit?.({ x: camera.position.x, z: camera.position.z, yaw: yawRef.current });
    }
  }, stereo ? 1 : 0);

  return (
    <>
      <color attach="background" args={[sun.night ? '#060a14' : '#8db7d9']} />
      <fog attach="fog" args={[sun.night ? '#060a14' : '#9cc2e0', 18, 56]} />
      <ambientLight intensity={sun.night ? 0.28 : 0.62} />
      <hemisphereLight args={[sun.night ? '#263554' : '#fff0d4', '#1d2b3a', sun.night ? 0.3 : 0.55]} />
      <directionalLight
        position={[sun.x, sun.y, sun.z]}
        intensity={sun.night ? 0.25 : 1.75}
        color={hour > 16.5 || hour < 7.5 ? '#ffbe76' : '#fff7eb'}
        castShadow={graphics !== 'low'}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />

      <spotLight ref={spotRef} intensity={flashlight ? 14 : 0} distance={14} angle={0.45} penumbra={0.5} color="#fff7df" />

      <HouseView plan={plan} showCeilings openDoors={openDoors} lampsOn={lampsOn || sun.night} />
      <SpinningFans plan={plan} />

      {/* Multiplayer-lite peer avatars */}
      {peers.map((p) => (
        <group key={p.id} position={[p.x, 0.9, p.z]} rotation={[0, p.yaw, 0]}>
          <mesh>
            <capsuleGeometry args={[0.2, 1.1, 6, 12]} />
            <meshStandardMaterial color="#2EE6D6" emissive="#2EE6D6" emissiveIntensity={0.35} />
          </mesh>
        </group>
      ))}

      {graphics === 'high' && !stereo && (
        <EffectComposer multisampling={0}>
          <Bloom intensity={0.3} luminanceThreshold={0.85} mipmapBlur />
        </EffectComposer>
      )}
    </>
  );
}
