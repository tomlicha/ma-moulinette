import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { bendAt, bendStep, bendTarget, bendView, BEND_FROM_M, BEND_MAX_GRADE_PCT, BEND_TO_M, setBend } from './road-bend';

const noLift = () => false;

describe('bendTarget', () => {
  it('relève la route en côte, l’abaisse en descente, et la laisse telle quelle sur le plat', () => {
    expect(bendTarget(11, 0, noLift)).toBeCloseTo(19.4, 1);
    expect(bendTarget(-8, 0, noLift)).toBeCloseTo(-14.1, 1);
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
    expect(bendTarget(8, 300, lift)).toBeGreaterThan(0);
  });
});

describe('bendAt', () => {
  it('ne touche pas au coureur ni à ses abords', () => {
    expect(bendAt(4.4, 14)).toBe(0);
    expect(bendAt(BEND_FROM_M, 14)).toBe(0);
    expect(bendAt(-20, 14)).toBe(0);
  });

  it('monte doucement jusqu’à la hauteur pleine, puis la garde', () => {
    expect(bendAt((BEND_FROM_M + BEND_TO_M) / 2, 14)).toBeCloseTo(7, 5);
    expect(bendAt(BEND_TO_M, 14)).toBe(14);
    expect(bendAt(4000, 14)).toBe(14);
  });
});

describe('bendStep', () => {
  it('rejoint la cible en quelques secondes, sans à-coup', () => {
    let rise = 0;
    rise = bendStep(rise, 14, 1 / 30);
    expect(rise).toBeLessThan(1);
    for (let i = 0; i < 30 * 4; i++) rise = bendStep(rise, 14, 1 / 30);
    expect(rise).toBeCloseTo(14, 1);
  });
});

describe('bendView', () => {
  it('relève un point du repère de la caméra comme la carte graphique le dessine', () => {
    const camera = new THREE.PerspectiveCamera();
    setBend(camera, 10);
    expect(bendView(new THREE.Vector3(1, -2, -200), camera).y).toBeCloseTo(8, 5);
  });

  it('laisse intacte une caméra sans réglage (ombres, garage)', () => {
    expect(bendView(new THREE.Vector3(1, -2, -200), new THREE.PerspectiveCamera()).y).toBe(-2);
  });
});
