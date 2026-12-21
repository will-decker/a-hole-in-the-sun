import { smooth, mix } from './common.js'

// Written on the eclipse plane. Render the pointer and steer the flight from
// these same coordinates, including when the lens starts moving.
export const irisCut = 261 / 60
export const press = 63 / 60
export const release = 119 / 60
export function pointer(t) {
  const a = smooth(0, 0.99, t),
    b = smooth(1.095, 1.965, t)
  const x = 9.96 - a * 16.95 + 15.57 * b
  const y =
    mix(4.72, -2.89, a) +
    2.82 * Math.sin(Math.PI * a) -
    0.35 * Math.sin(2 * Math.PI * a) +
    6.437 * b -
    0.29 * Math.sin(b * 2 * Math.PI)
  return {
    x,
    y,
    opacity: smooth(0.005, 0.136, t) * (1 - smooth(1.921, 2.157, t)),
    active: t >= press && t < release,
  }
}
