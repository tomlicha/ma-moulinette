import { RIDE_ENTRY_VERSION, type RideEntry } from './ride-entry';

/** Une entrée de carnet pour les tests : la sortie `n`, le jour `n` de janvier 2027, qui ne rapporte rien tant qu'on ne dit rien. */
export function rideFixture(n: number, over: Partial<RideEntry> = {}): RideEntry {
  const day = `2027-01-${String(n).padStart(2, '0')}`;
  const startMs = Date.parse(`${day}T12:00:00Z`);
  return {
    v: RIDE_ENTRY_VERSION,
    id: `r${n}`,
    startMs,
    endMs: startMs + 1_800_000,
    updatedAt: startMs,
    day,
    startMinute: 720,
    movingS: 1800,
    pedalingS: 1800,
    distanceM: 0,
    climbM: 0,
    workKj: 0,
    load: 0,
    ftpW: 200,
    massKg: 75,
    best: {},
    maxSpeedKmh: 0,
    spinS: 0,
    togetherS: 0,
    courseId: 'col',
    roads: [],
    workouts: [],
    simulated: false,
    ...over,
  };
}
