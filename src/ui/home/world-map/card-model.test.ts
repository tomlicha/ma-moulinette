import { describe, expect, it } from 'vitest';
import { WORLDS } from '../../../domain/course/courses/worlds';
import { courseArt } from '../home-course-art';
import { courseCard } from './card-model';

const course = (id: string) => WORLDS.course(id)!;

describe('courseCard', () => {
  it('la distance, la montée et la pente max', () => {
    expect(courseCard(course('col'), { lengthM: 16000, climbM: 372, maxGradePct: 9.2 })).toMatchObject({
      name: 'Col des Érables',
      chips: [{ value: '16,0', label: 'km' }, { value: '+370', label: 'm montés' }, { value: '9\u00a0%', label: 'pente max' }],
      pinLine: '16,0 km · +370 m',
    });
  });

  it('un parcours plat le dit, sans pente', () => {
    expect(courseCard(course('rive'), { lengthM: 9200, climbM: 3, maxGradePct: 0.4 }).chips).toEqual([
      { value: '9,2', label: 'km' },
      { value: 'plat', label: 'relief' },
    ]);
  });

  it('le vélodrome s’annonce par sa piste', () => {
    expect(courseCard(course('velodrome'), { lengthM: 499.7, climbM: 0, maxGradePct: 0 })).toMatchObject({
      chips: [{ value: '500 m', label: 'le tour' }, { value: 'plat', label: 'relief' }],
      pinLine: 'piste de 500 m',
      profile: false,
    });
    expect(courseCard(course('rive'), { lengthM: 9200, climbM: 3, maxGradePct: 0.4 }).profile).toBe(true);
  });

  it('le stade aussi : son tour, sans profil', () => {
    expect(courseCard(course('stade'), { lengthM: 400.2, climbM: 0, maxGradePct: 0 })).toMatchObject({ pinLine: 'piste de 400 m', profile: false });
  });

  it('garde les crédits d’une vraie route', () => {
    expect(courseCard(course('montreal'), { lengthM: 12600, climbM: 260, maxGradePct: 8 }).credit).toBe(course('montreal').credit);
    expect(courseCard(course('col'), { lengthM: 16000, climbM: 372, maxGradePct: 9 }).credit).toBeUndefined();
  });
});

describe('courseArt sur la carte', () => {
  it('ses identifiants ne doublent pas ceux des vignettes', () => {
    expect(courseArt('montreal', 'wm-pin-')).toContain('id="wm-pin-montreal-');
    expect(courseArt('montreal', 'wm-pin-')).not.toContain('course-thumb-');
    expect(courseArt('montreal')).toContain('id="course-thumb-montreal-');
  });
});
