(function () {
  const ACTIONS = {
    left: "LEFT",
    right: "RIGHT",
    leftDouble: "LEFT_DOUBLE",
    rightDouble: "RIGHT_DOUBLE",
    rotate: "ROTATE",
    drop: "DROP",
  };

  const KICK_TRIGGER = 0.075;
  const KICK_RELEASE = 0.035;
  const KICK_VELOCITY = -0.003;
  const LEAN_TRIGGER = 0.055;
  const LEAN_RELEASE = 0.028;
  const MOVE_COOLDOWN_MS = 220;
  const ROTATE_COOLDOWN_MS = 420;
  const DROP_COOLDOWN_MS = 520;

  let baselineKickY = null;
  let lastKickY = null;
  let baselineBodyCenterX = null;
  let heldState = {
    LEFT: false,
    RIGHT: false,
    ROTATE: false,
    DROP: false,
  };
  let lastTriggerAt = {
    LEFT: 0,
    RIGHT: 0,
    ROTATE: 0,
    DROP: 0,
  };

  function canTrigger(action, now) {
    const cooldown =
      action === ACTIONS.rotate
        ? ROTATE_COOLDOWN_MS
        : action === ACTIONS.drop
          ? DROP_COOLDOWN_MS
          : MOVE_COOLDOWN_MS;

    return now - lastTriggerAt[action] >= cooldown;
  }

  function getKickSample(pose) {
    const samples = [
      pose.leftKneeY,
      pose.rightKneeY,
      pose.leftAnkleY,
      pose.rightAnkleY,
    ].filter(function (value) {
      return typeof value === "number";
    });

    if (!samples.length) {
      return null;
    }

    return Math.min.apply(null, samples);
  }

  function updateBaseline(pose) {
    const kickSample = getKickSample(pose);

    if (baselineKickY === null && kickSample !== null) {
      baselineKickY = kickSample;
    }

    if (
      baselineBodyCenterX === null &&
      typeof pose.bodyCenterX === "number"
    ) {
      baselineBodyCenterX = pose.bodyCenterX;
    }

    if (
      !heldState.DROP &&
      kickSample !== null &&
      baselineKickY !== null &&
      Math.abs(kickSample - baselineKickY) < 0.05
    ) {
      baselineKickY = baselineKickY * 0.92 + kickSample * 0.08;
    }

    if (
      typeof pose.bodyCenterX === "number" &&
      baselineBodyCenterX !== null &&
      !heldState.LEFT &&
      !heldState.RIGHT &&
      !pose.leftHandRaised &&
      !pose.rightHandRaised &&
      Math.abs(pose.bodyCenterX - baselineBodyCenterX) < LEAN_RELEASE
    ) {
      baselineBodyCenterX = baselineBodyCenterX * 0.9 + pose.bodyCenterX * 0.1;
    }
  }

  function resetControlState() {
    baselineKickY = null;
    lastKickY = null;
    baselineBodyCenterX = null;
    heldState = {
      LEFT: false,
      RIGHT: false,
      ROTATE: false,
      DROP: false,
    };
    lastTriggerAt = {
      LEFT: 0,
      RIGHT: 0,
      ROTATE: 0,
      DROP: 0,
    };
  }

  function detectActions(pose) {
    const now = performance.now();

    if (!pose || !pose.poseDetected) {
      heldState.LEFT = false;
      heldState.RIGHT = false;
      heldState.ROTATE = false;
      heldState.DROP = false;
      lastKickY = null;
      return null;
    }

    updateBaseline(pose);

    const kickSample = getKickSample(pose);
    const kickVelocity =
      kickSample === null || lastKickY === null ? 0 : kickSample - lastKickY;
    lastKickY = kickSample;
    const kickHeight =
      kickSample === null || baselineKickY === null ? 0 : baselineKickY - kickSample;
    const kickActive =
      kickSample !== null &&
      baselineKickY !== null &&
      kickHeight > KICK_TRIGGER &&
      kickVelocity < KICK_VELOCITY;
    const bodyOffsetX =
      typeof pose.bodyCenterX === "number" && baselineBodyCenterX !== null
        ? pose.bodyCenterX - baselineBodyCenterX
        : 0;
    const leanLeftActive = bodyOffsetX < -LEAN_TRIGGER;
    const leanRightActive = bodyOffsetX > LEAN_TRIGGER;
    const leftActive =
      (pose.rightHandRaised && !pose.leftHandRaised) || leanLeftActive;
    const rightActive =
      (pose.leftHandRaised && !pose.rightHandRaised) || leanRightActive;
    const rotateActive = pose.leftHandRaised && pose.rightHandRaised;
    const leftDoubleActive = leanLeftActive && !pose.leftHandRaised && !pose.rightHandRaised;
    const rightDoubleActive = leanRightActive && !pose.leftHandRaised && !pose.rightHandRaised;

    if (!leftActive) {
      heldState.LEFT = false;
    }

    if (!rightActive) {
      heldState.RIGHT = false;
    }

    if (kickHeight < KICK_RELEASE) {
      heldState.DROP = false;
    }

    if (!rotateActive) {
      heldState.ROTATE = false;
    }

    if (kickActive && !heldState.DROP && canTrigger(ACTIONS.drop, now)) {
      heldState.DROP = true;
      lastTriggerAt.DROP = now;
      return ACTIONS.drop;
    }

    if (rotateActive && !heldState.ROTATE && canTrigger(ACTIONS.rotate, now)) {
      heldState.ROTATE = true;
      lastTriggerAt.ROTATE = now;
      return ACTIONS.rotate;
    }

    if (
      leftActive &&
      !rightActive &&
      !heldState.LEFT &&
      canTrigger(ACTIONS.left, now)
    ) {
      heldState.LEFT = true;
      heldState.RIGHT = false;
      lastTriggerAt.LEFT = now;
      return leftDoubleActive ? ACTIONS.leftDouble : ACTIONS.left;
    }

    if (
      rightActive &&
      !leftActive &&
      !heldState.RIGHT &&
      canTrigger(ACTIONS.right, now)
    ) {
      heldState.RIGHT = true;
      heldState.LEFT = false;
      lastTriggerAt.RIGHT = now;
      return rightDoubleActive ? ACTIONS.rightDouble : ACTIONS.right;
    }

    return null;
  }

  function getDebugState() {
    return {
      baselineKickY: baselineKickY,
      lastKickY: lastKickY,
      baselineBodyCenterX: baselineBodyCenterX,
    };
  }

  window.ControlsModule = {
    resetControlState: resetControlState,
    detectActions: detectActions,
    getDebugState: getDebugState,
  };

  window.detectActions = detectActions;
})();
