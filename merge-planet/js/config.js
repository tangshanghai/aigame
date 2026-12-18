/*
 * Merge Planet · tunable settings
 * Adjust feel, difficulty and ad frequency here without touching game logic.
 */
window.GAME_CONFIG = {
  storagePrefix: 'mergePlanet.v1.',

  world: {
    width: 480,
    height: 720,
    // Playable collision bounds inside the chamber (aligned with the glass tube)
    inner: { left: 44, right: 436, floor: 686 },
    // Radius of the two rounded bottom corners (physics uses the same radius)
    cornerRadius: 40,
    dropY: 80,
    dangerY: 128
  },

  physics: {
    stepMs: 1000 / 60,
    gravityY: 1.45,
    bodyRestitution: 0.1,
    bodyFriction: 0.42,
    bodyFrictionStatic: 0.65,
    bodyFrictionAir: 0.008,
    wallRestitution: 0.04,
    wallFriction: 0.35,
    positionIterations: 10,
    velocityIterations: 8,
    constraintIterations: 2
  },

  gameplay: {
    spawnCooldown: 0.5,
    overloadTime: 2.0,
    // Matter.js speed is pixels per 1/60 s; resting planets are usually below 0.3
    dangerSpeedLimit: 0.8,
    dangerSettleAge: 0.35,
    comboWindow: 2.4,
    comboStep: 0.25,
    comboMax: 9,
    reviveClearMargin: 48,
    reviveGrace: 0.9,

    // Droppable starting planets and weights (Stardust → Meteor → Moon → Mercury → Mars)
    dropTiers: [0, 1, 2, 3, 4],
    dropWeights: [20, 24, 24, 20, 12],

    // Base score for creating each tier
    mergeScores: [0, 2, 5, 10, 20, 35, 55, 85, 130, 200, 300],
    // Two Galaxies colliding trigger a supernova
    supernovaScore: 1200
  },

  ad: {
    enabled: true,
    // Rewarded video: one revive opportunity per run
    rewardedRevive: true,
    // Interstitial: one opportunity every N completed runs, subject to a time gap
    interstitialEveryRuns: 2,
    interstitialMinIntervalMs: 45000,
    interstitialMinRunSeconds: 12,
    // Fallback wait if the ad SDK never calls back (includes rewarded playback time)
    timeoutMs: 60000
  }
};
