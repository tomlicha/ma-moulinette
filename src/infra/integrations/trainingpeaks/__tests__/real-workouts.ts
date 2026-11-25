/** Structures de vraies séances planifiées TrainingPeaks (relevées le 24/11/2026 avec tools/probe/trainingpeaks.ts), anonymisées :
 * titres, descriptions, notes, identifiants et tracé retirés. Ne garde que la forme, les durées et les cibles. */
export const endurance = {
  workoutTypeValueId: 2,
  totalTimePlanned: 2,
  structure: {
    structure: [
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 7200,
              unit: 'second'
            },
            targets: [
              {
                minValue: 66
              }
            ],
            intensityClass: 'active',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 0,
        end: 7200
      }
    ],
    primaryLengthMetric: 'duration',
    primaryIntensityMetric: 'percentOfFtp'
  }
};

export const palierRepete = {
  workoutTypeValueId: 2,
  totalTimePlanned: 1.4,
  structure: {
    structure: [
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 900,
              unit: 'second'
            },
            targets: [
              {
                minValue: 66
              }
            ],
            intensityClass: 'active',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 0,
        end: 900
      },
      {
        type: 'repetition',
        length: {
          value: 3,
          unit: 'repetition'
        },
        steps: [
          {
            type: 'step',
            length: {
              unit: 'second',
              value: 900
            },
            targets: [
              {
                minValue: 84
              }
            ],
            intensityClass: 'active',
            openDuration: false,
            name: 'Étape'
          },
          {
            type: 'step',
            length: {
              unit: 'second',
              value: 180
            },
            targets: [
              {
                minValue: 55
              }
            ],
            intensityClass: 'rest',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 900,
        end: 4140
      },
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 900,
              unit: 'second'
            },
            targets: [
              {
                minValue: 66
              }
            ],
            intensityClass: 'active',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 4140,
        end: 5040
      }
    ],
    primaryLengthMetric: 'duration',
    primaryIntensityMetric: 'percentOfFtp'
  }
};

export const echauffementEtRetour = {
  workoutTypeValueId: 2,
  totalTimePlanned: 1.3666666666666667,
  structure: {
    structure: [
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 900,
              unit: 'second'
            },
            targets: [
              {
                minValue: 66
              }
            ],
            intensityClass: 'warmUp',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 0,
        end: 900
      },
      {
        type: 'repetition',
        length: {
          value: 4,
          unit: 'repetition'
        },
        steps: [
          {
            type: 'step',
            length: {
              unit: 'second',
              value: 600
            },
            targets: [
              {
                minValue: 91
              }
            ],
            intensityClass: 'active',
            openDuration: false,
            name: 'Étape'
          },
          {
            type: 'step',
            length: {
              unit: 'second',
              value: 180
            },
            targets: [
              {
                minValue: 55
              }
            ],
            intensityClass: 'rest',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 900,
        end: 4020
      },
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 900,
              unit: 'second'
            },
            targets: [
              {
                minValue: 66
              }
            ],
            intensityClass: 'coolDown',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 4020,
        end: 4920
      }
    ],
    primaryLengthMetric: 'duration',
    primaryIntensityMetric: 'percentOfFtp'
  }
};

export const plages = {
  workoutTypeValueId: 2,
  totalTimePlanned: 1.3333333333333333,
  structure: {
    structure: [
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 1800,
              unit: 'second'
            },
            targets: [
              {
                minValue: 50,
                maxValue: 60
              }
            ],
            intensityClass: 'warmUp',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 0,
        end: 1800
      },
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 300,
              unit: 'second'
            },
            targets: [
              {
                minValue: 120,
                maxValue: 160
              }
            ],
            intensityClass: 'active',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 1800,
        end: 2100
      },
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 900,
              unit: 'second'
            },
            targets: [
              {
                minValue: 30,
                maxValue: 60
              }
            ],
            intensityClass: 'rest',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 2100,
        end: 3000
      },
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 1200,
              unit: 'second'
            },
            targets: [
              {
                minValue: 100,
                maxValue: 110
              }
            ],
            intensityClass: 'active',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 3000,
        end: 4200
      },
      {
        type: 'step',
        length: {
          value: 1,
          unit: 'repetition'
        },
        steps: [
          {
            length: {
              value: 600,
              unit: 'second'
            },
            targets: [
              {
                minValue: 40,
                maxValue: 50
              }
            ],
            intensityClass: 'coolDown',
            openDuration: false,
            name: 'Étape'
          }
        ],
        begin: 4200,
        end: 4800
      }
    ],
    primaryLengthMetric: 'duration',
    primaryIntensityMetric: 'percentOfFtp'
  }
};

