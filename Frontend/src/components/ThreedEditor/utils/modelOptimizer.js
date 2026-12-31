import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const MESH_OPTIMIZE_THRESHOLD = 1000;

/**
 * Counts static mergeable meshes inside a Three.js Object3D / Scene.
 */
export function countSceneMeshes(root) {
  if (!root) return 0;
  let count = 0;
  root.traverse((obj) => {
    if (obj.isMesh && !obj.isSkinnedMesh && obj.geometry && obj.material && !Array.isArray(obj.material)) {
      count++;
    }
  });
  return count;
}

/**
 * Prepares a clone of a mesh's BufferGeometry in root-local space with
 * consistent non-indexed attributes so mergeGeometries succeeds reliably.
 */
function prepareGeometryForMerge(mesh, inverseRootMatrix) {
  const src = mesh.geometry;
  if (!src || !src.attributes?.position) return null;

  let geom = src.clone();

  // Transform into root-local coordinate space
  const localMatrix = new THREE.Matrix4().multiplyMatrices(inverseRootMatrix, mesh.matrixWorld);
  geom.applyMatrix4(localMatrix);

  // Convert indexed geometries to non-indexed so mixed indexed/non-indexed meshes can merge
  if (geom.index) {
    const nonIndexed = geom.toNonIndexed();
    geom.dispose();
    geom = nonIndexed;
  }

  // Ensure normals exist
  if (!geom.attributes.normal) {
    geom.computeVertexNormals();
  }

  // Keep only common compatible attributes (position, normal, uv if present)
  const allowed = new Set(["position", "normal", "uv"]);
  for (const attrName of Object.keys(geom.attributes)) {
    if (!allowed.has(attrName)) {
      geom.deleteAttribute(attrName);
    }
  }

  // Drop morph targets / groups that can break merging
  geom.morphAttributes = {};
  geom.clearGroups();

  return geom;
}

/**
 * Merges static non-skinned meshes that share the same material into one mesh per material.
 * Preserves exact world positions, visual appearance, shadows, and material references.
 */
export function optimizeSceneByMaterial(root) {
  if (!root) return { beforeCount: 0, afterCount: 0, mergedGroups: 0 };

  root.updateMatrixWorld(true);
  const inverseRootMatrix = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const buckets = new Map(); // material.uuid -> { material, meshes: [] }
  let beforeCount = 0;

  root.traverse((obj) => {
    if (
      !obj.isMesh ||
      obj.isSkinnedMesh ||
      !obj.geometry ||
      !obj.material ||
      Array.isArray(obj.material) ||
      obj.visible === false
    ) {
      return;
    }

    beforeCount++;
    const matKey = obj.material.uuid;
    if (!buckets.has(matKey)) {
      buckets.set(matKey, { material: obj.material, meshes: [] });
    }
    buckets.get(matKey).meshes.push(obj);
  });

  if (beforeCount <= 1) {
    return { beforeCount, afterCount: beforeCount, mergedGroups: 0 };
  }

  const mergedContainer = new THREE.Group();
  mergedContainer.name = "Optimized_Meshes";

  let afterCount = 0;
  let mergedGroups = 0;

  for (const { material, meshes } of buckets.values()) {
    if (meshes.length === 1) {
      // Nothing to merge for single-use material
      afterCount++;
      continue;
    }

    const withUv = [];
    const withoutUv = [];
    for (const m of meshes) {
      const g = prepareGeometryForMerge(m, inverseRootMatrix);
      if (!g) continue;
      if (g.attributes.uv) withUv.push(g);
      else withoutUv.push(g);
    }

    const tryMergeBucket = (geoms, suffix) => {
      if (geoms.length === 0) return false;
      // Ensure every geometry in this bucket has the exact same attribute keys & itemSize
      if (geoms.length > 1) {
        const refAttrs = Object.keys(geoms[0].attributes);
        const compatible = geoms.every((g) => {
          const keys = Object.keys(g.attributes);
          if (keys.length !== refAttrs.length) return false;
          return refAttrs.every((k) => g.attributes[k] && g.attributes[k].itemSize === geoms[0].attributes[k].itemSize);
        });
        if (!compatible) {
          // Drop optional uv so position + normal always merge cleanly
          geoms.forEach((g) => {
            if (g.attributes.uv) g.deleteAttribute("uv");
          });
        }
      }
      const merged = mergeGeometries(geoms, false);
      geoms.forEach((g) => g.dispose());
      if (!merged) {
        console.warn("[ModelOptimizer] mergeGeometries returned null for material:", material.name);
        return false;
      }

      const matName = material.name || `Material_${mergedGroups + 1}`;
      const mergedMesh = new THREE.Mesh(merged, material);
      mergedMesh.name = suffix ? `${matName}_${suffix}` : matName;
      mergedMesh.castShadow = meshes.some((m) => m.castShadow);
      mergedMesh.receiveShadow = meshes.some((m) => m.receiveShadow);
      mergedContainer.add(mergedMesh);
      afterCount++;
      mergedGroups++;
      return true;
    };

    // Only remove original meshes if at least one merge succeeded
    const ok1 = tryMergeBucket(withUv, withoutUv.length > 0 ? "uv" : "");
    const ok2 = tryMergeBucket(withoutUv, withUv.length > 0 ? "no_uv" : "");

    if (ok1 || ok2) {
      for (const m of meshes) {
        if (m.parent) m.parent.remove(m);
        if (m.geometry) m.geometry.dispose();
      }
    } else {
      afterCount += meshes.length;
    }
  }

  if (mergedContainer.children.length > 0) {
    root.add(mergedContainer);
  }

  return { beforeCount, afterCount, mergedGroups };
}

