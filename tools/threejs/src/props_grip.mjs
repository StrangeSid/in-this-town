// NEON-002 True Bone-Attached Prop Holding & Carrying System
// Implements NEON_UPGRADE_CONSULT.md §4 & frozen API §7.2.
import * as THREE from "three";

const DEG2RAD = Math.PI / 180;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _IDENT_Q = new THREE.Quaternion();
const _vObjUp = new THREE.Vector3();
const _vOff = new THREE.Vector3();
const _vTargetLocal = new THREE.Vector3();
const _vDiff = new THREE.Vector3();
const _qParentWorld = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qCandWorld = new THREE.Quaternion();
const _qAlign = new THREE.Quaternion();
const _qAlignPartial = new THREE.Quaternion();
const _qFinalWorld = new THREE.Quaternion();
const _qBaseLocal = new THREE.Quaternion();
const _eulerTmp = new THREE.Euler();

// Bone-local socket definitions (verified against rigs.glb binary: Arm.L/Arm.R restQuat = Rx(180°))
export const SOCKET_DEFS = {
  handR_socket:       { parentBone: "Arm.R", localPos: [-0.01, 1.76, -0.18], worldRest: [-1.49, 2.12,  0.18] },
  handL_socket:       { parentBone: "Arm.L", localPos: [ 0.01, 1.76, -0.18], worldRest: [ 1.49, 2.12,  0.18] },
  wristR_socket:      { parentBone: "Arm.R", localPos: [-0.01, 1.51,  0.00], worldRest: [-1.49, 2.37,  0.00] },
  wristL_socket:      { parentBone: "Arm.L", localPos: [ 0.01, 1.51,  0.00], worldRest: [ 1.49, 2.37,  0.00] },
  chest_carry_socket: { parentBone: "Torso", localPos: [ 0.00, 1.05,  0.92], worldRest: [ 0.00, 3.05,  0.92] },
  shoulder_socket:    { parentBone: "Torso", localPos: [-1.18, 1.78,  0.12], worldRest: [-1.18, 3.78,  0.12] },
  shoulderL_socket:   { parentBone: "Torso", localPos: [ 1.18, 1.78,  0.12], worldRest: [ 1.18, 3.78,  0.12] },
  neck_socket:        { parentBone: "Torso", localPos: [ 0.00, 1.96,  0.00], worldRest: [ 0.00, 3.96,  0.00] },
  back_socket:        { parentBone: "Torso", localPos: [ 0.00, 1.15, -0.62], worldRest: [ 0.00, 3.15, -0.62] },
};

/**
 * Creates and attaches all 9 standardized bone sockets to a BouxR6 character.
 * Every socket quaternion is set to parentBone.restQuat.invert() so at rest pose
 * socket local (+X=char left, +Y=world up, +Z=char forward) — fixing Arm.L/R Rx(180°)!
 */
export function attachSocketsToChar(charObj) {
  if (charObj.sockets) return charObj.sockets;
  const sockets = {};
  const bones = charObj.bones || {};
  const fallbackParent = charObj.rig || charObj.container;

  for (const [name, def] of Object.entries(SOCKET_DEFS)) {
    const bone = bones[def.parentBone] || fallbackParent;
    const socket = new THREE.Object3D();
    socket.name = `socket_${name}`;
    socket.position.set(def.localPos[0], def.localPos[1], def.localPos[2]);

    const restQuat = bone?.userData?.restQuat;
    if (restQuat && restQuat.isQuaternion) {
      socket.quaternion.copy(restQuat).invert();
    } else if (def.parentBone === "Arm.L" || def.parentBone === "Arm.R") {
      socket.quaternion.set(1, 0, 0, 0).invert();
    } else {
      socket.quaternion.identity();
    }

    socket.userData.socketName = name;
    socket.userData.parentBone = def.parentBone;
    socket.userData.localPos = [...def.localPos];
    socket.userData.worldRest = [...def.worldRest];

    if (bone) bone.add(socket);
    sockets[name] = socket;
  }

  charObj.sockets = sockets;
  return sockets;
}

export class GripController {
  constructor() {
    this.grips = new Map();
  }

  /**
   * Parents obj to charObj.sockets[socketName] with offset/rotDeg/scale/uprightBlend.
   */
  attach(
    id,
    obj,
    charObj,
    socketName,
    { offset = [0, 0, 0], rotDeg = [0, 0, 0], scale = null, uprightBlend = 0.0 } = {}
  ) {
    if (!obj || !charObj) return null;
    const sockets = charObj.sockets || attachSocketsToChar(charObj);
    const socket = sockets[socketName] || sockets[socketName + "_socket"];
    if (!socket) {
      console.warn(`[GripController] Unknown socket ${socketName}`);
      return null;
    }

    const existing = this.grips.get(id);
    const origParent = existing ? existing.origParent : obj.parent;
    const origScale = existing ? existing.origScale : obj.scale.clone();

    if (obj.parent !== socket) {
      socket.add(obj);
    }

    const rec = {
      id,
      obj,
      charObj,
      socketName,
      socket,
      offset: [Number(offset[0] || 0), Number(offset[1] || 0), Number(offset[2] || 0)],
      rotDeg: [Number(rotDeg[0] || 0), Number(rotDeg[1] || 0), Number(rotDeg[2] || 0)],
      scale,
      uprightBlend: Math.max(0, Math.min(1, Number(uprightBlend || 0))),
      origParent,
      origScale,
    };
    this.grips.set(id, rec);
    this._applyLocalTransform(rec);
    this._applyUpright(rec);
    socket.updateMatrixWorld(true);
    obj.updateMatrixWorld(true);
    return rec;
  }

