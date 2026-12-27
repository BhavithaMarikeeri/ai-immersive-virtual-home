import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import SunCalc from 'suncalc';
import { useFrame, useThree } from '@react-three/fiber';
import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import type { FurnitureInst, PlanDocument, Room } from '@aih/shared';
import { playStep } from '@/lib/sound';
import { HouseView } from '@/three/HouseView';
import { findRoomAt, getFloorSpec, nearestDoor, nearestFloorLevel, resolveWalkCollision, roomInteriorPoint, supportedFloorY } from './collision';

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
  moveSpeed: number;
  mouseSensitivity: number;
  resetCounter: number;
  joyMove: { x: number; y: number };
  joyLook: { x: number; y: number };
  tourActive: boolean;
  tourPaused: boolean;
  tourIndex: number;
  peers: PeerAvatar[];
  fov: number;
  mode: 'walk' | 'edit' | 'paint';
  activeFloor: number;
  teleportRoomId: string | null;
  selectedFurnitureId: string | null;
  selectedRoomId: string | null;
  selectedWallId: string | null;
  collidingIds: Set<string>;
  transformMode: 'translate' | 'rotate' | 'scale';
  transformSnap: number;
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
  onPointerLockChange?: (locked: boolean) => void;
  onPoseEmit?: (pose: { x: number; z: number; yaw: number }) => void;
  onTourNext?: (nextIdx: number) => void;
  onSelectFurniture?: (id: string) => void;
  onSelectRoom?: (id: string) => void;
  onSelectWall?: (id: string) => void;
  onTransformFurniture?: (id: string, pos: { x: number; y: number; z: number }, rotation: number, scale: { x: number; y: number; z: number }) => boolean | void;
}

