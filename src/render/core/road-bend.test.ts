import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  bendAt, bendStep, bendTarget, bendView, BEND_CREST_M, BEND_FROM_M, BEND_KNEE_M, BEND_MAX_GRADE_PCT, BEND_MAX_SLOPE_RATE, BEND_TO_M, setBend,
} from './road-bend';

const noLift = () => false;

describe('bendTarget', () => {
  it('relève la route en côte, l’abaisse en descente, et la laisse telle quelle sur le plat', () => {
    expect(bendTarget(11, 0, noLift)).toBeCloseTo(47.6, 1);
    expect(bendTarget(-8, 0, noLift)).toBeCloseTo(-34.6, 1);
    expect(bendTarget(0, 0, noLift)).toBe(0);
  });

  it('plafonne les pentes extrêmes', () => {
    expect(bendTarget(40, 0, noLift)).toBe(bendTarget(BEND_MAX_GRADE_PCT, 0, noLift));
    expect(bendTarget(-40, 0, noLift)).toBe(bendTarget(-BEND_MAX_GRADE_PCT, 0, noLift));
  });

  it('ne déforme rien dans une cabine, ni à son approche, ni juste après', () => {
    const lift = (d: number) => d >= 500 && d < 540;
    expect(bendTarget(8, 520, lift)).toBe(0);
    expect(bendTarget(8, 420, lift)).toBe(0);
    expect(bendTarget(8, 560, lift)).toBe(0);
    expect(bendTarget(8, 250, lift)).toBeGreaterThan(0);
  });
});

describe('bendAt', () => {
  const rise = 30;

  it('ne touche pas au coureur ni à ses abords', () => {
    expect(bendAt(4.4, rise)).toBe(0);
    expect(bendAt(BEND_FROM_M, rise)).toBe(0);
    expect(bendAt(-20, rise)).toBe(0);
  });

  it('monte jusqu’à la hauteur pleine, puis la garde', () => {
    expect(bendAt(BEND_TO_M, rise)).toBeCloseTo(rise, 5);
    expect(bendAt(4000, rise)).toBeCloseTo(rise, 5);
  });

  it('dessine une pente droite, sans bosse ni creux devant le coureur', () => {
    const slope = (d: number) => bendAt(d + 1, rise) - bendAt(d, rise);
    const full = slope(BEND_KNEE_M);
    // Elle s'établit sans cassure, reste la même jusqu'au loin, puis s'efface en douceur : jamais plus forte au milieu.
    for (let d = BEND_FROM_M; d < BEND_KNEE_M - 1; d++) expect(slope(d + 1)).toBeGreaterThanOrEqual(slope(d) - 1e-9);
    for (let d = BEND_KNEE_M; d < BEND_CREST_M - 1; d++) expect(slope(d)).toBeCloseTo(full, 5);
    for (let d = BEND_CREST_M; d < BEND_TO_M; d++) expect(slope(d + 1)).toBeLessThanOrEqual(slope(d) + 1e-9);
    expect(BEND_CREST_M).toBeGreaterThanOrEqual(200);
  });
});

describe('bendStep', () => {
  it('rejoint la cible sans à-coup', () => {
    let rise = 0;
    rise = bendStep(rise, 30, 1 / 30);
    expect(rise).toBeLessThan(1);
    for (let i = 0; i < 30 * 20; i++) rise = bendStep(rise, 30, 1 / 30);
    expect(rise).toBeCloseTo(30, 1);
  });

  it('ne fait jamais pomper la route : la pente ajoutée change lentement, même d’une côte à une descente', () => {
    const next = bendStep(35, -35, 1);
    // En une seconde, à 100 m devant, la route ne bouge pas de plus d'un mètre environ.
    expect(Math.abs(bendAt(100, next) - bendAt(100, 35))).toBeLessThanOrEqual(BEND_MAX_SLOPE_RATE * 100);
    expect(BEND_MAX_SLOPE_RATE).toBeLessThanOrEqual(0.015);
  });
});

describe('bendView', () => {
  it('relève un point du repère de la caméra comme la carte graphique le dessine', () => {
    const camera = new THREE.PerspectiveCamera();
    setBend(camera, 10);
    expect(bendView(new THREE.Vector3(1, -2, -BEND_TO_M), camera).y).toBeCloseTo(8, 5);
  });

  it('laisse intacte une caméra sans réglage (ombres, garage)', () => {
    expect(bendView(new THREE.Vector3(1, -2, -200), new THREE.PerspectiveCamera()).y).toBe(-2);
  });
});
