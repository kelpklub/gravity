import type { Vec, World } from '../engine/types';

export function launchVelocityForDrag(
  world: World,
  parentId: string | undefined,
  position: Vec,
  deltaPixels: Vec,
  referencePixels = 150,
): Vec {
  const parent = world.bodies.find(body => body.id === parentId);
  if (!parent) return { x: deltaPixels.x / referencePixels, y: deltaPixels.y / referencePixels };
  const distance = Math.max(Math.hypot(position.x - parent.pos.x, position.y - parent.pos.y), parent.radius * 1.2);
  const circularSpeed = Math.sqrt(world.G * (parent.mass + 0.08) / distance);
  const scale = circularSpeed / referencePixels;
  return { x: deltaPixels.x * scale, y: deltaPixels.y * scale };
}

export function worldVelocityFromRelative(world: World, parentId: string | undefined, relative: Vec): Vec {
  const parent = world.bodies.find(body => body.id === parentId);
  return { x: relative.x + (parent?.vel.x ?? 0), y: relative.y + (parent?.vel.y ?? 0) };
}
