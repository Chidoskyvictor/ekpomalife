import { Quaternion, Vector3, type Matrix4, type Object3D } from 'three'

/*
 * Paired affectionate poses (hug, kiss, cuddle, hold hands, slow dance), posed procedurally on the
 * rigged skeleton on top of the idle clip: no extra baked clips, works on the male and female rig.
 * Each arm segment is aimed at a direction given in the character's own space (x = its left,
 * y = up, z = forward) so the result doesn't depend on how the bones happen to be oriented.
 * If the bones can't be found, nothing is applied and the figure just idles (graceful fallback).
 */

export type PairPose = 'hug' | 'cheek' | 'kiss' | 'slowdance' | 'cuddle-l' | 'cuddle-r' | 'hands-l' | 'hands-r'

export const PAIR_POSE_IDS: readonly string[] = ['hug', 'cheek', 'kiss', 'slowdance', 'cuddle-l', 'cuddle-r', 'hands-l', 'hands-r']
export const isPairPose = (pose: string | null | undefined): pose is PairPose => !!pose && PAIR_POSE_IDS.includes(pose)

type Dir = [number, number, number]
type ArmAim = { upper: Dir; lower: Dir }
type Aim = {
  l?: ArmAim
  r?: ArmAim
  /** Head turn (yaw) / tilt (roll) / nod (pitch), degrees, in character space. */
  head?: [yaw: number, roll: number, pitch: number]
  /** Lean of the upper body toward the partner: roll about the forward axis (deg, + = toward the character's left) and pitch. */
  lean?: [roll: number, pitch: number]
  sway?: number
}

export function aimFor(pose: PairPose): Aim {
  switch (pose) {
    case 'hug':
      // Arms go round the other's back: forward-out then in
      return {
        l: { upper: [0.42, 0.3, 0.85], lower: [-0.7, 0.1, 0.7] },
        r: { upper: [-0.42, 0.3, 0.85], lower: [0.7, 0.1, 0.7] },
        head: [0, 12, 8],
        lean: [0, 6],
      }
    case 'kiss':
      return {
        l: { upper: [0.45, 0.2, 0.85], lower: [-0.6, 0.35, 0.7] },
        r: { upper: [-0.4, 0.45, 0.8], lower: [0.55, 0.55, 0.6] },
        head: [0, 8, 14],
        lean: [0, 8],
      }
    case 'cheek':
      return {
        l: { upper: [0.5, 0.25, 0.8], lower: [-0.55, 0.45, 0.65] },
        head: [28, 6, 4],
        lean: [4, 5],
      }
    case 'slowdance':
      return {
        l: { upper: [0.4, -0.05, 0.9], lower: [-0.3, 0.15, 0.95] },
        r: { upper: [-0.4, -0.05, 0.9], lower: [0.3, 0.15, 0.95] },
        head: [0, 8, 4],
        sway: 5,
      }
    case 'cuddle-l':
    case 'cuddle-r': {
      // Arm round the partner's back on their side; head resting toward them
      const s = pose === 'cuddle-l' ? 1 : -1
      const arm: ArmAim = { upper: [s * 0.85, 0.2, -0.3], lower: [s * 0.9, 0.05, 0.35] }
      return { [s === 1 ? 'l' : 'r']: arm, head: [0, s * 14, 6], lean: [s * 6, 4] }
    }
    case 'hands-l':
    case 'hands-r': {
      const s = pose === 'hands-l' ? 1 : -1
      const arm: ArmAim = { upper: [s * 0.5, -0.85, 0.15], lower: [s * 0.4, -0.85, 0.3] }
      return { [s === 1 ? 'l' : 'r']: arm, head: [s * 12, 0, 0] }
    }
  }
}

export type PairBones = {
  upperL: Object3D
  lowerL: Object3D
  handL: Object3D
  upperR: Object3D
  lowerR: Object3D
  handR: Object3D
  spine: Object3D | null
  chest: Object3D | null
  head: Object3D | null
}

const find = (root: Object3D, re: RegExp): Object3D | null => {
  let hit: Object3D | null = null
  root.traverse((o) => {
    if (!hit && (o as { isBone?: boolean }).isBone && re.test(o.name.replace(/[\s._-]/g, ''))) hit = o
  })
  return hit
}

