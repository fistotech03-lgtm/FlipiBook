import * as THREE from 'three';

/**
 * Hotspot anchoring helpers.
 *
 * Hotspots are anchored to the mesh they were placed on, in that mesh's LOCAL
 * coordinates. Local coordinates never change with viewport normalization,
 * model scale/rotation, editor transforms or GLB re-export, so the pin always
 * lands on the exact same surface point in the editor and in every preview.
 *
 * Stored fields on a hotspot:
 *   anchorMeshName, meshIndex, localPosition [x,y,z], localNormal [x,y,z]
 * (legacy `position` / `normal` world fields are kept as a fallback)
 */

const round = (v, d = 5) => parseFloat(Number(v).toFixed(d));

export const collectMeshes = (root) => {
  const meshes = [];
  if (!root) return meshes;
  root.traverse((child) => {
    if ((child.isMesh || child.isSkinnedMesh) && child.geometry) meshes.push(child);
  });
  return meshes;
};

const toVec3 = (v) => {
  if (!v) return null;
  if (v.isVector3) return v.clone();
  if (Array.isArray(v)) return new THREE.Vector3(Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0);
  if (typeof v === 'object') return new THREE.Vector3(Number(v.x) || 0, Number(v.y) || 0, Number(v.z) || 0);
  return null;
};

/** Build the mesh-local anchor fields from a world-space point (and optional world normal). */
export const buildHotspotAnchor = (root, mesh, worldPoint, worldNormal) => {
  const p = toVec3(worldPoint);
  if (!root || !mesh || !p) return {};
  const meshes = collectMeshes(root);
  const meshIndex = meshes.indexOf(mesh);
  mesh.updateWorldMatrix(true, false);
  const localPos = mesh.worldToLocal(p.clone());
  const anchor = {
    anchorMeshName: mesh.name || '',
    meshIndex: meshIndex >= 0 ? meshIndex : undefined,
    localPosition: [round(localPos.x), round(localPos.y), round(localPos.z)]
  };
  const n = toVec3(worldNormal);
  if (n && n.lengthSq() > 1e-8) {
    // world -> local normal: transpose of the world normal matrix inverse = normal matrix of the inverse
    const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
    const nm = new THREE.Matrix3().getNormalMatrix(inv);
    n.applyMatrix3(nm).normalize();
    anchor.localNormal = [round(n.x, 4), round(n.y, 4), round(n.z, 4)];
  }
  return anchor;
};

/** Find the mesh a hotspot is anchored to inside `root` (name first, traversal index as tie-break/fallback). */
export const findAnchorMesh = (root, hs, meshes = collectMeshes(root)) => {
  if (!hs || meshes.length === 0) return null;
  const idx = Number.isInteger(hs.meshIndex) ? hs.meshIndex : -1;
  const name = hs.anchorMeshName ?? hs.meshName;
  if (name) {
    const named = meshes.filter((m) => m.name === name);
    if (named.length === 1) return named[0];
    if (named.length > 1) return (idx >= 0 && meshes[idx]?.name === name) ? meshes[idx] : named[0];
  }
  return idx >= 0 && meshes[idx] ? meshes[idx] : null;
};

/** Resolve a hotspot's current world position/normal from its mesh anchor. Returns null if not anchorable. */
export const resolveHotspotWorld = (root, hs, meshes) => {
  if (!hs || !Array.isArray(hs.localPosition)) return null;
  const mesh = findAnchorMesh(root, hs, meshes);
  if (!mesh) return null;
  mesh.updateWorldMatrix(true, false);
  const wp = toVec3(hs.localPosition).applyMatrix4(mesh.matrixWorld);
  let normal = null;
  if (Array.isArray(hs.localNormal)) {
    const n = toVec3(hs.localNormal);
    if (n.lengthSq() > 1e-8) {
      n.applyMatrix3(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)).normalize();
      normal = [n.x, n.y, n.z];
    }
  }
  return { position: [wp.x, wp.y, wp.z], normal };
};

/** Add anchor fields to legacy hotspots (world-only) using the scene they were authored in. */
export const migrateHotspotAnchors = (root, hotspots) => {
  if (!root || !Array.isArray(hotspots)) return { hotspots, changed: false };
  const meshes = collectMeshes(root);
  if (meshes.length === 0) return { hotspots, changed: false };
  root.updateMatrixWorld(true);
  let changed = false;
  const next = hotspots.map((hs) => {
    if (!hs || Array.isArray(hs.localPosition) || !hs.position) return hs;
    let mesh = hs.meshUuid ? meshes.find((m) => m.uuid === hs.meshUuid) : null;
    if (!mesh) {
      // Pick the mesh whose bounds are closest to the saved point (prefer matching name on ties)
      const p = toVec3(hs.position);
      const name = hs.anchorMeshName ?? hs.meshName;
      let best = Infinity;
      const box = new THREE.Box3();
      meshes.forEach((m) => {
        box.setFromObject(m);
        const d = box.distanceToPoint(p) - (m.name === name ? 1e-4 : 0);
        if (d < best) { best = d; mesh = m; }
      });
    }
    if (!mesh) return hs;
    changed = true;
    return { ...hs, ...buildHotspotAnchor(root, mesh, hs.position, hs.normal) };
  });
  return { hotspots: next, changed };
};