  setTransform(id, { offset, rotDeg, uprightBlend, scale } = {}) {
    const rec = this.grips.get(id);
    if (!rec) return false;
    if (offset !== undefined) {
      rec.offset = [Number(offset[0] || 0), Number(offset[1] || 0), Number(offset[2] || 0)];
    }
    if (rotDeg !== undefined) {
      rec.rotDeg = [Number(rotDeg[0] || 0), Number(rotDeg[1] || 0), Number(rotDeg[2] || 0)];
    }
    if (uprightBlend !== undefined) {
      rec.uprightBlend = Math.max(0, Math.min(1, Number(uprightBlend || 0)));
    }
    if (scale !== undefined) {
      rec.scale = scale;
    }
    this._applyLocalTransform(rec);
    this._applyUpright(rec);
    if (rec.socket) rec.socket.updateMatrixWorld(true);
    rec.obj.updateMatrixWorld(true);
    return true;
  }

  detachToWorld(id, worldParent = null) {
    const rec = this.grips.get(id);
    if (!rec) return false;
    const targetParent = worldParent || rec.origParent;
    if (targetParent) {
      if (rec.obj.parent) rec.obj.parent.updateMatrixWorld(true);
      targetParent.updateMatrixWorld(true);
      targetParent.attach(rec.obj);
      rec.obj.updateMatrixWorld(true);
    }
    this.grips.delete(id);
    return true;
  }

  isAttached(id) {
    const rec = this.grips.get(id);
    return !!(rec && rec.obj && rec.obj.parent === rec.socket);
  }

  get(id) {
    return this.grips.get(id) || null;
  }

  clear() {
    for (const id of [...this.grips.keys()]) {
      this.grips.delete(id);
    }
  }

  _applyLocalTransform(rec) {
    const { obj, offset, rotDeg, scale } = rec;
    obj.position.set(offset[0], offset[1], offset[2]);
    _eulerTmp.set(rotDeg[0] * DEG2RAD, rotDeg[1] * DEG2RAD, rotDeg[2] * DEG2RAD, "XYZ");
    obj.quaternion.setFromEuler(_eulerTmp);
    if (scale !== null && scale !== undefined) {
      if (typeof scale === "number") {
        obj.scale.setScalar(scale);
      } else if (Array.isArray(scale) && scale.length >= 3) {
        obj.scale.set(scale[0], scale[1], scale[2]);
      } else if (scale.isVector3) {
        obj.scale.copy(scale);
      }
    } else {
      obj.scale.copy(rec.origScale);
    }
  }

  _applyUpright(rec) {
    const blend = rec.uprightBlend;
    if (blend <= 0.001) return;
    const { obj, socket } = rec;
    socket.updateWorldMatrix(true, false);
    socket.getWorldQuaternion(_qParentWorld);

    // Candidate world quaternion from local base
    _qCandWorld.multiplyQuaternions(_qParentWorld, obj.quaternion);
    _vObjUp.set(0, 1, 0).applyQuaternion(_qCandWorld).normalize();

    // Minimal rotation aligning object's local +Y to world up (0,1,0)
    _qAlign.setFromUnitVectors(_vObjUp, WORLD_UP);
    _qAlignPartial.copy(_IDENT_Q).slerp(_qAlign, blend);
    _qFinalWorld.multiplyQuaternions(_qAlignPartial, _qCandWorld);

    // Convert back into socket local space
    _qParentInv.copy(_qParentWorld).invert();
    obj.quaternion.multiplyQuaternions(_qParentInv, _qFinalWorld).normalize();
  }

  /**
   * Updates uprightBlend after char container matrices are updated.
   * Optional charList parameter accepted for compatibility with both update() and update(chars).
   */
  update(charList = null) {
    for (const rec of this.grips.values()) {
      if (rec.charObj?.container) rec.charObj.container.updateMatrixWorld(true);
      this._applyLocalTransform(rec);
      this._applyUpright(rec);
      if (rec.socket) rec.socket.updateMatrixWorld(true);
      rec.obj.updateMatrixWorld(true);
    }
  }
}

/**
 * Computes exact world-space contact between a bone socket and a target point on an object.
 * Returns { handWorld, targetWorld, dist, pushNormal }.
 */
export function solveWorldContactPush({
  charObj,
  socketName = "handR_socket",
  targetObj,
  targetContactLocal = [0, 0, 0],
}) {
  const sockets = charObj.sockets || attachSocketsToChar(charObj);
  const socket = sockets[socketName] || sockets[socketName.replace(/_socket$/, "") + "_socket"] || sockets[socketName.replace(/_socket$/, "")];
  if (charObj.container) charObj.container.updateMatrixWorld(true);
  if (targetObj) targetObj.updateMatrixWorld(true);

  const handWorld = new THREE.Vector3();
  if (socket) {
    socket.getWorldPosition(handWorld);
  } else {
    charObj.container.getWorldPosition(handWorld);
  }

  const targetWorld = new THREE.Vector3();
  if (targetContactLocal && targetContactLocal.isVector3) {
    _vTargetLocal.copy(targetContactLocal);
  } else {
    _vTargetLocal.set(
      Number(targetContactLocal?.[0] || 0),
      Number(targetContactLocal?.[1] || 0),
      Number(targetContactLocal?.[2] || 0)
    );
  }
  if (targetObj?.matrixWorld) {
    targetWorld.copy(_vTargetLocal).applyMatrix4(targetObj.matrixWorld);
  } else {
    targetWorld.copy(_vTargetLocal);
  }

  _vDiff.copy(targetWorld).sub(handWorld);
  const dist = _vDiff.length();
  const pushNormal = dist > 1e-5 ? _vDiff.clone().divideScalar(dist) : new THREE.Vector3(1, 0, 0);
  return { handWorld, targetWorld, dist, pushNormal };
}
