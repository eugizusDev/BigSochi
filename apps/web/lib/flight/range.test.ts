import { describe, expect, it } from 'vitest';
import { airPath, insideRegion } from '../airway.js';
import { createHeightField } from './heightField.js';
import { insideFlight, kmFromSochi, localWeight, project, unproject, regionalPath } from './range.js';
import { sceneSize } from './grid.js';

describe('regional flight', () => {
  it('uses a 400 km geodesic circle, independent of the planner rectangle', () => {
    expect(insideFlight({ lng: 39.73, lat: 47.19 })).toBe(true);
    expect(insideFlight({ lng: 39.73, lat: 47.21 })).toBe(false);
    expect(insideFlight({ lng: 44.65, lat: 43.60 })).toBe(true);
    expect(insideFlight({ lng: 44.75, lat: 43.60 })).toBe(false);
    expect(insideFlight({ lng: 44.65, lat: 47.19 })).toBe(false);
    expect(insideFlight({ lng: 399.73, lat: 43.6 })).toBe(false);
    expect(insideFlight({ lng: NaN, lat: 43.6 })).toBe(false);
    expect(kmFromSochi({ lng: 42.4392, lat: 43.355 })).toBeCloseTo(220, -1);
    expect(insideRegion({ lng: 42.4392, lat: 43.355 })).toBe(false);
  });

  it('crosses the old edge without clipping and stays inside on curved legs', () => {
    const pins = [{lng:39.73,lat:43.6},{lng:39.5,lat:47.19},{lng:40,lat:47.18},{lng:42.5,lat:43.5}];
    const {coordinates, stopIndices} = regionalPath(pins);
    expect(coordinates.some(([x,y])=>x>41 && y>44.1)).toBe(true);
    expect(coordinates.every(([lng,lat]) => insideFlight({lng,lat}))).toBe(true);
    expect(coordinates[stopIndices[1]!]).toEqual([39.5,47.19]);
    const local = [pins[0]!, {lng:40.2,lat:43.8}];
    expect(regionalPath(local)).toEqual(airPath(local));
  });

  it('anchors both grids at the same origin and blends inside every edge', () => {
    const p = project(42.4392,43.355);
    const ll = unproject(p);
    expect(ll.lng).toBeCloseTo(42.4392, 9);
    expect(ll.lat).toBeCloseTo(43.355, 9);
    const edge = sceneSize().widthKm / 2;
    expect(localWeight(0,0)).toBe(1);
    expect(localWeight(edge-1,0)).toBeCloseTo(.5);
    expect(localWeight(-edge,0)).toBe(0);
    expect(localWeight(0,80)).toBe(0);
  });

  it('samples a second DEM at its own scale, including missing tile neighbours', () => {
    const field = createHeightField(new Int16Array([0,100,200,300]), {
      cols: 4, rows: 4, tile: 2, stepX: 2, stepY: 2, x: -20, z: 30, dx: .1, dz: .2,
    });
    expect(field.heightKm(-19.9,30.2)).toBeCloseTo(.15);
    field.setTile(0,0,new Float32Array(4).fill(1000));
    field.setWeight(0,0,1);
    expect(field.heightKm(-19.85,30.2)).toBeCloseTo(.6);
    expect(field.heightKm(-19.7,30.6)).toBeCloseTo(.3);
  });

  it('tapers the detailed grid before a ring slot can be reused', () => {
    const field = createHeightField(new Int16Array(4).fill(100), {
      cols: 16, rows: 16, tile: 16, stepX: 8, stepY: 8, x: 0, z: 0, dx: 1, dz: 1,
    });
    field.setTile(0, 0, new Float32Array(256).fill(900));
    field.setWeight(0, 0, 1);
    field.setFocus(1, 1, 8);
    expect(field.heightKm(7, 1)).toBeCloseTo(.9);
    expect(field.heightKm(1, 8)).toBeCloseTo(.5);
    expect(field.heightKm(9, 1)).toBeCloseTo(.1);
    field.dropTile(0, 0);
    expect(field.heightKm(9, 1)).toBeCloseTo(.1);
  });

  it('joins a missing mountain tile gradually, then restores detail on both sides', () => {
    const field = createHeightField(new Float32Array(16).fill(2000), {
      cols: 32, rows: 32, tile: 16, stepX: 8, stepY: 8, x: 0, z: 0, dx: 1, dz: 1, blendSamples: 4,
    });
    const peak = new Float32Array(256).fill(2800);
    field.setTile(0, 0, peak);
    field.setWeight(0, 0, 1);
    expect(field.heightKm(11, 8)).toBeCloseTo(2.8);
    expect(field.heightKm(13, 8)).toBeCloseTo(2.4);
    expect(field.heightKm(15.5, 8)).toBeCloseTo(2);
    expect(field.detailedAt(15, 8)).toBe(false);
    field.setTile(1, 0, peak);
    field.setWeight(1, 0, .5);
    expect(field.heightKm(15.5, 8)).toBeCloseTo(2.4);
    field.setWeight(1, 0, 1);
    expect(field.heightKm(15.5, 8)).toBeCloseTo(2.8);
    expect(field.heightKm(15.5, 15.5)).toBeCloseTo(2);
    field.dropTile(1, 0);
    expect(field.heightKm(15, 8)).toBeCloseTo(2);
  });
});
