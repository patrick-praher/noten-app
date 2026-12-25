import { Annotation, AnnotationKind } from '../api';
import { addTurn, normalize, rotationList, rotationMap, turnAnnotation, turnFraction, turnLink, turnedSize } from './rotation';

describe('rotation', () => {
  it('normalizes angles to 0, 90, 180, 270', () => {
    expect(normalize(360)).toBe(0);
    expect(normalize(-90)).toBe(270);
    expect(normalize(450)).toBe(90);
  });

  it('turns pages and drops those back at 0', () => {
    let map = addTurn(new Map(), [0, 2], 90);
    expect(rotationList(map)).toEqual([{ page: 0, angle: 90 }, { page: 2, angle: 90 }]);
    map = addTurn(map, [2], -90);
    map = addTurn(map, [0], 90);
    expect(rotationList(map)).toEqual([{ page: 0, angle: 180 }]);
    expect(rotationMap([{ page: 3, angle: 270 }, { page: 4, angle: 0 }])).toEqual(new Map([[3, 270]]));
  });

  it('swaps width and height sideways', () => {
    expect(turnedSize(600, 800, 90)).toEqual({ width: 800, height: 600 });
    expect(turnedSize(600, 800, 180)).toEqual({ width: 600, height: 800 });
  });

  it('turns points clockwise', () => {
    // top left corner goes to the top right when turned clockwise
    expect(turnFraction(0, 0, 90)).toEqual([1, 0]);
    expect(turnFraction(0, 0, 180)).toEqual([1, 1]);
    expect(turnFraction(0, 0, 270)).toEqual([0, 1]);
    // four quarter turns are a full turn
    let p: [number, number] = [0.2, 0.7];
    for (let i = 0; i < 4; i++) p = turnFraction(p[0], p[1], 90);
    expect(p[0]).toBeCloseTo(0.2);
    expect(p[1]).toBeCloseTo(0.7);
  });

  it('turns jump marks and their targets', () => {
    const link = { page: 0, x: 0.9, y: 0.1, targetPage: 1, targetY: 0.25 };
    expect(turnLink(link, 180, 0)).toEqual({ ...link, x: 0.1, y: 0.9, targetY: 0.25 });
    expect(turnLink(link, 0, 180).targetY).toBe(0.75);
    expect(turnLink(link, 0, 90).targetY).toBe(0);
  });

  it('turns drawings into the units of the turned page', () => {
    // A4 portrait: 1000 × 1414 units; turned clockwise it is 1000 × 707
    const aspect = 1.414;
    const pen: Annotation = { id: 'a', layer: 'main', kind: AnnotationKind.PEN, width: 3, points: [0, 0, 0.5, 1000, 1414, 0.8] };
    const turned = turnAnnotation(pen, 90, aspect);
    expect(turned.points).toEqual([1000, 0, 0.5, 0, 707.2, 0.8]);
    expect(turned.width).toBe(2.1);

    const text: Annotation = { id: 'b', layer: 'main', kind: AnnotationKind.TEXT, x: 100, y: 200, width: 26, text: 'rit.' };
    expect(turnAnnotation(text, 180, aspect)).toEqual({ ...text, x: 900, y: 1214 });

    // turning back restores the drawing
    const back = turnAnnotation(turned, 270, 1 / aspect);
    expect(back.points?.map(Math.round)).toEqual([0, 0, 1, 1000, 1414, 1]);
  });
});
