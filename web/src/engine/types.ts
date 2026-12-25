export type Vec = { x: number; y: number };
export type Body = {
  id: string;
  name: string;
  mass: number;
  radius: number;
  color: string;
  pos: Vec;
  vel: Vec;
  parent?: string;
  trail: Vec[];
  gravitationalSource?: boolean;
  atmosphere?: { height: number; scaleHeight: number; surfaceDensity: number };
};
export type World = {
  bodies: Body[];
  time: number;
  dt: number;
  G: number;
  softening: number;
  collisions: boolean;
};
export const vec = (x = 0, y = 0): Vec => ({ x, y });
export const cloneWorld = (w: World): World => ({
  ...w,
  bodies: w.bodies.map((b) => ({ ...b, pos: { ...b.pos }, vel: { ...b.vel }, trail: [] })),
});
