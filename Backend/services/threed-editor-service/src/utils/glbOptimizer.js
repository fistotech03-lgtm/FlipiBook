const fs = require("fs");
const path = require("path");

const MESH_OPTIMIZE_THRESHOLD = 1000;

/**
 * Optimizes a GLB file on disk using @gltf-transform (if installed) when it
 * contains more than MESH_OPTIMIZE_THRESHOLD meshes.
 * Runs: dedup -> flatten -> join (merge static meshes by material) -> prune.
 * Never throws: if optimization is skipped or fails, leaves the original file intact.
 */
async function optimizeGlbFileIfNeeded(filePath, options = {}) {
  const threshold = options.threshold ?? MESH_OPTIMIZE_THRESHOLD;

  if (!filePath || !fs.existsSync(filePath)) {
    return { optimized: false, reason: "file-not-found" };
  }

  const ext = path.extname(filePath).toLowerCase();
  if (ext !== ".glb") {
    return { optimized: false, reason: "not-glb" };
  }

  let NodeIO, dedup, flatten, join, prune;
  try {
    ({ NodeIO } = await import("@gltf-transform/core"));
    ({ dedup, flatten, join, prune } = await import("@gltf-transform/functions"));
  } catch {
    console.warn(
      "[glbOptimizer] @gltf-transform packages not installed; skipping server-side GLB optimization."
    );
    return { optimized: false, reason: "packages-not-installed" };
  }

  try {
    const beforeBytes = fs.statSync(filePath).size;
    const io = new NodeIO();
    const doc = await io.read(filePath);
    const beforeMeshes = doc.getRoot().listMeshes().length;

    if (beforeMeshes < threshold) {
      return {
        optimized: false,
        reason: "below-threshold",
        beforeMeshes,
        beforeBytes
      };
    }

    await doc.transform(
      dedup(),
      flatten(),
      join({ keepNamed: false }),
      prune()
    );

    const afterMeshes = doc.getRoot().listMeshes().length;
    const tmpPath = `${filePath}.opt.glb`;
    await io.write(tmpPath, doc);
    fs.renameSync(tmpPath, filePath);
    const afterBytes = fs.statSync(filePath).size;

    console.log(
      `[glbOptimizer] Optimized ${path.basename(filePath)}: ` +
        `${beforeMeshes} -> ${afterMeshes} meshes, ` +
        `${(beforeBytes / 1048576).toFixed(2)} MB -> ${(afterBytes / 1048576).toFixed(2)} MB`
    );

    return {
      optimized: true,
      beforeMeshes,
      afterMeshes,
      beforeBytes,
      afterBytes
    };
  } catch (err) {
    console.error("[glbOptimizer] Failed to optimize GLB, keeping original:", err);
    return { optimized: false, reason: "error", error: err.message };
  }
}

module.exports = {
  optimizeGlbFileIfNeeded,
  MESH_OPTIMIZE_THRESHOLD
};