/** The bones this needs (names like UpperArm.L, which GLTF turns into UpperArmL), or null for a different rig. */
export function findPairBones(root: Object3D): PairBones | null {
  const upperL = find(root, /^upperarml$/i)
  const lowerL = find(root, /^lowerarml$/i)
  const handL = find(root, /^handl$/i)
  const upperR = find(root, /^upperarmr$/i)
  const lowerR = find(root, /^lowerarmr$/i)
  const handR = find(root, /^handr$/i)
  if (!upperL || !lowerL || !handL || !upperR || !lowerR || !handR) return null
  return { upperL, lowerL, handL, upperR, lowerR, handR, spine: find(root, /^spine$/i), chest: find(root, /^chest$/i), head: find(root, /^head$/i) }
}

const wp = new Vector3()
const wq = new Quaternion()
const tmpA = new Vector3()
const tmpB = new Vector3()
const qa = new Quaternion()
const qb = new Quaternion()
const qc = new Quaternion()

/** Rotate `bone` (in the world) by `world`, blended in by `w` on top of whatever pose it has now. */
function rotateWorld(bone: Object3D, world: Quaternion, w: number) {
  bone.parent?.updateWorldMatrix(true, false)
  const p = bone.parent ? bone.parent.getWorldQuaternion(qa) : qa.identity()
  // L' = P^-1 * R * P * L
  qb.copy(p).invert().multiply(world).multiply(p).multiply(bone.quaternion)
  bone.quaternion.slerp(qb, w)
}

/** Turn `bone` so the direction toward `child` points along `dir` (world). */
function aimBone(bone: Object3D, child: Object3D, dir: Vector3, w: number) {
  bone.updateWorldMatrix(true, false)
  child.updateWorldMatrix(true, false)
  tmpA.setFromMatrixPosition(bone.matrixWorld)
  tmpB.setFromMatrixPosition(child.matrixWorld).sub(tmpA)
  if (tmpB.lengthSq() < 1e-8) return
  qc.setFromUnitVectors(tmpB.normalize(), dir)
  rotateWorld(bone, qc, w)
}

const dirOf = (frame: Quaternion, d: Dir) => wp.set(d[0], d[1], d[2]).normalize().applyQuaternion(frame).clone()

/**
 * Pose the skeleton. `frame` = the figure's orientation in the world (heading); `w` = 0..1 blend
 * (fades in and out); `t` = seconds (for the slow dance sway).
 */
export function applyPairPose(bones: PairBones, pose: PairPose, frame: Quaternion, w: number, t: number) {
  if (w <= 0.001) return
  const aim = aimFor(pose)
  const rad = Math.PI / 180
  const axis = (v: Dir) => tmpA.set(v[0], v[1], v[2]).applyQuaternion(frame).clone()

  // Body first (spine/chest/head), arms after so they follow the lean
  if (aim.lean || aim.sway) {
    const [roll, pitch] = aim.lean ?? [0, 0]
    const sway = (aim.sway ?? 0) * Math.sin(t * 1.8)
    if (bones.spine) {
      wq.setFromAxisAngle(axis([0, 0, 1]), (-roll + sway) * rad * 0.5).multiply(qc.setFromAxisAngle(axis([1, 0, 0]), pitch * rad * 0.5))
      rotateWorld(bones.spine, wq.clone(), w)
    }
    if (bones.chest) {
      wq.setFromAxisAngle(axis([0, 0, 1]), (-roll + sway) * rad * 0.5).multiply(qc.setFromAxisAngle(axis([1, 0, 0]), pitch * rad * 0.5))
      rotateWorld(bones.chest, wq.clone(), w)
    }
  }
  if (aim.head && bones.head) {
    const [yaw, roll, pitch] = aim.head
    wq.setFromAxisAngle(axis([0, 1, 0]), yaw * rad)
      .multiply(qc.setFromAxisAngle(axis([0, 0, 1]), -roll * rad))
      .multiply(qc.setFromAxisAngle(axis([1, 0, 0]), pitch * rad))
    rotateWorld(bones.head, wq.clone(), w)
  }
  if (aim.l) {
    aimBone(bones.upperL, bones.lowerL, dirOf(frame, aim.l.upper), w)
    aimBone(bones.lowerL, bones.handL, dirOf(frame, aim.l.lower), w)
  }
  if (aim.r) {
    aimBone(bones.upperR, bones.lowerR, dirOf(frame, aim.r.upper), w)
    aimBone(bones.lowerR, bones.handR, dirOf(frame, aim.r.lower), w)
  }
}

const shoulder = new Vector3()
const elbow = new Vector3()
const along = new Vector3()

