/**
 * Turned pages (#75): pages of a piece shown rotated in 90° steps. Drawings, jump marks and
 * crop are in the units of the turned page, so turning a page turns what is on it as well.
 */
import { Annotation, AnnotationKind, LinkPoint, PageRotation } from '../api';
import { PAGE_UNITS } from './annotations';

export type Angle = 0 | 90 | 180 | 270;

/** Clockwise angle of a page (0 when not turned). */
export type Rotations = ReadonlyMap<number, Angle>;

export function normalize(angle: number): Angle {
  return ((((Math.round(angle / 90) * 90) % 360) + 360) % 360) as Angle;
}

export function rotationMap(list: readonly PageRotation[] | undefined): Rotations {
  return new Map((list ?? []).map((r) => [r.page, normalize(r.angle)] as const).filter(([, a]) => a !== 0));
}

/** The list stored with the view settings: one entry per turned page, sorted. */
export function rotationList(map: Rotations): PageRotation[] {
  return [...map].filter(([, a]) => a !== 0).sort(([a], [b]) => a - b).map(([page, angle]) => ({ page, angle }));
}

/** Turns these pages by delta degrees (clockwise) on top of what they are turned already. */
export function addTurn(map: Rotations, pages: readonly number[], delta: number): Map<number, Angle> {
  const next = new Map(map);
  for (const p of pages) {
    const a = normalize((map.get(p) ?? 0) + delta);
    if (a) next.set(p, a); else next.delete(p);
  }
  return next;
}

/** Width and height after turning a page of this size. */
export function turnedSize(width: number, height: number, angle: Angle): { width: number; height: number } {
  return angle === 90 || angle === 270 ? { width: height, height: width } : { width, height };
}

/** A point as a part of the page (0–1) on the page turned by angle. */
export function turnFraction(x: number, y: number, angle: Angle): [number, number] {
  switch (angle) {
    case 90: return [1 - y, x];
    case 180: return [1 - x, 1 - y];
    case 270: return [y, 1 - x];
    default: return [x, y];
  }
}

/** A jump mark on a page that is turned by angle; targetTurn is how its target page turns. */
export function turnLink(link: LinkPoint, angle: Angle, targetTurn: Angle): LinkPoint {
  const [x, y] = turnFraction(link.x, link.y, angle);
  // the target is only a height: upside down it mirrors, sideways the top of the page is safest
  const targetY = targetTurn === 180 ? 1 - link.targetY : targetTurn ? 0 : link.targetY;
  return { ...link, x: round4(x), y: round4(y), targetY: round4(targetY) };
}

/**
 * A drawing on a page turned by angle. aspect is height / width of the page before turning:
 * page units are 1000 wide, so the turned page has a different scale when turned sideways.
 */
export function turnAnnotation(a: Annotation, angle: Angle, aspect: number): Annotation {
  if (!angle) return a;
  const height = PAGE_UNITS * aspect;
  const scale = angle === 180 ? 1 : PAGE_UNITS / height;
  const point = (x: number, y: number): [number, number] => {
    const [fx, fy] = turnFraction(x / PAGE_UNITS, y / height, angle);
    const turned = turnedSize(PAGE_UNITS, height, angle);
    return [r1((fx * turned.width) * scale), r1((fy * turned.height) * scale)];
  };
  const out: Annotation = { ...a };
  if (a.points) {
    const stride = a.kind === AnnotationKind.PEN ? 3 : 2;
    const points = [...a.points];
    for (let i = 0; i + 1 < points.length; i += stride) {
      [points[i], points[i + 1]] = point(points[i], points[i + 1]);
    }
    out.points = points;
  }
  if (a.x !== undefined && a.y !== undefined) [out.x, out.y] = point(a.x, a.y);
  if (a.width !== undefined) out.width = Math.min(100, Math.max(0.2, r1(a.width * scale)));
  return out;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const round4 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000;
