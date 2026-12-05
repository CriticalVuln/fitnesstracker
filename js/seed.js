/* ==========================================================================
   Cadence — Default PPL + Core/Cardio Templates, Library & Sample Seed
   ========================================================================== */

window.Cadence = window.Cadence || {};

window.Cadence.Seed = (function () {
  const { todayKey, addDays, round1 } = window.Cadence.Utils;

  const EXERCISE_LIBRARY = {
    push: [
      { name: 'Barbell Bench Press', muscle: 'Chest', type: 'strength' },
      { name: 'Incline Dumbbell Press', muscle: 'Upper Chest', type: 'strength' },
      { name: 'Overhead Shoulder Press', muscle: 'Shoulders', type: 'strength' },
      { name: 'Dumbbell Lateral Raises', muscle: 'Side Delts', type: 'strength' },
      { name: 'Cable Tricep Pushdowns', muscle: 'Triceps', type: 'strength' },
      { name: 'Overhead Tricep Extension', muscle: 'Triceps', type: 'strength' },
      { name: 'Weighted Dips', muscle: 'Chest & Triceps', type: 'strength' },
      { name: 'Cable Chest Flyes', muscle: 'Chest', type: 'strength' },
      { name: 'Machine Chest Press', muscle: 'Chest', type: 'strength' },
      { name: 'Arnold Press', muscle: 'Shoulders', type: 'strength' }
    ],
    pull: [
      { name: 'Pull-Ups', muscle: 'Lats & Upper Back', type: 'strength' },
      { name: 'Lat Pulldown', muscle: 'Lats', type: 'strength' },
      { name: 'Chest-Supported Row', muscle: 'Mid Back', type: 'strength' },
      { name: 'Barbell Bent-Over Row', muscle: 'Back', type: 'strength' },
      { name: 'Seated Cable Row', muscle: 'Mid Back', type: 'strength' },
      { name: 'Face Pulls', muscle: 'Rear Delts', type: 'strength' },
      { name: 'Incline Dumbbell Curls', muscle: 'Biceps', type: 'strength' },
      { name: 'Hammer Curls', muscle: 'Brachialis & Forearms', type: 'strength' },
      { name: 'EZ-Bar Curls', muscle: 'Biceps', type: 'strength' },
      { name: 'Rear Delt Flyes', muscle: 'Rear Delts', type: 'strength' }
    ],
    legs: [
      { name: 'Barbell Back Squat', muscle: 'Quads & Glutes', type: 'strength' },
      { name: 'Romanian Deadlift', muscle: 'Hamstrings & Glutes', type: 'strength' },
      { name: 'Bulgarian Split Squat', muscle: 'Quads & Glutes', type: 'strength' },
      { name: 'Leg Press', muscle: 'Quads', type: 'strength' },
      { name: 'Seated Leg Curl', muscle: 'Hamstrings', type: 'strength' },
      { name: 'Leg Extension', muscle: 'Quads', type: 'strength' },
      { name: 'Standing Calf Raises', muscle: 'Calves', type: 'strength' },
      { name: 'Walking Lunges', muscle: 'Glutes & Quads', type: 'strength' },
      { name: 'Hip Thrust', muscle: 'Glutes', type: 'strength' }
    ],
    core: [
      { name: 'Hanging Knee Raises', muscle: 'Lower Abs', type: 'strength' },
      { name: 'Cable Woodchoppers', muscle: 'Obliques', type: 'strength' },
      { name: 'Weighted Cable Crunch', muscle: 'Abs', type: 'strength' },
      { name: 'Ab Wheel Rollout', muscle: 'Core Stability', type: 'strength' },
      { name: 'Forearm Plank', muscle: 'Deep Core', type: 'timed' },
      { name: 'Side Plank', muscle: 'Obliques', type: 'timed' },
      { name: 'Dead Bug Hold', muscle: 'Core Stability', type: 'timed' },
      { name: 'Incline Treadmill Walk', muscle: 'Zone 2 Cardio', type: 'cardio' },
      { name: 'Rowing Machine', muscle: 'Conditioning', type: 'cardio' },
      { name: 'Stationary Bike', muscle: 'Zone 2 Cardio', type: 'cardio' },
      { name: 'Outdoor Run', muscle: 'Cardio', type: 'cardio' },
      { name: 'Stair Climber', muscle: 'Cardio', type: 'cardio' }
    ]
  };

  function getDefaultTemplates() {
    return {
      push: [
        { name: 'Barbell Bench Press', muscle: 'Chest', type: 'strength', defaultSets: 3, defaultReps: 8, defaultWeight: 165 },
        { name: 'Incline Dumbbell Press', muscle: 'Upper Chest', type: 'strength', defaultSets: 3, defaultReps: 10, defaultWeight: 60 },
        { name: 'Overhead Shoulder Press', muscle: 'Shoulders', type: 'strength', defaultSets: 3, defaultReps: 8, defaultWeight: 95 },
        { name: 'Dumbbell Lateral Raises', muscle: 'Side Delts', type: 'strength', defaultSets: 3, defaultReps: 14, defaultWeight: 20 },
        { name: 'Cable Tricep Pushdowns', muscle: 'Triceps', type: 'strength', defaultSets: 3, defaultReps: 12, defaultWeight: 55 }
      ],
      pull: [
        { name: 'Lat Pulldown', muscle: 'Lats', type: 'strength', defaultSets: 3, defaultReps: 10, defaultWeight: 135 },
        { name: 'Chest-Supported Row', muscle: 'Mid Back', type: 'strength', defaultSets: 3, defaultReps: 10, defaultWeight: 115 },
        { name: 'Seated Cable Row', muscle: 'Mid Back', type: 'strength', defaultSets: 3, defaultReps: 12, defaultWeight: 120 },
        { name: 'Face Pulls', muscle: 'Rear Delts', type: 'strength', defaultSets: 3, defaultReps: 15, defaultWeight: 40 },
        { name: 'Incline Dumbbell Curls', muscle: 'Biceps', type: 'strength', defaultSets: 3, defaultReps: 11, defaultWeight: 30 }
      ],
      legs: [
        { name: 'Barbell Back Squat', muscle: 'Quads & Glutes', type: 'strength', defaultSets: 3, defaultReps: 6, defaultWeight: 215 },
        { name: 'Romanian Deadlift', muscle: 'Hamstrings & Glutes', type: 'strength', defaultSets: 3, defaultReps: 8, defaultWeight: 185 },
        { name: 'Bulgarian Split Squat', muscle: 'Quads & Glutes', type: 'strength', defaultSets: 3, defaultReps: 10, defaultWeight: 40 },
        { name: 'Seated Leg Curl', muscle: 'Hamstrings', type: 'strength', defaultSets: 3, defaultReps: 12, defaultWeight: 110 },
        { name: 'Standing Calf Raises', muscle: 'Calves', type: 'strength', defaultSets: 4, defaultReps: 14, defaultWeight: 130 }
      ],
      core: [
        { name: 'Weighted Cable Crunch', muscle: 'Abs', type: 'strength', defaultSets: 3, defaultReps: 15, defaultWeight: 65 },
        { name: 'Hanging Knee Raises', muscle: 'Lower Abs', type: 'strength', defaultSets: 3, defaultReps: 14, defaultWeight: 0 },
        { name: 'Forearm Plank', muscle: 'Deep Core', type: 'timed', defaultSets: 3, defaultSec: 60 },
        { name: 'Incline Treadmill Walk', muscle: 'Zone 2 Cardio', type: 'cardio', defaultSets: 1, defaultMin: 30, defaultDist: 1.7, defaultNote: '10% incline · 3.4 mph' }
      ]
    };
  }

  function getDefaultSchedule() {
    return {
      mode: 'weekly', // 'weekly' | 'rotation'
      days: {
        mon: 'push',
        tue: 'pull',
        wed: 'legs',
        thu: 'core',
        fri: 'push',
        sat: 'rest',
        sun: 'rest'
      }
    };
  }

  function createEmptyState() {
    const today = todayKey();
    return {
      version: 1,
      isDemo: false,
      demoBannerDismissed: true,
      settings: {
        name: '',
        unit: 'lbs',
        height: '',
        showBmi: false,
        weeklyWorkoutGoal: 4,
        weeklyWeighGoal: 7
      },
      goal: {
        mode: 'lose',
        startWeight: 180.0,
        targetWeight: 170.0,
        startDate: today,
        targetDate: addDays(today, 70),
        milestoneRewards: { 25: '', 50: '', 75: '', 100: '' }
      },
      weights: [],
      workouts: [],
      activities: [],
      steps: [],
      schedule: getDefaultSchedule(),
      templates: getDefaultTemplates()
    };
  }

  function createSampleState() {
    const today = todayKey();
    const startDate = addDays(today, -30);
    const targetDate = addDays(today, 48);

    // Realistic 30-day downward weight curve with natural daily water noise (leaves today ready to log!)
    const offsets = [
      { d: -30, w: 181.4, time: 'morning', note: 'Starting baseline' },
      { d: -29, w: 181.0, time: 'morning', note: '' },
      { d: -28, w: 181.3, time: 'morning', note: 'Late pasta dinner' },
      { d: -27, w: 180.7, time: 'morning', note: '' },
      { d: -26, w: 180.4, time: 'morning', note: '' },
      { d: -25, w: 180.1, time: 'morning', note: 'Good sleep' },
      { d: -23, w: 180.6, time: 'morning', note: 'Sore after legs' },
      { d: -22, w: 179.9, time: 'morning', note: '' },
      { d: -21, w: 179.5, time: 'morning', note: 'Broke under 180' },
      { d: -20, w: 179.7, time: 'morning', note: '' },
      { d: -19, w: 179.2, time: 'morning', note: '' },
      { d: -18, w: 178.9, time: 'morning', note: '' },
      { d: -17, w: 179.4, time: 'morning', note: 'Restaurant takeout' },
      { d: -16, w: 178.8, time: 'morning', note: '' },
      { d: -14, w: 178.5, time: 'morning', note: '' },
      { d: -13, w: 178.1, time: 'morning', note: '' },
      { d: -12, w: 177.9, time: 'morning', note: 'High energy today' },
      { d: -11, w: 178.2, time: 'morning', note: '' },
      { d: -10, w: 177.6, time: 'morning', note: '' },
      { d: -9,  w: 177.3, time: 'morning', note: '' },
      { d: -8,  w: 177.5, time: 'morning', note: 'Post-leg day water' },
      { d: -7,  w: 177.0, time: 'morning', note: '' },
      { d: -6,  w: 176.8, time: 'morning', note: '' },
      { d: -5,  w: 176.4, time: 'morning', note: '' },
      { d: -4,  w: 176.6, time: 'morning', note: '' },
      { d: -3,  w: 176.1, time: 'morning', note: 'Feeling leaner' },
      { d: -2,  w: 175.8, time: 'morning', note: '' },
      { d: -1,  w: 175.6, time: 'morning', note: 'Fasted before coffee' }
    ];

    const weights = offsets.map((o, i) => ({
      id: `w_seed_${i}`,
      date: addDays(today, o.d),
      weight: round1(o.w),
      timeOfDay: o.time,
      note: o.note
    }));

    // 4 complete 4-day cycles + 1 day ahead over last 30 days (ends on Core/Cardio 1 day ago -> Push is Up Next today!)
    const workoutSchedule = [
      { d: -29, split: 'push', cycle: 0 },
      { d: -27, split: 'pull', cycle: 0 },
      { d: -25, split: 'legs', cycle: 0 },
      { d: -24, split: 'core', cycle: 0 },

      { d: -22, split: 'push', cycle: 1 },
      { d: -20, split: 'pull', cycle: 1 },
      { d: -18, split: 'legs', cycle: 1 },
      { d: -16, split: 'core', cycle: 1 },

      { d: -14, split: 'push', cycle: 2 },
      { d: -12, split: 'pull', cycle: 2 },
      { d: -10, split: 'legs', cycle: 2 },
      { d: -9,  split: 'core', cycle: 2 },

      { d: -6,  split: 'push', cycle: 3 },
      { d: -4,  split: 'pull', cycle: 3 },
      { d: -3,  split: 'legs', cycle: 3 },
      { d: -1,  split: 'core', cycle: 3 }
    ];

    function buildExercises(split, c) {
      if (split === 'push') {
        const benchW = 155 + c * 5;
        const incW = 55 + (c >= 2 ? 5 : 0);
        const ohpW = 85 + (c >= 1 ? 5 : 0) + (c >= 3 ? 5 : 0);
        return [
          {
            name: 'Barbell Bench Press', muscle: 'Chest', type: 'strength',
            sets: [
              { weight: benchW, reps: 8, setSec: 26 + c * 2, done: true },
              { weight: benchW, reps: 8, setSec: 29 + c * 2, done: true },
              { weight: benchW, reps: c === 3 ? 7 : 8, setSec: 32 + c * 2, done: true }
            ]
          },
          {
            name: 'Incline Dumbbell Press', muscle: 'Upper Chest', type: 'strength',
            sets: [
              { weight: incW, reps: 10, setSec: 33 + c * 2, done: true },
              { weight: incW, reps: 9 + (c % 2), setSec: 36 + c, done: true },
              { weight: incW, reps: 9, setSec: 38 + c, done: true }
            ]
          },
          {
            name: 'Overhead Shoulder Press', muscle: 'Shoulders', type: 'strength',
            sets: [
              { weight: ohpW, reps: 8, done: true },
              { weight: ohpW, reps: 8, done: true },
              { weight: ohpW, reps: 7, done: true }
            ]
          },
          {
            name: 'Dumbbell Lateral Raises', muscle: 'Side Delts', type: 'strength',
            sets: [
              { weight: 20, reps: 12 + c, done: true },
              { weight: 20, reps: 12 + c, done: true },
              { weight: 20, reps: 11 + c, done: true }
            ]
          },
          {
            name: 'Cable Tricep Pushdowns', muscle: 'Triceps', type: 'strength',
            sets: [
              { weight: 50 + (c >= 2 ? 5 : 0), reps: 12, done: true },
              { weight: 50 + (c >= 2 ? 5 : 0), reps: 12, done: true },
              { weight: 50 + (c >= 2 ? 5 : 0), reps: 11, done: true }
            ]
          }
        ];
      }
      if (split === 'pull') {
        const latW = 125 + c * 5;
        const rowW = 105 + (c >= 1 ? 5 : 0) + (c >= 3 ? 5 : 0);
        return [
          {
            name: 'Lat Pulldown', muscle: 'Lats', type: 'strength',
            sets: [
              { weight: latW, reps: 10, setSec: 34 + c * 2, done: true },
              { weight: latW, reps: 10, setSec: 37 + c * 2, done: true },
              { weight: latW, reps: 9, setSec: 39 + c, done: true }
            ]
          },
          {
            name: 'Chest-Supported Row', muscle: 'Mid Back', type: 'strength',
            sets: [
              { weight: rowW, reps: 10, setSec: 31 + c * 2, done: true },
              { weight: rowW, reps: 10, setSec: 34 + c, done: true },
              { weight: rowW, reps: 10, setSec: 36 + c * 2, done: true }
            ]
          },
          {
            name: 'Seated Cable Row', muscle: 'Mid Back', type: 'strength',
            sets: [
              { weight: 115 + (c >= 2 ? 5 : 0), reps: 12, done: true },
              { weight: 115 + (c >= 2 ? 5 : 0), reps: 11, done: true },
              { weight: 115 + (c >= 2 ? 5 : 0), reps: 11, done: true }
            ]
          },
          {
            name: 'Face Pulls', muscle: 'Rear Delts', type: 'strength',
            sets: [
              { weight: 40, reps: 15, done: true },
              { weight: 40, reps: 15, done: true },
              { weight: 40, reps: 15, done: true }
            ]
          },
          {
            name: 'Incline Dumbbell Curls', muscle: 'Biceps', type: 'strength',
            sets: [
              { weight: 25 + (c >= 2 ? 5 : 0), reps: 11, done: true },
              { weight: 25 + (c >= 2 ? 5 : 0), reps: 10, done: true },
              { weight: 25 + (c >= 2 ? 5 : 0), reps: 9, done: true }
            ]
          }
        ];
      }
      if (split === 'legs') {
        const sqW = 195 + c * 5 + (c === 3 ? 5 : 0);
        const rdlW = 170 + c * 5;
        return [
          {
            name: 'Barbell Back Squat', muscle: 'Quads & Glutes', type: 'strength',
            sets: [
              { weight: sqW, reps: 6, setSec: 27 + c * 2, done: true },
              { weight: sqW, reps: 6, setSec: 30 + c * 2, done: true },
              { weight: sqW, reps: 6, setSec: 33 + c * 2, done: true }
            ]
          },
          {
            name: 'Romanian Deadlift', muscle: 'Hamstrings & Glutes', type: 'strength',
            sets: [
              { weight: rdlW, reps: 8, setSec: 34 + c * 2, done: true },
              { weight: rdlW, reps: 8, setSec: 37 + c, done: true },
              { weight: rdlW, reps: 8, setSec: 39 + c * 2, done: true }
            ]
          },
          {
            name: 'Bulgarian Split Squat', muscle: 'Quads & Glutes', type: 'strength',
            sets: [
              { weight: 35 + (c >= 2 ? 5 : 0), reps: 10, done: true },
              { weight: 35 + (c >= 2 ? 5 : 0), reps: 10, done: true },
              { weight: 35 + (c >= 2 ? 5 : 0), reps: 9, done: true }
            ]
          },
          {
            name: 'Seated Leg Curl', muscle: 'Hamstrings', type: 'strength',
            sets: [
              { weight: 105 + (c >= 2 ? 5 : 0), reps: 12, done: true },
              { weight: 105 + (c >= 2 ? 5 : 0), reps: 12, done: true },
              { weight: 105 + (c >= 2 ? 5 : 0), reps: 11, done: true }
            ]
          },
          {
            name: 'Standing Calf Raises', muscle: 'Calves', type: 'strength',
            sets: [
              { weight: 120 + (c >= 2 ? 10 : 0), reps: 14, done: true },
              { weight: 120 + (c >= 2 ? 10 : 0), reps: 14, done: true },
              { weight: 120 + (c >= 2 ? 10 : 0), reps: 13, done: true },
              { weight: 120 + (c >= 2 ? 10 : 0), reps: 12, done: true }
            ]
          }
        ];
      }
      // core / cardio
      return [
        {
          name: 'Weighted Cable Crunch', muscle: 'Abs', type: 'strength',
          sets: [
            { weight: 55 + c * 5, reps: 15, setSec: 40 + c * 2, done: true },
            { weight: 55 + c * 5, reps: 15, setSec: 42 + c * 2, done: true },
            { weight: 55 + c * 5, reps: 14, setSec: 44 + c, done: true }
          ]
        },
        {
          name: 'Hanging Knee Raises', muscle: 'Lower Abs', type: 'strength',
          sets: [
            { weight: 0, reps: 12 + c, done: true },
            { weight: 0, reps: 12 + c, done: true },
            { weight: 0, reps: 11 + c, done: true }
          ]
        },
        {
          name: 'Forearm Plank', muscle: 'Deep Core', type: 'timed',
          sets: [
            { durationSec: 50 + c * 5, note: 'Steady breathing', done: true },
            { durationSec: 50 + c * 5, note: '', done: true },
            { durationSec: 45 + c * 5, note: '', done: true }
          ]
        },
        {
          name: 'Incline Treadmill Walk', muscle: 'Zone 2 Cardio', type: 'cardio',
          sets: [
            { durationMin: 25 + c * 3, distance: round1(1.3 + c * 0.2), note: '10% incline · 3.4 mph', done: true }
          ]
        }
      ];
    }

    const sampleNotes = {
      push: 'Controlled eccentric on bench, shoulders felt warm.',
      pull: 'Great lat mind-muscle connection today.',
      legs: 'Deep squats, solid leg drive on final set.',
      core: 'Kept heart rate right around 132 bpm on incline walk.'
    };

    const workouts = workoutSchedule.map((item, idx) => ({
      id: `wk_seed_${idx}`,
      date: addDays(today, item.d),
      split: item.split,
      durationMin: item.split === 'core' ? 42 : 52,
      note: item.cycle === 3 ? sampleNotes[item.split] : '',
      createdAt: Date.now() + item.d * 86400000,
      exercises: buildExercises(item.split, item.cycle)
    })).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

    const sampleActivities = [
      { d: -1, type: 'walk', min: 20, dist: 1.0, note: 'Morning coffee walk', h: 8 },
      { d: -1, type: 'walk', min: 15, dist: 0.8, note: 'Lunch loop', h: 13 },
      { d: -1, type: 'walk', min: 25, dist: 1.3, note: 'After dinner', h: 19 },
      { d: -2, type: 'walk', min: 30, dist: 1.6, note: 'Morning walk', h: 8 },
      { d: -2, type: 'walk', min: 15, dist: 0.8, note: 'Afternoon break', h: 15 },
      { d: -3, type: 'walk', min: 20, dist: 1.0, note: 'Shakeout after legs', h: 18 },
      { d: -4, type: 'run',  min: 22, dist: 2.1, note: 'Easy neighborhood jog', h: 7 },
      { d: -4, type: 'walk', min: 15, dist: 0.8, note: 'Evening cool-down', h: 19 },
      { d: -5, type: 'walk', min: 25, dist: 1.3, note: 'Morning walk', h: 9 },
      { d: -5, type: 'walk', min: 20, dist: 1.1, note: 'Park loop', h: 17 },
      { d: -7, type: 'walk', min: 35, dist: 1.8, note: 'Sunday walk', h: 10 },
      { d: -8, type: 'run',  min: 20, dist: 1.9, note: 'Light zone 2 run', h: 8 },
      { d: -10, type: 'walk', min: 20, dist: 1.0, note: 'Lunch walk', h: 12 },
      { d: -10, type: 'walk', min: 15, dist: 0.8, note: 'Evening walk', h: 19 }
    ].map((a, idx) => ({
      id: `act_seed_${idx}`,
      date: addDays(today, a.d),
      type: a.type,
      durationMin: a.min,
      distance: a.dist,
      note: a.note,
      createdAt: Date.now() + a.d * 86400000 + a.h * 3600000
    })).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

    const sampleSteps = [
      { d: -30, s: 7420, note: '' },
      { d: -29, s: 8850, note: 'Push day + walk' },
      { d: -28, s: 6340, note: '' },
      { d: -27, s: 9410, note: '' },
      { d: -26, s: 7980, note: '' },
      { d: -25, s: 10240, note: 'Legs + errands' },
      { d: -24, s: 8620, note: '' },
      { d: -22, s: 9150, note: '' },
      { d: -21, s: 7210, note: '' },
      { d: -20, s: 9880, note: 'Pull day + 2 mi walk' },
      { d: -19, s: 8340, note: '' },
      { d: -18, s: 11120, note: 'Long evening walk' },
      { d: -17, s: 6890, note: '' },
      { d: -16, s: 9540, note: '' },
      { d: -14, s: 8920, note: '' },
      { d: -13, s: 10460, note: '' },
      { d: -12, s: 9780, note: '' },
      { d: -11, s: 7640, note: '' },
      { d: -10, s: 11380, note: 'Lunch + evening walks' },
      { d: -9,  s: 9210, note: '' },
      { d: -8,  s: 10890, note: 'Zone 2 run' },
      { d: -7,  s: 9640, note: 'Sunday park walk' },
      { d: -6,  s: 8870, note: '' },
      { d: -5,  s: 11420, note: 'Two walks' },
      { d: -4,  s: 11850, note: 'Jog + evening walk' },
      { d: -3,  s: 9320, note: '' },
      { d: -2,  s: 10180, note: '' },
      { d: -1,  s: 11260, note: 'Morning, lunch & dinner walks' }
    ].map((e, i) => ({
      id: `st_seed_${i}`,
      date: addDays(today, e.d),
      steps: e.s,
      note: e.note
    }));

    return {
      version: 1,
      isDemo: true,
      demoBannerDismissed: false,
      settings: {
        name: '',
        unit: 'lbs',
        height: 70,
        showBmi: false,
        weeklyWorkoutGoal: 4,
        weeklyWeighGoal: 7
      },
      goal: {
        mode: 'lose',
        startWeight: 181.4,
        targetWeight: 170.0,
        startDate,
        targetDate,
        milestoneRewards: {
          25: 'New gym water bottle',
          50: 'Fresh training tee',
          75: 'Sports massage',
          100: 'New lifting shoes'
        }
      },
      weights,
      workouts,
      activities: sampleActivities,
      steps: sampleSteps,
      schedule: getDefaultSchedule(),
      templates: getDefaultTemplates()
    };
  }

  return {
    EXERCISE_LIBRARY,
    getDefaultTemplates,
    getDefaultSchedule,
    createEmptyState,
    createSampleState
  };
})();