/** Bend an arm so its wrist reaches `wrist` (world), elbow falling toward `pole` (world direction). */
function reachArm(upper: Object3D, lower: Object3D, hand: Object3D, wrist: Vector3, pole: Vector3, w: number) {
  hand.updateWorldMatrix(true, false)
  shoulder.setFromMatrixPosition(upper.matrixWorld)
  const a = shoulder.distanceTo(tmpA.setFromMatrixPosition(lower.matrixWorld))
  const b = tmpA.distanceTo(tmpB.setFromMatrixPosition(hand.matrixWorld))
  along.copy(wrist).sub(shoulder)
  const d = Math.min(a + b - 0.005, Math.max(0.05, along.length()))
  along.normalize()
  const x = (a * a - b * b + d * d) / (2 * d)
  const side = pole.clone().addScaledVector(along, -pole.dot(along)).normalize()
  elbow.copy(shoulder).addScaledVector(along, x).addScaledVector(side, Math.sqrt(Math.max(0, a * a - x * x)))
  aimBone(upper, lower, elbow.clone().sub(shoulder).normalize(), w)
  lower.updateWorldMatrix(true, false)
  aimBone(lower, hand, wrist.clone().sub(tmpA.setFromMatrixPosition(lower.matrixWorld)).normalize(), w)
}

/** Where the wrists rest at a computer, in the figure's own space (x = its left, y up, z forward; metres from its feet). */
export const EXAM_WRISTS = { l: [0.12, 1.1, 0.27] as Dir, r: [-0.16, 1.1, 0.27] as Dir }

/**
 * Sitting an exam, on top of the sit clip: left hand resting on the keys, right hand on the mouse, eyes on the
 * screen, all still. `click` = 0..1 while the right hand clicks. `origin` = the figure's own frame in the world.
 */
export function applyExamPose(bones: PairBones, origin: Matrix4, frame: Quaternion, w: number, click: number) {
  if (w <= 0.001) return
  if (bones.head) rotateWorld(bones.head, wq.setFromAxisAngle(tmpA.set(1, 0, 0).applyQuaternion(frame).clone(), (8 * Math.PI) / 180).clone(), w)
  const at = (d: Dir, dy = 0, dz = 0) => new Vector3(d[0], d[1] + dy, d[2] + dz).applyMatrix4(origin)
  const pole = (x: number) => new Vector3(x, -1, -0.15).normalize().applyQuaternion(frame)
  reachArm(bones.upperL, bones.lowerL, bones.handL, at(EXAM_WRISTS.l), pole(0.45), w)
  reachArm(bones.upperR, bones.lowerR, bones.handR, at(EXAM_WRISTS.r, -click * 0.012, click * 0.012), pole(-0.45), w)
}

/**
 * Typing at a desk, on top of the sit clip: both forearms reach forward and down to the keys, the
 * hands patter in turn, the head tips toward the screen. `w` = 0..1 blend, `t` = seconds.
 */
export function applyTypePose(bones: PairBones, frame: Quaternion, w: number, t: number) {
  if (w <= 0.001) return
  const rad = Math.PI / 180
  // Quick, uneven patter: two out-of-step oscillators per hand
  const tapL = Math.sin(t * 17) * 0.5 + Math.sin(t * 7.3 + 1) * 0.5
  const tapR = Math.sin(t * 15 + 2) * 0.5 + Math.sin(t * 6.1) * 0.5
  if (bones.head) {
    wq.setFromAxisAngle(tmpA.set(1, 0, 0).applyQuaternion(frame).clone(), (10 + Math.sin(t * 0.8) * 3) * rad)
    rotateWorld(bones.head, wq.clone(), w)
  }
  const arm = (side: 1 | -1, tap: number, upper: ArmAim['upper'], lower: ArmAim['lower']) => {
    const u = side === 1 ? bones.upperL : bones.upperR
    const l = side === 1 ? bones.lowerL : bones.lowerR
    const h = side === 1 ? bones.handL : bones.handR
    aimBone(u, l, dirOf(frame, upper), w)
    aimBone(l, h, dirOf(frame, [lower[0], lower[1] + tap * 0.12, lower[2]]), w)
  }
  arm(1, tapL, [0.2, -0.75, 0.5], [0.1, -0.35, 0.9])
  arm(-1, tapR, [-0.2, -0.75, 0.5], [-0.1, -0.35, 0.9])
}
