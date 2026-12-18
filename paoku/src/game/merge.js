import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 将静态 Group 内同材质的普通网格合并为单个 Mesh，大幅减少 draw call。
// 带贴图的网格（牌匾、桥面等）与 Sprite 保持独立；父级自身的变换保留。
const _inv = new THREE.Matrix4();
const _rel = new THREE.Matrix4();

export function mergeStaticMeshes(root) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();

  const buckets = new Map();
  const remove = [];

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const mat = obj.material;
    if (!mat || Array.isArray(mat) || mat.map) return;
    // 跳过本身带有需要独立动画/引用的网格（由调用方保证不传入）
    const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    _rel.multiplyMatrices(_inv, obj.matrixWorld);
    geo.applyMatrix4(_rel);
    // 统一属性：只保留 position / normal / uv，避免属性集不一致导致合并失败
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    }
    if (!geo.attributes.uv) {
      const count = geo.attributes.position.count;
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const key = mat.uuid;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat, geos: [] };
      buckets.set(key, bucket);
    }
    bucket.geos.push(geo);
    remove.push(obj);
  });

  for (const obj of remove) {
    if (obj.parent) obj.parent.remove(obj);
  }

  for (const { mat, geos } of buckets.values()) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.frustumCulled = true;
    root.add(mesh);
  }

  // 清理已经变空的 Group（保留 Sprite、带贴图网格所在的分组）
  const prune = (node) => {
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i];
      prune(child);
      if (child.isGroup && child.children.length === 0) node.remove(child);
    }
  };
  prune(root);
  return root;
}