function SpinningFans({ plan }: { plan: PlanDocument }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const fans = useMemo(() => plan.furniture.filter((f) => f.procedural === 'fan'), [plan.furniture]);
  useFrame((_, delta) => {
    for (const g of refs.current) {
      if (g) g.rotation.y += delta * 6.0;
    }
  });
  return (
    <group>
      {fans.map((fan, i) => {
        const fs = getFloorSpec(plan, fan.floor);
        return (
          <group
            key={fan.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            position={[fan.position.x, fs.elevation + fs.height - 0.25, fan.position.z]}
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
        );
      })}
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
  moveSpeed,
  mouseSensitivity,
  resetCounter,
  joyMove,
  joyLook,
  tourActive,
  tourPaused,
  tourIndex,
  peers,
  fov,
  mode,
  activeFloor,
  teleportRoomId,
  selectedFurnitureId,
  selectedRoomId,
  selectedWallId,
  collidingIds,
  transformMode,
  transformSnap,
  onHudUpdate,
  onPointerLockChange,
  onPoseEmit,
  onTourNext,
  onSelectFurniture,
  onSelectRoom,
  onSelectWall,
  onTransformFurniture,
}: WalkthroughSceneProps) {
  const { camera, gl, scene } = useThree();
  const planRef = useRef(plan);
  planRef.current = plan;
  const keys = useRef<Record<string, boolean>>({});
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const baseFloorY = useRef(0);
  const velXZ = useRef({ x: 0, z: 0 });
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
  const sensRef = useRef(mouseSensitivity);
  sensRef.current = mouseSensitivity;
  const previousActiveFloor = useRef<number | null>(null);
  const previousResetCounter = useRef(resetCounter);
  const previousTeleportRoom = useRef<string | null>(null);

  // Reset only for an explicit reset or a new project/layout; paint/furniture edits preserve the view.
  useEffect(() => {
    const currentPlan = planRef.current;
    const startX = currentPlan.entrance ? currentPlan.entrance.x - currentPlan.entrance.dir.x * 1.4 : currentPlan.plot.width / 2;
    const startZ = currentPlan.entrance ? currentPlan.entrance.y - currentPlan.entrance.dir.y * 1.4 : currentPlan.plot.depth / 2;
    const groundY = getFloorSpec(currentPlan, 0).elevation;
    camera.position.set(startX, groundY + 1.65, startZ);
    const firstRoom = currentPlan.rooms.find((room) => room.floor === 0);
    const target = firstRoom ? roomInteriorPoint(firstRoom) : { x: currentPlan.plot.width / 2, z: currentPlan.plot.depth / 2 };
    yawRef.current = Math.atan2(-(target.x - startX), -(target.z - startZ));
    pitchRef.current = 0;
    baseFloorY.current = groundY;
    velXZ.current = { x: 0, z: 0 };
    hopOffset.current = 0;
    velY.current = 0;
    scene.add(spotTarget);
    return () => {
      scene.remove(spotTarget);
    };
  }, [plan.id, plan.entrance?.x, plan.entrance?.y, plan.entrance?.dir.x, plan.entrance?.dir.y, plan.plot.width, plan.plot.depth, resetCounter, camera, scene, spotTarget]);

  useEffect(() => {
    if (previousResetCounter.current !== resetCounter) {
      previousResetCounter.current = resetCounter;
      previousActiveFloor.current = activeFloor;
      return;
    }
    if (previousActiveFloor.current === null) {
      previousActiveFloor.current = activeFloor;
      if (activeFloor === 0) return;
    } else if (previousActiveFloor.current === activeFloor) return;
    previousActiveFloor.current = activeFloor;
    const currentPlan = planRef.current;
    const room = currentPlan.rooms.filter((item) => item.floor === activeFloor).sort((a, b) => b.polygon.length - a.polygon.length)[0];
    if (!room) return;
    const destination = roomInteriorPoint(room);
    baseFloorY.current = getFloorSpec(currentPlan, activeFloor).elevation;
    camera.position.set(destination.x, baseFloorY.current + 1.65, destination.z);
    velXZ.current = { x: 0, z: 0 };
    hopOffset.current = 0;
  }, [activeFloor, plan.rooms, plan.floors, camera, resetCounter]);

  useEffect(() => {
    if (!teleportRoomId || previousTeleportRoom.current === teleportRoomId) return;
    previousTeleportRoom.current = teleportRoomId;
    const currentPlan = planRef.current;
    const room = currentPlan.rooms.find((item) => item.id === teleportRoomId);
    if (!room) return;
    const destination = roomInteriorPoint(room);
    baseFloorY.current = getFloorSpec(currentPlan, room.floor).elevation;
    camera.position.set(destination.x, baseFloorY.current + 1.65, destination.z);
    velXZ.current = { x: 0, z: 0 };
    hopOffset.current = 0;
  }, [teleportRoomId, plan.rooms, plan.floors, camera]);

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, [camera, fov]);

  // Ensure viewport restores cleanly when leaving stereo mode
  useEffect(() => {
    if (!stereo) {
      gl.setScissorTest(false);
      gl.setViewport(0, 0, gl.domElement.clientWidth, gl.domElement.clientHeight);
    }
  }, [stereo, gl]);

  // Keyboard, mouse look, and pointer-lock listeners
  useEffect(() => {
    const dom = gl.domElement;
    const onDownKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (mode !== 'walk') return;
      keys.current[e.code] = true;
      if (e.code === 'Space' && hopOffset.current <= 0.01) velY.current = 3.1;
    };
    const onUpKey = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    const onBlur = () => {
      keys.current = {};
      dragging.current = false;
    };
    const onPointerLock = () => {
      onPointerLockChange?.(document.pointerLockElement === dom);
    };
    const onPointerLockErr = () => {
      onPointerLockChange?.(false);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (mode !== 'walk') return;
      const s = sensRef.current;
      if (document.pointerLockElement === dom) {
        yawRef.current -= e.movementX * 0.0022 * s;
        pitchRef.current = Math.max(-1.32, Math.min(1.32, pitchRef.current - e.movementY * 0.0022 * s));
      } else if (dragging.current) {
        const dx = e.clientX - lastPtr.current.x;
        const dy = e.clientY - lastPtr.current.y;
        lastPtr.current = { x: e.clientX, y: e.clientY };
        yawRef.current -= dx * 0.0038 * s;
        pitchRef.current = Math.max(-1.32, Math.min(1.32, pitchRef.current - dy * 0.0038 * s));
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (mode !== 'walk') return;
      dragging.current = true;
      lastPtr.current = { x: e.clientX, y: e.clientY };
    };
    const onMouseUp = () => {
      dragging.current = false;
    };

    window.addEventListener('keydown', onDownKey);
    window.addEventListener('keyup', onUpKey);
    window.addEventListener('blur', onBlur);
    window.addEventListener('mousemove', onMouseMove);
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    document.addEventListener('pointerlockchange', onPointerLock);
    document.addEventListener('pointerlockerror', onPointerLockErr);
    return () => {
      window.removeEventListener('keydown', onDownKey);
      window.removeEventListener('keyup', onUpKey);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousemove', onMouseMove);
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerlockchange', onPointerLock);
      document.removeEventListener('pointerlockerror', onPointerLockErr);
    };
  }, [gl, mode, onPointerLockChange]);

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

    if (mode === 'walk' && tourActive && !tourPaused && tourRooms.length > 0) {
      const targetRoom = tourRooms[tourIndex % tourRooms.length];
      const fs = getFloorSpec(plan, targetRoom.floor);
      const cx = targetRoom.polygon.reduce((s, p) => s + p.x, 0) / targetRoom.polygon.length;
      const cz = targetRoom.polygon.reduce((s, p) => s + p.y, 0) / targetRoom.polygon.length;
      const desired = new THREE.Vector3(cx, fs.elevation + 1.62, cz);
      camera.position.lerp(desired, delta * 1.4);
      const nextRoom = tourRooms[(tourIndex + 1) % tourRooms.length];
      const nfs = getFloorSpec(plan, nextRoom.floor);
      const nx = nextRoom.polygon.reduce((s, p) => s + p.x, 0) / nextRoom.polygon.length;
      const nz = nextRoom.polygon.reduce((s, p) => s + p.y, 0) / nextRoom.polygon.length;
      camera.lookAt(nx, nfs.elevation + 1.4, nz);
      baseFloorY.current = fs.elevation;
      tourT.current += delta;
      if (tourT.current > 4.2 && camera.position.distanceTo(desired) < 0.7) {
        tourT.current = 0;
        onTourNext?.((tourIndex + 1) % tourRooms.length);
      }
    } else if (mode === 'walk') {
      yawRef.current -= joyLook.x * delta * 2.2 * mouseSensitivity;
      pitchRef.current = Math.max(-1.32, Math.min(1.32, pitchRef.current - joyLook.y * delta * 1.6 * mouseSensitivity));

      const k = keys.current;
      let fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + joyMove.y;
      let strafe = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + joyMove.x;
      const mag = Math.hypot(fwd, strafe);
      if (mag > 1) {
        fwd /= mag;
        strafe /= mag;
      }
      const running = Boolean(k.ShiftLeft || k.ShiftRight);
      const crouching = Boolean(k.KeyC || k.ControlLeft);

      const maxSpeed = (running ? 5.2 : crouching ? 1.8 : 3.2) * moveSpeed;
      const sin = Math.sin(yawRef.current);
      const cos = Math.cos(yawRef.current);
      const targetVx = (-sin * fwd + cos * strafe) * maxSpeed;
      const targetVz = (-cos * fwd - sin * strafe) * maxSpeed;

      // Smooth damped acceleration & deceleration
      const smooth = 1 - Math.exp(-12 * delta);
      velXZ.current.x = THREE.MathUtils.lerp(velXZ.current.x, targetVx, smooth);
      velXZ.current.z = THREE.MathUtils.lerp(velXZ.current.z, targetVz, smooth);

      const moveX = velXZ.current.x * delta;
      const moveZ = velXZ.current.z * delta;
      const curFloor = nearestFloorLevel(plan, baseFloorY.current);

      const resolved = resolveWalkCollision(
        plan,
        { x: camera.position.x, z: camera.position.z },
        { x: camera.position.x + moveX, z: camera.position.z + moveZ },
        curFloor,
        openDoors,
      );

      // Floor detection + directional stair interpolation + gravity drop
      const targetGround = supportedFloorY(plan, resolved.x, resolved.z, baseFloorY.current);
      const floorRate = targetGround < baseFloorY.current ? 0.14 : 0.24;
      baseFloorY.current = THREE.MathUtils.lerp(baseFloorY.current, targetGround, floorRate);

      // Hop physics
      if (hopOffset.current > 0 || velY.current > 0) {
        hopOffset.current += velY.current * delta;
        velY.current -= 9.8 * delta;
        if (hopOffset.current <= 0) {
          hopOffset.current = 0;
          velY.current = 0;
        }
      }

      const speedNow = Math.hypot(velXZ.current.x, velXZ.current.z);
      const headBob = speedNow > 0.25 ? Math.sin(clock.getElapsedTime() * (running ? 12.5 : 8.2)) * 0.032 : 0;
      if (speedNow > 0.35) {
        stepTimer.current += delta;
        if (stepTimer.current > (running ? 0.32 : 0.48) / Math.max(0.5, moveSpeed)) {
          stepTimer.current = 0;
          playStep();
        }
      }

      const eyeH = crouching ? 1.05 : 1.65;
      camera.position.set(resolved.x, baseFloorY.current + eyeH + hopOffset.current + headBob, resolved.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yawRef.current;
      camera.rotation.x = pitchRef.current;
    } else {
      keys.current = {};
      velXZ.current = { x: 0, z: 0 };
    }

    if (spotRef.current) {
      spotRef.current.position.copy(camera.position);
      const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
      spotTarget.position.copy(camera.position).add(dir.multiplyScalar(4));
      spotRef.current.target = spotTarget;
    }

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
    }

    hudTimer.current += delta;
    if (hudTimer.current >= 0.08) {
      hudTimer.current = 0;
      const curFloor = nearestFloorLevel(plan, baseFloorY.current);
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
      <AdaptiveDpr pixelated />
      <PerformanceMonitor />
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
        shadow-bias={-0.0005}
      />

      <spotLight ref={spotRef} intensity={flashlight ? 14 : 0} distance={14} angle={0.45} penumbra={0.5} color="#fff7df" />

      <HouseView
        plan={plan}
        showCeilings
        openDoors={openDoors}
        lampsOn={lampsOn || sun.night}
        selectedFurnitureId={selectedFurnitureId}
        selectedRoomId={selectedRoomId}
        selectedWallId={selectedWallId}
        collidingIds={collidingIds}
        transformMode={transformMode}
        transformSnap={transformSnap}
        onSelectFurniture={onSelectFurniture}
        onSelectRoom={onSelectRoom}
        onSelectWall={onSelectWall}
        onTransformFurniture={onTransformFurniture}
      />
      {mode === 'edit' && <gridHelper
        args={[
          Math.max(plan.plot.width, plan.plot.depth),
          Math.max(1, Math.round(Math.max(plan.plot.width, plan.plot.depth) / (transformSnap || 0.25))),
          '#2EE6D6',
          '#334155',
        ]}
        position={[plan.plot.width / 2, getFloorSpec(plan, activeFloor).elevation + 0.12, plan.plot.depth / 2]}
      />}
      <SpinningFans plan={plan} />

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
          <Bloom intensity={0.28} luminanceThreshold={0.86} mipmapBlur />
        </EffectComposer>
      )}
    </>
  );
}
