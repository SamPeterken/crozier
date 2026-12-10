/* Three.js r160 SkeletonUtils.clone (MIT License) — classic non-ESM IIFE for Crozier HQ */
(function () {
  function parallelTraverse(a, b, callback) {
    callback(a, b);
    for (let i = 0; i < a.children.length; i++) {
      parallelTraverse(a.children[i], b.children[i], callback);
    }
  }

  function clone(source) {
    const sourceLookup = new Map();
    const cloneLookup = new Map();
    const cloned = source.clone();

    parallelTraverse(source, cloned, function (sourceNode, clonedNode) {
      sourceLookup.set(clonedNode, sourceNode);
      cloneLookup.set(sourceNode, clonedNode);
    });

    cloned.traverse(function (node) {
      if (!node.isSkinnedMesh) return;
      const sourceMesh = sourceLookup.get(node);
      const sourceBones = sourceMesh.skeleton.bones;
      node.skeleton = sourceMesh.skeleton.clone();
      node.bindMatrix.copy(sourceMesh.bindMatrix);
      node.skeleton.bones = sourceBones.map(function (bone) {
        return cloneLookup.get(bone);
      });
      node.bind(node.skeleton, node.bindMatrix);
    });

    return cloned;
  }

  if (typeof window !== "undefined" && window.THREE) {
    window.THREE.SkeletonUtils = { clone: clone };
  }
})();
