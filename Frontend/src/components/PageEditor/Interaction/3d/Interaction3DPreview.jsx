import React, { useState, useRef, useEffect } from 'react';
import { Icon } from '@iconify/react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF, Environment, ContactShadows, Html } from '@react-three/drei';
import * as THREE from 'three';
import { CustomQRCode } from './Model3DEditor';
import ColorPicker, { swatchBackground } from '@shared/color';
import Hotspot3DOverlay from '../../../ThreedEditor/Components/Hotspot3DOverlay';
import axios from 'axios';
import { resolveUploadsPath } from '../../../../utils/assets/assetUtils';
import { buildHotspotAnchor, collectMeshes, resolveHotspotWorld } from '../../../../utils/threedHotspotAnchors';

class ModelErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error) {
    console.error('[3DPreview] ModelErrorBoundary:', error);
    this.props.onError?.(error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex items-center justify-center text-gray-500 text-sm sm:text-base md:text-[1.1vw] font-medium">
          Model not found
        </div>
      );
    }
    return this.props.children;
  }
}

const ModelScene = ({ 
  url, 
  autoRotate = true, 
  autoRotateSpeed = 1.5, 
  shadowStrength = 80, 
  shadowSoftness = 80, 
  lightIntensity = 1,
  addShadow = true,
  lockMaxZoom = true, 
  maxZoom = 4.5, 
  limitHorizontalRotation = false,
  leftRotationLimit = 180,
  rightRotationLimit = 180,
  limitVerticalRotation = false,
  upperViewLimit = 180,
  lowerViewLimit = 180,
  limitZoom = false,
  limitZoomIn = 80,
  limitZoomOut = 80,
  enablePan = true,
  resetCameraTrigger = 0,
  defaultCameraView = null,
  captureViewRef = null,
  initialRotation = { x: 0, y: 0, z: 0 },
  modelScale = 1,
  hotspots = [], 
  activeHotspotId = null, 
  onHotspotClick,
  isPlacingHotspot = false,
  onSurfaceClick,
  onSceneReady
}) => {
  const { scene: rawScene, animations } = useGLTF(url, true, true, (loader) => {
    if (loader.setWithCredentials) {
      loader.setWithCredentials(true);
    }
  });
  const scene = React.useMemo(() => (rawScene ? rawScene.clone(true) : null), [rawScene]);

  useEffect(() => {
    if (scene) {
      onSceneReady?.();
    }
  }, [scene, onSceneReady]);
  const { camera, controls } = useThree();
  const mixerRef = useRef(null);
  const sceneWrapperRef = useRef(null);
  const controlsRef = useRef(null);
  const cameraAnimRef = useRef(null);

  // Exact viewport normalization matching ThreedEditor (GenericModel)
  const normTransform = React.useMemo(() => {
    if (!scene) {
      return {
        scale: 1,
        position: [0, 0, 0],
        height: 2,
        radius: 1.5,
        modelCenter: new THREE.Vector3(0, 1, 0)
      };
    }

    // Ensure clean rest transforms on raw scene object before measuring
    scene.position.set(0, 0, 0);
    scene.scale.set(1, 1, 1);
    scene.rotation.set(0, 0, 0);
    scene.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(scene);
    if (box.isEmpty() || !isFinite(box.min.x)) {
      return {
        scale: 1,
        position: [0, 0, 0],
        height: 2,
        radius: 1.5,
        modelCenter: new THREE.Vector3(0, 1, 0)
      };
    }
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z);
    // MUST match GenericModel (ThreedEditor) TARGET_SIZE so hotspot coordinates saved
    // in the editor land on the exact same surface point here. Camera framing scales
    // with radius, so the on-screen model size is unaffected.
    const TARGET_SIZE = 4.2;
    const targetScale = maxDim > 0 ? (TARGET_SIZE / maxDim) : 1;

    // Center on X and Z, and place the bottom at exactly Y = 0 on the base grid (no floating)
    const centeredX = -center.x * targetScale;
    const centeredZ = -center.z * targetScale;
    const bottomY = -box.min.y * targetScale;
    const height = size.y * targetScale;
    const radius = Math.max(0.8, (maxDim * targetScale) / 2);
    const modelCenter = new THREE.Vector3(0, height / 2, 0);

    return {
      scale: targetScale,
      position: [centeredX, bottomY, centeredZ],
      height,
      radius,
      modelCenter
    };
  }, [scene]);

  // Clean raw scene transforms
  useEffect(() => {
    if (scene) {
      scene.position.set(0, 0, 0);
      scene.scale.set(1, 1, 1);
      scene.rotation.set(0, 0, 0);
      scene.updateMatrixWorld(true);
    }
  }, [scene]);

  // Hotspots are stored in "editor space" (normalized model, no extra scale/rotation).
  // The preview applies modelScale + initialRotation on top, so map between the two spaces.
  const rotX = Number(initialRotation?.x) || 0;
  const rotY = Number(initialRotation?.y) || 0;
  const rotZ = Number(initialRotation?.z) || 0;
  const numModelScale = Number(modelScale) || 1;

  const spaceXform = React.useMemo(() => {
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      THREE.MathUtils.degToRad(rotX),
      THREE.MathUtils.degToRad(rotY),
      THREE.MathUtils.degToRad(rotZ)
    ));
    const pos = new THREE.Vector3(...normTransform.position);
    const wrapperMatrix = new THREE.Matrix4().compose(
      pos, quat, new THREE.Vector3().setScalar(normTransform.scale * numModelScale)
    );
    const baseMatrix = new THREE.Matrix4().compose(
      pos, new THREE.Quaternion(), new THREE.Vector3().setScalar(normTransform.scale)
    );
    const toPreview = wrapperMatrix.clone().multiply(baseMatrix.clone().invert());
    const toEditor = toPreview.clone().invert();
    return { quat, toPreview, toEditor };
  }, [normTransform, rotX, rotY, rotZ, numModelScale]);

  const fallbackHotspots = React.useMemo(() => {
    if (!Array.isArray(hotspots)) return [];
    return hotspots.map((hs) => {
      const p = Array.isArray(hs.position)
        ? hs.position
        : (hs.position && typeof hs.position === 'object')
        ? [hs.position.x || 0, hs.position.y || 0, hs.position.z || 0]
        : [0, 0, 0];
      const wp = new THREE.Vector3(Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0)
        .applyMatrix4(spaceXform.toPreview);
      let normal = hs.normal;
      if (Array.isArray(hs.normal)) {
        const n = new THREE.Vector3(Number(hs.normal[0]) || 0, Number(hs.normal[1]) || 0, Number(hs.normal[2]) || 0);
        if (n.lengthSq() > 1e-6) {
          n.normalize().applyQuaternion(spaceXform.quat);
          normal = [n.x, n.y, n.z];
        }
      }
      return { ...hs, position: [wp.x, wp.y, wp.z], normal };
    });
  }, [hotspots, spaceXform]);

  // Preferred: resolve each pin from its mesh-local anchor, so it sits on the exact
  // surface point regardless of normalization, scale, rotation or zoom.
  const [displayHotspots, setDisplayHotspots] = useState(fallbackHotspots);
  React.useLayoutEffect(() => {
    const root = sceneWrapperRef.current;
    if (!root) { setDisplayHotspots(fallbackHotspots); return; }
    root.updateMatrixWorld(true);
    const meshes = collectMeshes(root);
    setDisplayHotspots(fallbackHotspots.map((fb, i) => {
      const resolved = resolveHotspotWorld(root, hotspots[i], meshes);
      return resolved
        ? { ...fb, position: resolved.position, normal: resolved.normal || fb.normal }
        : fb;
    }));
  }, [fallbackHotspots, hotspots, scene]);

  // Expose current camera position + target for "Set Default View"
  useEffect(() => {
    if (!captureViewRef) return;
    captureViewRef.current = () => {
      const activeControls = controlsRef.current || controls;
      return {
        position: camera.position.toArray(),
        target: activeControls?.target ? activeControls.target.toArray() : [0, 0, 0],
      };
    };
  }, [captureViewRef, camera, controls]);

  // Apply saved defaultCameraView on mount when provided (after initial framing)
  useEffect(() => {
    if (!defaultCameraView?.position) return;
    const raf = requestAnimationFrame(() => {
      const activeControls = controlsRef.current || controls;
      if (activeControls) {
        camera.position.set(...defaultCameraView.position);
        if (defaultCameraView.target) {
          activeControls.target.set(...defaultCameraView.target);
        }
        activeControls.update();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [defaultCameraView, camera, controls, normTransform]);

  // Reset camera & pan target when Reset to Default is clicked
  useEffect(() => {
    if (!resetCameraTrigger) return;
    const activeControls = controlsRef.current || controls;
    if (activeControls) {
      activeControls.target.set(0, 0, 0);
      camera.position.set(0, 0, 5);
      activeControls.update();
    }
  }, [resetCameraTrigger, camera, controls]);

  // Smooth front-facing camera focus on a hotspot (driven from useFrame so it stays
  // in sync with the render loop and OrbitControls — no rAF/frame-order jitter)
  const focusHotspot = React.useCallback((hs) => {
    if (!hs) return;
    const activeControls = controlsRef.current || controls;
    if (!activeControls) return;

    const posArr = Array.isArray(hs.position)
      ? hs.position
      : (hs.position && typeof hs.position === 'object')
      ? [hs.position.x || 0, hs.position.y || 0, hs.position.z || 0]
      : [0, 0, 0];

    const hsPos = new THREE.Vector3(
      Number(posArr[0]) || 0,
      Number(posArr[1]) || 0,
      Number(posArr[2]) || 0
    );

    const targetCenter = normTransform.modelCenter.clone();
    if (sceneWrapperRef.current) {
      sceneWrapperRef.current.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(sceneWrapperRef.current);
      if (!box.isEmpty() && isFinite(box.min.x)) {
        box.getCenter(targetCenter);
      }
    }

    // Compute front view direction (hs.normal is already in world coordinates)
    let frontDir = new THREE.Vector3();
    if (hs.normal && Array.isArray(hs.normal) && (Math.abs(hs.normal[0]) > 0.001 || Math.abs(hs.normal[1]) > 0.001 || Math.abs(hs.normal[2]) > 0.001)) {
      frontDir.set(Number(hs.normal[0]) || 0, Number(hs.normal[1]) || 0, Number(hs.normal[2]) || 0).normalize();
    } else {
      frontDir.subVectors(hsPos, targetCenter);
      if (frontDir.lengthSq() > 0.0001) {
        frontDir.normalize();
      } else {
        frontDir.set(0, 0.2, 1).normalize();
      }
    }

    if (frontDir.y > 0.82) {
      frontDir.set(frontDir.x * 0.4, 0.85, 0.45).normalize();
    } else if (frontDir.y < -0.82) {
      frontDir.set(frontDir.x * 0.4, -0.85, 0.45).normalize();
    } else {
      frontDir.y = Math.max(-0.4, Math.min(0.5, frontDir.y + 0.1));
      frontDir.normalize();
    }

    const minAllowedDist = Math.max(0.35, activeControls.minDistance || 0.35);
    const maxAllowedDist = Number.isFinite(activeControls.maxDistance) ? activeControls.maxDistance : Infinity;
    const framingDistance = Math.min(maxAllowedDist, Math.max(minAllowedDist, normTransform.radius * 1.35));
    const lookTarget = targetCenter.clone().lerp(hsPos, 0.7);
    const endCamPos = lookTarget.clone().add(frontDir.clone().multiplyScalar(framingDistance));

    const startCamPos = camera.position.clone();
    const startTarget = activeControls.target.clone();

    // Orbit smoothly around the model instead of cutting straight through it
    const vStart = startCamPos.clone().sub(startTarget);
    const distStart = vStart.length() || framingDistance;
    const dirStart = vStart.lengthSq() > 0.0001 ? vStart.clone().normalize() : new THREE.Vector3(0, 0, 1);

    const vEnd = endCamPos.clone().sub(lookTarget);
    const distEnd = vEnd.length() || framingDistance;
    const dirEnd = vEnd.lengthSq() > 0.0001 ? vEnd.clone().normalize() : frontDir.clone();

    const dot = Math.max(-1, Math.min(1, dirStart.dot(dirEnd)));
    const angle = Math.acos(dot);
    let rotationAxis = new THREE.Vector3();

    if (dot < -0.9999) {
      rotationAxis.set(0, 1, 0).cross(dirStart);
      if (rotationAxis.lengthSq() < 0.001) rotationAxis.set(1, 0, 0).cross(dirStart);
      rotationAxis.normalize();
    } else if (dot > 0.9999) {
      rotationAxis.set(0, 1, 0);
    } else {
      rotationAxis.crossVectors(dirStart, dirEnd).normalize();
    }

    // If an animation is already running, keep the controls' original enabled state
    const prevAnim = cameraAnimRef.current;
    const wasControlsEnabled = prevAnim ? prevAnim.wasControlsEnabled : activeControls.enabled;
    activeControls.enabled = false;

    cameraAnimRef.current = {
      elapsed: 0,
      duration: (700 + (angle / Math.PI) * 400) / 1000,
      dirStart, rotationAxis, angle,
      distStart, distEnd,
      startTarget, lookTarget, endCamPos,
      controls: activeControls,
      wasControlsEnabled
    };
  }, [camera, controls, normTransform]);

  // Drive the camera animation inside the R3F render loop
  useFrame((_, delta) => {
    const anim = cameraAnimRef.current;
    if (!anim) return;
    anim.elapsed += Math.min(delta, 1 / 30);
    const progress = Math.min(1, anim.elapsed / anim.duration);
    // easeInOutSine: gentle start & stop, no abrupt mid-way acceleration
    const ease = -(Math.cos(Math.PI * progress) - 1) / 2;

    const curDir = anim.dirStart.clone().applyAxisAngle(anim.rotationAxis, anim.angle * ease).normalize();
    const curDist = THREE.MathUtils.lerp(anim.distStart, anim.distEnd, ease);
    const curTarget = new THREE.Vector3().lerpVectors(anim.startTarget, anim.lookTarget, ease);

    camera.position.copy(curTarget).addScaledVector(curDir, curDist);
    anim.controls.target.copy(curTarget);
    camera.lookAt(curTarget);

    if (progress >= 1) {
      cameraAnimRef.current = null;
      camera.position.copy(anim.endCamPos);
      anim.controls.target.copy(anim.lookTarget);
      camera.lookAt(anim.lookTarget);
      anim.controls.enabled = anim.wasControlsEnabled;
      // Sync OrbitControls' internal spherical state so it doesn't drift/jump on release
      const prevDamping = anim.controls.enableDamping;
      anim.controls.enableDamping = false;
      anim.controls.update();
      anim.controls.enableDamping = prevDamping;
    }
  });

  // Pass the ORIGINAL (editor-space) hotspot to callers, not the transformed display copy
  const handleHotspotClick = (hs, index) => {
    const original = (Array.isArray(hotspots) && hotspots[index]) || hs;
    if (typeof onHotspotClick === 'function') {
      onHotspotClick(original, index);
    } else {
      focusHotspot(hs);
    }
  };

  // Focus only when the active hotspot actually changes (not on every parent re-render,
  // which used to restart the animation and make it stutter)
  const lastFocusedIdRef = useRef(null);
  useEffect(() => {
    if (!activeHotspotId) {
      lastFocusedIdRef.current = null;
      return;
    }
    if (lastFocusedIdRef.current === String(activeHotspotId)) return;
    const targetHs = displayHotspots.find(h => String(h.id) === String(activeHotspotId));
    if (targetHs) {
      lastFocusedIdRef.current = String(activeHotspotId);
      focusHotspot(targetHs);
    }
  }, [activeHotspotId, displayHotspots, focusHotspot]);

  useEffect(() => {
    return () => {
      const anim = cameraAnimRef.current;
      if (anim?.controls) anim.controls.enabled = anim.wasControlsEnabled;
      cameraAnimRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!scene) return;
    const animClips = (animations && animations.length > 0) ? animations : (scene.animations || []);
    if (!animClips || animClips.length === 0) {
      if (mixerRef.current) {
        try {
          mixerRef.current.stopAllAction();
          mixerRef.current.uncacheRoot(scene);
        } catch (_) {}
        mixerRef.current = null;
      }
      return;
    }

    scene.traverse((child) => {
      if (child.isMesh || child.isSkinnedMesh) {
        child.frustumCulled = false;
      }
    });

    const mixer = new THREE.AnimationMixer(scene);
    mixerRef.current = mixer;

    // Filter overlapping tracks so distinct full-body clips don't fight each other
    const targetedProperties = new Set();
    const clipsToPlay = [];

    for (const clip of animClips) {
      if (!clip || !Array.isArray(clip.tracks) || clip.tracks.length === 0) continue;
      let hasConflict = false;
      const currentClipProps = new Set();
      for (const track of clip.tracks) {
        const propKey = track.name;
        if (targetedProperties.has(propKey)) {
          hasConflict = true;
          break;
        }
        currentClipProps.add(propKey);
      }

      if (clipsToPlay.length === 0 || !hasConflict) {
        clipsToPlay.push(clip);
        currentClipProps.forEach(p => targetedProperties.add(p));
      }
    }

    clipsToPlay.forEach((clip) => {
      try {
        const action = mixer.clipAction(clip);
        action.reset();
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.clampWhenFinished = false;
        action.enabled = true;
        action.setEffectiveTimeScale(1);
        action.setEffectiveWeight(1);
        action.play();
      } catch (e) {
        console.warn("[Interaction3DPreview] Error playing clip:", clip.name, e);
      }
    });

    return () => {
      try {
        mixer.stopAllAction();
        mixer.uncacheRoot(scene);
      } catch (e) {}
      mixerRef.current = null;
    };
  }, [scene, animations]);

  useFrame((state, delta) => {
    if (mixerRef.current) {
      const safeDelta = Math.min(delta, 0.1);
      mixerRef.current.update(safeDelta);
    }
  });

  // Set initial camera framing matching ThreedEditor hero view
  React.useEffect(() => {
    if (!scene) return;
    const { radius, modelCenter } = normTransform;

    const fov = camera.fov || 50;
    const vFOVRad = THREE.MathUtils.degToRad(fov) / 2;
    const dist = (radius / Math.sin(vFOVRad)) * 1.35;
    const distance = Math.max(2.8, Math.min(dist, 60));

    // 3/4 elevated isometric/hero perspective (polar ~66° = ~24° elevation, azimuth ~38°)
    const phi = THREE.MathUtils.degToRad(66);
    const theta = THREE.MathUtils.degToRad(38);

    const camX = modelCenter.x + distance * Math.sin(phi) * Math.sin(theta);
    const camY = modelCenter.y + distance * Math.cos(phi);
    const camZ = modelCenter.z + distance * Math.sin(phi) * Math.cos(theta);

    camera.near = Math.min(0.05, distance / 50);
    camera.far = Math.max(1000, distance * 25);
    camera.position.set(camX, camY, camZ);
    camera.lookAt(modelCenter);
    camera.updateProjectionMatrix();

    const activeControls = controlsRef.current || controls;
    if (activeControls) {
      activeControls.target.copy(modelCenter);
      activeControls.update();
    }
  }, [url, scene, camera, controls, normTransform]);

  const numShadowStrength = Number(shadowStrength) || 0;
  const numShadowSoftness = Number(shadowSoftness) || 0;
  const numLightIntensity = lightIntensity !== undefined && lightIntensity !== null ? Number(lightIntensity) : 1;
  const numAutoRotateSpeed = Number(autoRotateSpeed) || 1.5;
  const numMaxZoom = Number(maxZoom) || 4.5;

  const baseDist = React.useMemo(() => {
    const fovRad = ((camera.fov || 50) * Math.PI) / 360;
    return (normTransform.radius / Math.sin(fovRad)) * 1.35;
  }, [normTransform.radius, camera.fov]);

  const minZoomDist = limitZoom
    ? Math.max(0.1, baseDist * (1.2 - (Number(limitZoomIn ?? 80) / 100)))
    : (lockMaxZoom ? Math.max(0.1, baseDist / Math.max(1, numMaxZoom)) : 0.1);
  const maxZoomDist = limitZoom
    ? Math.max(baseDist, baseDist * (1 + (Number(limitZoomOut ?? 80) / 100) * 3))
    : (lockMaxZoom ? Math.max(baseDist, baseDist * Math.max(1, numMaxZoom)) : 500);
  const minAzimuth = limitHorizontalRotation ? -((Number(leftRotationLimit ?? 180) * Math.PI) / 180) : -Infinity;
  const maxAzimuth = limitHorizontalRotation ? ((Number(rightRotationLimit ?? 180) * Math.PI) / 180) : Infinity;
  const minPolar = limitVerticalRotation ? Math.max(0, ((180 - Number(upperViewLimit ?? 180)) / 180) * (Math.PI / 2)) : 0;
  const maxPolar = limitVerticalRotation ? Math.min(Math.PI, Math.PI / 2 + (Number(lowerViewLimit ?? 180) / 180) * (Math.PI / 2)) : Math.PI;

  return (
    <>
      <Environment preset="city" environmentIntensity={numLightIntensity} />
      <ambientLight intensity={0.7 * numLightIntensity} />
      <directionalLight position={[10, 10, 10]} intensity={1 * numLightIntensity} />
      <directionalLight position={[-10, -10, -10]} intensity={0.3 * numLightIntensity} />

      {/* 3D Model with exact ThreedEditor normalization */}
      <group
        ref={sceneWrapperRef}
        scale={normTransform.scale * (Number(modelScale) || 1)}
        position={normTransform.position}
        rotation={[
          ((Number(initialRotation?.x) || 0) * Math.PI) / 180,
          ((Number(initialRotation?.y) || 0) * Math.PI) / 180,
          ((Number(initialRotation?.z) || 0) * Math.PI) / 180,
        ]}
      >
        <primitive
          object={scene}
          onClick={(e) => {
            if (!isPlacingHotspot || typeof onSurfaceClick !== 'function') return;
            e.stopPropagation();
            // Convert the preview-world hit back to editor space so it is stored
            // in the same coordinate system as hotspots created in ThreedEditor
            const hitPoint = e.point ? e.point.clone() : new THREE.Vector3(0, 0, 0);
            hitPoint.applyMatrix4(spaceXform.toEditor);
            const normalVec = e.face?.normal ? e.face.normal.clone() : null;
            if (normalVec && e.object) {
              e.object.updateMatrixWorld(true);
              const normalMatrix = new THREE.Matrix3().getNormalMatrix(e.object.matrixWorld);
              normalVec.applyMatrix3(normalMatrix).normalize();
              normalVec.applyQuaternion(spaceXform.quat.clone().invert()).normalize();
            }
            // Mesh-local anchor computed from the true world hit (before conversion)
            let anchor = {};
            if (e.point && e.object && sceneWrapperRef.current) {
              const worldN = e.face?.normal && e.object
                ? e.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(e.object.matrixWorld)).normalize()
                : null;
              anchor = buildHotspotAnchor(sceneWrapperRef.current, e.object, e.point, worldN);
            }
            onSurfaceClick({
              ...anchor,
              position: [
                parseFloat(hitPoint.x.toFixed(4)),
                parseFloat(hitPoint.y.toFixed(4)),
                parseFloat(hitPoint.z.toFixed(4))
              ],
              normal: normalVec
                ? [
                    parseFloat(normalVec.x.toFixed(4)),
                    parseFloat(normalVec.y.toFixed(4)),
                    parseFloat(normalVec.z.toFixed(4))
                  ]
                : null,
              meshUuid: e.object?.uuid || '',
              meshName: e.object?.name || 'Mesh'
            });
          }}
        />
      </group>

      {/* 3D Hotspots overlay at exact world coordinates */}
      {displayHotspots.length > 0 && (
        <Hotspot3DOverlay
          hotspots={displayHotspots}
          activeHotspotId={activeHotspotId}
          onHotspotClick={handleHotspotClick}
          sceneWrapperRef={sceneWrapperRef}
        />
      )}

      {addShadow && numShadowStrength > 0 && (
        <ContactShadows
          position={[0, -0.01, 0]}
          opacity={numShadowStrength / 100}
          blur={(numShadowSoftness / 100) * 3 + 0.2}
          far={normTransform.radius * 4}
          frames={1}
          resolution={512}
          scale={normTransform.radius * 6}
          color="#000000"
        />
      )}

      <OrbitControls 
        ref={controlsRef}
        makeDefault 
        enableZoom={true} 
        enablePan={enablePan} 
        autoRotate={autoRotate && !activeHotspotId} 
        autoRotateSpeed={numAutoRotateSpeed} 
        minDistance={minZoomDist}
        maxDistance={maxZoomDist}
        minAzimuthAngle={minAzimuth}
        maxAzimuthAngle={maxAzimuth}
        minPolarAngle={minPolar}
        maxPolarAngle={maxPolar}
      />
    </>
  );
};

const GlbModelViewer = React.memo(({ 
  url, 
  autoRotate = true, 
  autoRotateSpeed = 1.5,
  shadowStrength = 80,
  shadowSoftness = 80,
  lightIntensity = 1,
  addShadow = true,
  lockMaxZoom = true,
  maxZoom = 4.5,
  limitHorizontalRotation = false,
  leftRotationLimit = 180,
  rightRotationLimit = 180,
  limitVerticalRotation = false,
  upperViewLimit = 180,
  lowerViewLimit = 180,
  limitZoom = false,
  limitZoomIn = 80,
  limitZoomOut = 80,
  enablePan = true,
  resetCameraTrigger = 0,
  defaultCameraView = null,
  captureViewRef = null,
  initialRotation = { x: 0, y: 0, z: 0 },
  modelScale = 1,
  hotspots = [],
  activeHotspotId = null,
  onHotspotClick,
  isPlacingHotspot = false,
  onSurfaceClick,
  isDarkBg = false
}) => {
  const [timestamp, setTimestamp] = useState('');
  const [isModelLoading, setIsModelLoading] = useState(Boolean(url));

  React.useEffect(() => {
    const bc = new BroadcastChannel('threed_model_updates');
    bc.onmessage = (e) => {
      if (e.data && e.data.type === 'model-saved') {
        setTimestamp(String(e.data.timestamp || Date.now()));
      }
    };
    return () => bc.close();
  }, []);

  const finalUrl = React.useMemo(() => {
    if (!url || !timestamp) return url;
    if (/([?&])v=\d+/.test(url)) {
      return url.replace(/([?&])v=\d+/, `$1v=${timestamp}`);
    }
    return url.includes('?') ? `${url}&v=${timestamp}` : `${url}?v=${timestamp}`;
  }, [url, timestamp]);

  useEffect(() => {
    setIsModelLoading(Boolean(finalUrl));
  }, [finalUrl]);

  const handleSceneReady = React.useCallback(() => {
    setIsModelLoading(false);
  }, []);

  const handleModelError = React.useCallback(() => {
    setIsModelLoading(false);
  }, []);

  return (
    <div className="relative w-full h-full">
      {isModelLoading && (
        <div
          className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 pointer-events-none select-none ${
            isDarkBg ? 'bg-black/45' : 'bg-white/65'
          } backdrop-blur-[1px]`}
        >
          <div
            className={`w-9 h-9 rounded-full border-[3px] animate-spin ${
              isDarkBg
                ? 'border-white/25 border-t-[#EC5137]'
                : 'border-gray-200 border-t-[#EC5137]'
            }`}
          />
          <span
            className={`text-xs md:text-[0.82vw] font-medium whitespace-nowrap ${
              isDarkBg ? 'text-gray-200' : 'text-gray-700'
            }`}
          >
            Loading 3D model...
          </span>
        </div>
      )}
      <ModelErrorBoundary key={finalUrl} onError={handleModelError}>
      <Canvas 
        dpr={[1, 2]}
        camera={{ fov: 50, position: [0, 0, 5] }} 
        gl={{ powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          const canvasEl = gl.domElement;
          if (canvasEl) {
            canvasEl.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              console.warn('[3DPreview] WebGL context lost. Preventing crash.');
            }, false);
            canvasEl.addEventListener('webglcontextrestored', () => {
              console.log('[3DPreview] WebGL context restored. Re-initializing textures.');
              gl.renderLists?.dispose?.();
            }, false);
          }
        }}
        style={{ background: 'transparent', width: '100%', height: '100%' }}
      >
        <React.Suspense fallback={null}>
          <ModelScene 
            url={finalUrl}
            autoRotate={autoRotate}
            autoRotateSpeed={autoRotateSpeed}
            shadowStrength={shadowStrength}
            shadowSoftness={shadowSoftness}
            lightIntensity={lightIntensity}
            addShadow={addShadow}
            lockMaxZoom={lockMaxZoom}
            maxZoom={maxZoom}
            limitHorizontalRotation={limitHorizontalRotation}
            leftRotationLimit={leftRotationLimit}
            rightRotationLimit={rightRotationLimit}
            limitVerticalRotation={limitVerticalRotation}
            upperViewLimit={upperViewLimit}
            lowerViewLimit={lowerViewLimit}
            limitZoom={limitZoom}
            limitZoomIn={limitZoomIn}
            limitZoomOut={limitZoomOut}
            enablePan={enablePan}
            resetCameraTrigger={resetCameraTrigger}
            defaultCameraView={defaultCameraView}
            captureViewRef={captureViewRef}
            initialRotation={initialRotation}
            modelScale={modelScale}
            hotspots={hotspots}
            activeHotspotId={activeHotspotId}
            onHotspotClick={onHotspotClick}
            isPlacingHotspot={isPlacingHotspot}
            onSurfaceClick={onSurfaceClick}
            onSceneReady={handleSceneReady}
          />
        </React.Suspense>
      </Canvas>
      </ModelErrorBoundary>
    </div>
  );
});

import { usePageEditorState } from '../../../../store/hooks';

const Model3DPreviewModal = (props) => { 
  const redux = usePageEditorState();

  const isOpen = props.isOpen !== undefined ? props.isOpen : redux.is3DModalOpen;
  const dataUrl = props.dataUrl !== undefined ? props.dataUrl : redux.preview3DDataUrl;
  const shadowStrength = props.shadowStrength !== undefined ? props.shadowStrength : redux.shadowStrength;
  const shadowSoftness = props.shadowSoftness !== undefined ? props.shadowSoftness : redux.shadowSoftness;
  const lightIntensity = props.lightIntensity !== undefined ? props.lightIntensity : (redux.lightIntensity ?? 1);
  const addShadow = props.addShadow !== undefined ? props.addShadow : (redux.addShadow ?? true);
  const autoRotate = props.autoRotate !== undefined ? props.autoRotate : redux.autoRotate;
  const autoRotateSpeed = props.autoRotateSpeed !== undefined ? props.autoRotateSpeed : redux.autoRotateSpeed;
  const lockMaxZoom = props.lockMaxZoom !== undefined ? props.lockMaxZoom : redux.lockMaxZoom;
  const maxZoom = props.maxZoom !== undefined ? props.maxZoom : redux.maxZoom;
  const limitHorizontalRotation = props.limitHorizontalRotation !== undefined ? props.limitHorizontalRotation : (redux.limitHorizontalRotation ?? false);
  const leftRotationLimit = props.leftRotationLimit !== undefined ? props.leftRotationLimit : (redux.leftRotationLimit ?? 180);
  const rightRotationLimit = props.rightRotationLimit !== undefined ? props.rightRotationLimit : (redux.rightRotationLimit ?? 180);
  const limitVerticalRotation = props.limitVerticalRotation !== undefined ? props.limitVerticalRotation : (redux.limitVerticalRotation ?? false);
  const upperViewLimit = props.upperViewLimit !== undefined ? props.upperViewLimit : (redux.upperViewLimit ?? 180);
  const lowerViewLimit = props.lowerViewLimit !== undefined ? props.lowerViewLimit : (redux.lowerViewLimit ?? 180);
  const limitZoom = props.limitZoom !== undefined ? props.limitZoom : (redux.limitZoom ?? false);
  const limitZoomIn = props.limitZoomIn !== undefined ? props.limitZoomIn : (redux.limitZoomIn ?? 80);
  const limitZoomOut = props.limitZoomOut !== undefined ? props.limitZoomOut : (redux.limitZoomOut ?? 80);
  const enablePan = props.enablePan !== undefined ? props.enablePan : (redux.enablePan ?? true);
  const initialRotation = props.initialRotation !== undefined ? props.initialRotation : (redux.initialRotation ?? { x: 0, y: 0, z: 0 });
  const modelScale = props.modelScale !== undefined ? props.modelScale : (redux.modelScale ?? 1);
  const bgType = props.bgType !== undefined ? props.bgType : redux.bgType;
  const initialBgColor = (props.bgColor && props.bgColor !== '') ? props.bgColor : (redux.bgColor || '#e8e8e8');
  const customBg = props.customBg !== undefined ? props.customBg : redux.customBg;
  const enableAR = props.enableAR !== undefined ? props.enableAR : redux.enableAR;
  const externalSetBgColor = props.setBgColor || ((val) => redux.set3DInspectorField('bgColor', val));
  const qrText = props.qrText !== undefined ? props.qrText : redux.qrText;
  const qrColor = props.qrColor !== undefined ? props.qrColor : redux.qrColor;
  const qrBgType = props.qrBgType !== undefined ? props.qrBgType : redux.qrBgType;
  const qrBgColor = props.qrBgColor !== undefined ? props.qrBgColor : redux.qrBgColor;
  const qrLevel = props.qrLevel !== undefined ? props.qrLevel : redux.qrLevel;
  const qrDotType = props.qrDotType !== undefined ? props.qrDotType : redux.qrDotType;
  const qrCornerSquareType = props.qrCornerSquareType !== undefined ? props.qrCornerSquareType : redux.qrCornerSquareType;
  const qrCornerDotType = props.qrCornerDotType !== undefined ? props.qrCornerDotType : redux.qrCornerDotType;
  const qrLogo = props.qrLogo !== undefined ? props.qrLogo : redux.qrLogo;
  const topText = props.topText !== undefined ? props.topText : redux.topText;
  const initialBottomText = props.bottomText !== undefined ? props.bottomText : redux.bottomText;
  const vId = props.vId !== undefined ? props.vId : redux.current3DVId;
  const initialHotspots = props.hotspots !== undefined ? props.hotspots : redux.current3DHotspots;
  const externalActiveHotspotId = props.activeHotspotId !== undefined ? props.activeHotspotId : redux.active3DHotspotId;
  const externalOnHotspotClick = props.onHotspotClick || ((hs) => redux.setActive3DHotspotId(hs?.id || null));
  const [localBgColor, setLocalBgColor] = useState(initialBgColor);
  const [showBgColorPicker, setShowBgColorPicker] = useState(false);
  const [bottomText, setBottomText] = useState(initialBottomText);

  useEffect(() => {
    setBottomText(initialBottomText);
  }, [initialBottomText]);
  const [localHotspots, setLocalHotspots] = useState(initialHotspots || []);
  const [internalActiveHotspotId, setInternalActiveHotspotId] = useState(null);
  const [localAutoRotate, setLocalAutoRotate] = useState(autoRotate);

  useEffect(() => {
    setLocalAutoRotate(autoRotate);
  }, [autoRotate]);

  const activeHotspotId = externalActiveHotspotId !== null && externalActiveHotspotId !== undefined 
    ? externalActiveHotspotId 
    : internalActiveHotspotId;

  const handleHotspotClick = (hs, idx) => {
    const clickedId = hs?.id || idx;
    setInternalActiveHotspotId(prev => prev === clickedId ? null : clickedId);
    if (typeof externalOnHotspotClick === 'function') {
      externalOnHotspotClick(hs, idx);
    }
  };

  // Parent-controlled hotspots (settings modal) are the single source of truth
  const isHotspotsControlled = props.hotspots !== undefined;
  const prevInitialHotspotsLenRef = useRef(Array.isArray(initialHotspots) ? initialHotspots.length : 0);
  React.useEffect(() => {
    if (Array.isArray(initialHotspots)) {
      if (isHotspotsControlled || initialHotspots.length > 0 || prevInitialHotspotsLenRef.current > 0) {
        setLocalHotspots(initialHotspots);
      }
      prevInitialHotspotsLenRef.current = initialHotspots.length;
    }
  }, [initialHotspots, isHotspotsControlled]);

  React.useEffect(() => {
    setBottomText(initialBottomText);
  }, [initialBottomText]);

  React.useEffect(() => {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('{')) {
      try {
        const parsed = JSON.parse(dataUrl);
        if (!isHotspotsControlled && Array.isArray(parsed.hotspots) && parsed.hotspots.length > 0) {
          setLocalHotspots(parsed.hotspots);
        }
        if (parsed.displayName || parsed.name) {
          setBottomText(parsed.displayName || parsed.name);
        }
      } catch (e) {}
    }
  }, [dataUrl]);

  const targetVId = vId || (() => {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('{')) {
      try {
        const parsed = JSON.parse(dataUrl);
        return parsed.v_id || parsed.modelId || parsed.sourceModelId || null;
      } catch (_) {}
    }
    return null;
  })();

  React.useEffect(() => {
    if (isOpen && targetVId) {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
      axios.get(`${backendUrl}/api/3d-models/get-model/${targetVId}`, { withCredentials: true })
        .then(res => {
           if (!initialBottomText) {
             if (res.data && res.data.displayName) {
                 setBottomText(res.data.displayName);
             } else if (res.data && res.data.name) {
                 setBottomText(res.data.name);
             }
           }
           if (!isHotspotsControlled && res.data && Array.isArray(res.data.hotspots) && res.data.hotspots.length > 0) {
               setLocalHotspots(res.data.hotspots);
           }
        })
        .catch(err => console.error("Failed to fetch latest 3D model metadata:", err));
    }
  }, [isOpen, targetVId]);

  React.useEffect(() => {
    if (initialBgColor) {
      setLocalBgColor(initialBgColor);
    }
  }, [initialBgColor]);

  const bgColor = props.setBgColor ? initialBgColor : localBgColor;

  const isDarkBg = React.useMemo(() => {
    if (bgType !== 'Solid' || !bgColor) return false;
    const hex = bgColor.replace('#', '');
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    if (full.length !== 6) return false;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.5;
  }, [bgType, bgColor]);

  const handleSetBgColor = (color) => {
    setLocalBgColor(color);
    if (externalSetBgColor) {
      externalSetBgColor(color);
    }
  };

  const safeQrValue = React.useMemo(() => {
    if (!dataUrl && !vId) return qrText || "Scan Me";
    
    let resolvedVId = vId || null;
    if (!resolvedVId && typeof dataUrl === 'string' && dataUrl.startsWith('{')) {
      try {
        const parsed = JSON.parse(dataUrl);
        if (parsed.v_id) resolvedVId = parsed.v_id;
        if (parsed.vId) resolvedVId = parsed.vId;
      } catch (e) {}
    }

    if (resolvedVId) {
      return `${window.location.origin}/ar-view?id=${resolvedVId}`;
    }

    if (dataUrl && (dataUrl.startsWith('data:') || dataUrl.startsWith('blob:'))) {
      return "AR View unavailable for local/unsaved models.";
    }

    const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
    let resolvedUrl = dataUrl;
    if (typeof dataUrl === 'string' && dataUrl.startsWith('/')) {
      resolvedUrl = `${backendUrl}${dataUrl}`;
    } else {
      try {
        resolvedUrl = new URL(dataUrl, window.location.href).href;
      } catch (e) {
        resolvedUrl = dataUrl;
      }
    }
    return `${window.location.origin}/ar-view?url=${encodeURIComponent(resolvedUrl)}`;
  }, [dataUrl, qrText, vId]);

  const resolvedModelUrl = React.useMemo(() => {
    if (!dataUrl) return '';
    let u = dataUrl;
    if (typeof u === 'string' && u.startsWith('{')) {
      try {
        const parsed = JSON.parse(u);
        u = parsed.storageUrl || parsed.globalUrl || parsed.data || parsed.url || u;
      } catch (e) {}
    }
    if (typeof u === 'string' && (u.startsWith('/storage/') || u.startsWith('/uploads/'))) {
      u = resolveUploadsPath(u);
    }
    return u;
  }, [dataUrl]);

  if (!isOpen) return null;

  return (
    <div className="w-full h-full bg-transparent flex flex-col items-center justify-center overflow-hidden p-2 md:p-[0.5vw]">
      <div className="w-full h-full max-h-[72dvh] md:max-h-none bg-white rounded-2xl md:rounded-[1vw] shadow-md relative overflow-hidden flex flex-col pointer-events-auto border border-gray-200">
        
        {/* Top Overlays */}
        <div className="absolute top-3 left-3.5 right-3.5 md:top-[1.6vw] md:left-[2.5vw] md:right-[4.5vw] z-20 flex items-center justify-between gap-2 pointer-events-none">
          <span className={`text-sm sm:text-base md:text-[1.1vw] font-medium truncate min-w-0 ${isDarkBg ? 'text-white' : 'text-gray-800'}`}>{topText}</span>

          <button
            type="button"
            onClick={() => setLocalAutoRotate((prev) => !prev)}
            title={localAutoRotate ? 'Turn off Auto Rotate' : 'Turn on Auto Rotate'}
            className={`pointer-events-auto shrink-0 flex items-center gap-1.5 md:gap-[0.4vw] px-2.5 py-1 md:px-[0.8vw] md:py-[0.38vw] rounded-full text-xs md:text-[0.75vw] font-medium border shadow-xs transition-colors cursor-pointer whitespace-nowrap ${
              localAutoRotate
                ? 'bg-[#EC5137] text-white border-[#EC5137]'
                : isDarkBg
                  ? 'bg-white/15 text-gray-200 border-white/25 hover:bg-white/25'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <Icon icon="lucide:rotate-cw" className={`w-3.5 h-3.5 md:w-[0.85vw] md:h-[0.85vw] ${localAutoRotate ? 'animate-spin' : ''}`} style={localAutoRotate ? { animationDuration: '4s' } : undefined} />
            <span>Auto Rotate</span>
          </button>
        </div>

        {/* Canvas Area */}
        <div
          className={`flex-1 w-full h-full relative ${props.isPlacingHotspot ? 'cursor-crosshair' : ''}`}
          style={{ backgroundColor: bgType === 'Solid' ? bgColor : 'transparent' }}
        >
          {props.isPlacingHotspot && (
            <div className="absolute top-[1.2vw] left-1/2 -translate-x-1/2 z-30 flex items-center gap-[0.6vw] px-[0.9vw] py-[0.4vw] rounded-full bg-gray-900/90 text-white text-[0.74vw] font-medium shadow-lg backdrop-blur-xs">
              <span className="w-[0.5vw] h-[0.5vw] rounded-full bg-[#EC5137] animate-pulse" />
              <span>Click anywhere on the 3D model to place a hotspot pin</span>
              {typeof props.onCancelPlaceHotspot === 'function' && (
                <button
                  type="button"
                  onClick={props.onCancelPlaceHotspot}
                  className="ml-[0.3vw] px-[0.5vw] py-[0.12vw] rounded-full bg-white/15 hover:bg-white/25 text-white text-[0.68vw] font-semibold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
              )}
            </div>
          )}
          {resolvedModelUrl ? (
            <GlbModelViewer 
              url={resolvedModelUrl} 
              autoRotate={localAutoRotate} 
              autoRotateSpeed={autoRotateSpeed} 
              shadowStrength={shadowStrength} 
              shadowSoftness={shadowSoftness} 
              lightIntensity={lightIntensity}
              addShadow={addShadow}
              lockMaxZoom={lockMaxZoom} 
              maxZoom={maxZoom} 
              limitHorizontalRotation={limitHorizontalRotation}
              leftRotationLimit={leftRotationLimit}
              rightRotationLimit={rightRotationLimit}
              limitVerticalRotation={limitVerticalRotation}
              upperViewLimit={upperViewLimit}
              lowerViewLimit={lowerViewLimit}
              limitZoom={limitZoom}
              limitZoomIn={limitZoomIn}
              limitZoomOut={limitZoomOut}
              enablePan={enablePan}
              resetCameraTrigger={props.resetCameraTrigger}
              defaultCameraView={props.defaultCameraView || (() => {
                if (typeof props.dataUrl === 'string' && props.dataUrl.startsWith('{')) {
                  try { return JSON.parse(props.dataUrl).defaultCameraView || null; } catch (_) {}
                }
                return null;
              })()}
              captureViewRef={props.captureViewRef}
              initialRotation={initialRotation}
              modelScale={modelScale}
              hotspots={localHotspots}
              activeHotspotId={activeHotspotId}
              onHotspotClick={handleHotspotClick}
              isPlacingHotspot={props.isPlacingHotspot}
              onSurfaceClick={props.onSurfaceClick}
              isDarkBg={isDarkBg}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <span className="text-gray-400">No Model Data</span>
            </div>
          )}
        </div>

        {/* Bottom Overlays */}
        <div className="absolute bottom-[2vw] left-[2.5vw] right-[2.5vw] z-10 flex items-end justify-between pointer-events-none">
          
          {/* Bottom Left: Adjust BG */}
          <div className="flex items-center pb-[0.5vw] min-w-[15vw] relative">
            {customBg && (
              <div className="flex items-center gap-[0.8vw] pointer-events-auto cursor-pointer" onClick={() => setShowBgColorPicker(true)}>
                <div className="w-[2vw] h-[2vw] rounded-[0.4vw] shadow-sm border border-gray-200" style={{ background: bgType === 'Solid' ? swatchBackground(bgColor) : '#ffffff' }}></div>
                <span className={`text-[0.9vw] font-medium ${isDarkBg ? 'text-gray-200' : 'text-gray-400'}`}>Click to Adjust BG color</span>
              </div>
            )}
            {showBgColorPicker && (
               <>
                 <div className="fixed inset-0 z-[55] cursor-default pointer-events-auto" onClick={(e) => { e.stopPropagation(); setShowBgColorPicker(false); }} />
                 <div className="absolute bottom-[calc(100%+0.5vw)] left-[0vw] z-[60] pointer-events-auto">
                     <ColorPicker 
                         noneValue="transparent"
                         color={bgColor} 
                         onChange={handleSetBgColor} 
                         hidePalette={true}
                         onClose={() => setShowBgColorPicker(false)}
                     />
                 </div>
               </>
            )}
          </div>

          {/* Bottom Center: Machine text */}
          <div className="flex-1 min-w-0 flex items-center justify-center gap-1.5 md:gap-[0.5vw] pointer-events-auto cursor-pointer px-2 md:px-0 md:flex-none md:absolute md:left-1/2 md:-translate-x-1/2 md:bottom-[0.5vw] md:max-w-[40vw]">
            <span className={`text-xs sm:text-sm md:text-[1.1vw] font-semibold truncate ${isDarkBg ? 'text-gray-200' : 'text-gray-500'}`}>{bottomText}</span>
          </div>

          {/* Bottom Right: QR Code */}
          <div className="flex flex-col items-center min-w-[10vw]">
            {enableAR && (
              <div
                onClick={() => {
                  if (safeQrValue && safeQrValue.startsWith('http')) {
                    window.open(safeQrValue, '_blank', 'noopener,noreferrer');
                  }
                }}
                title="Open AR View"
                className="flex flex-col items-center gap-1 md:gap-[0.2vw] pointer-events-auto cursor-pointer"
              >
                 <div className="w-12 h-12 sm:w-14 sm:h-14 md:w-[4.5vw] md:h-[4.5vw] rounded-lg md:rounded-[0.5vw] p-1 md:p-[0.3vw] shadow-sm flex items-center justify-center" style={{ backgroundColor: qrBgType === 'Solid' ? qrBgColor : 'transparent' }}>
                   <CustomQRCode 
                      value={safeQrValue} 
                      size={1024} 
                      margin={0}
                      fgColor={qrColor} 
                      bgColor={qrBgType === 'Solid' ? qrBgColor : 'transparent'} 
                      dotType={qrDotType} 
                      cornerSquareType={qrCornerSquareType} 
                      cornerDotType={qrCornerDotType} 
                      level={qrLevel}
                      logo={qrLogo}
                   />
                 </div>
                 <span className={`text-xs md:text-[0.9vw] font-medium whitespace-nowrap ${isDarkBg ? 'text-gray-200' : 'text-gray-800'}`}>{qrText || "Scan Me"}</span>
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
};

export default Model3DPreviewModal;
