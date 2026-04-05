document.addEventListener("DOMContentLoaded", function () {
  const video = document.getElementById("video");
  const overlay = document.getElementById("overlay");
  const gameCanvas = document.getElementById("game");
  const fxLayer = document.getElementById("fxLayer");
  const statusText = document.getElementById("status");
  const poseStateText = document.getElementById("poseStateText");
  const calibrationMessage = document.getElementById("calibrationMessage");
  const progressBar = document.getElementById("progressBar");
  const startButton = document.getElementById("startButton");
  const pauseButton = document.getElementById("pauseButton");
  const scoreText = document.getElementById("score");
  const linesText = document.getElementById("lines");
  const levelText = document.getElementById("level");
  const countdownOverlay = document.getElementById("countdownOverlay");
  const countdownValue = document.getElementById("countdownValue");

  const game = new window.TetrisGame(gameCanvas);

  let gameActive = false;
  let gamePaused = false;
  let poseReady = false;
  let latestStatusAt = 0;
  let audioContext = null;
  let audioMasterGain = null;

  function setStatus(message) {
    statusText.textContent = message;
  }

  function setCalibrationMessage(message) {
    calibrationMessage.textContent = message;
  }

  function setProgress(progress) {
    progressBar.style.width = Math.round(progress * 100) + "%";
  }

  function wait(ms) {
    return new Promise(function (resolve) {
      window.setTimeout(resolve, ms);
    });
  }

  function ensureAudioReady() {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) {
      return;
    }

    if (!audioContext) {
      audioContext = new AudioContextClass();
      audioMasterGain = audioContext.createGain();
      audioMasterGain.gain.value = 0.75;
      audioMasterGain.connect(audioContext.destination);
    }

    if (audioContext.state === "suspended") {
      audioContext.resume().catch(function () {
        return undefined;
      });
    }
  }

  function playTone(frequency, duration, options) {
    if (!audioContext || audioContext.state !== "running" || !audioMasterGain) {
      return;
    }

    const settings = options || {};
    const startAt = audioContext.currentTime + (settings.delay || 0);
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.type = settings.type || "sine";
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gainNode.gain.setValueAtTime(0.0001, startAt);
    gainNode.gain.exponentialRampToValueAtTime(
      settings.gain || 0.05,
      startAt + 0.01
    );
    gainNode.gain.exponentialRampToValueAtTime(
      0.0001,
      startAt + duration
    );

    oscillator.connect(gainNode);
    gainNode.connect(audioMasterGain);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.02);
  }

  function playEffect(name) {
    if (!audioContext || audioContext.state !== "running") {
      return;
    }

    if (name === "countdown") {
      playTone(740, 0.08, { type: "square", gain: 0.035 });
      return;
    }

    if (name === "start") {
      playTone(520, 0.09, { type: "triangle", gain: 0.04 });
      playTone(780, 0.14, { type: "triangle", gain: 0.05, delay: 0.08 });
      return;
    }

    if (name === "move") {
      playTone(360, 0.05, { type: "square", gain: 0.03 });
      return;
    }

    if (name === "rotate") {
      playTone(420, 0.06, { type: "triangle", gain: 0.03 });
      playTone(620, 0.08, { type: "triangle", gain: 0.035, delay: 0.05 });
      return;
    }

    if (name === "drop") {
      playTone(260, 0.08, { type: "square", gain: 0.04 });
      playTone(120, 0.14, { type: "sine", gain: 0.05, delay: 0.03 });
      return;
    }

    if (name === "clear") {
      playTone(620, 0.08, { type: "triangle", gain: 0.04 });
      playTone(820, 0.12, { type: "triangle", gain: 0.05, delay: 0.06 });
      return;
    }

    if (name === "level") {
      playTone(540, 0.08, { type: "triangle", gain: 0.04 });
      playTone(760, 0.08, { type: "triangle", gain: 0.05, delay: 0.07 });
      playTone(980, 0.14, { type: "triangle", gain: 0.055, delay: 0.14 });
      return;
    }

    if (name === "pause") {
      playTone(200, 0.06, { type: "sawtooth", gain: 0.03 });
      return;
    }

    if (name === "resume") {
      playTone(280, 0.06, { type: "triangle", gain: 0.03 });
      return;
    }

    if (name === "gameOver") {
      playTone(320, 0.12, { type: "sawtooth", gain: 0.03 });
      playTone(180, 0.22, { type: "sawtooth", gain: 0.04, delay: 0.08 });
    }
  }

  function spawnScorePopup(text, kind, position) {
    if (!fxLayer) {
      return;
    }

    const popup = document.createElement("div");
    const placement = position || {};

    popup.className = "score-pop score-pop--" + kind;
    popup.textContent = text;
    popup.style.setProperty("--fx-x", (placement.x || 50) + "%");
    popup.style.setProperty("--fx-y", (placement.y || 52) + "%");
    fxLayer.appendChild(popup);

    popup.addEventListener(
      "animationend",
      function () {
        popup.remove();
      },
      { once: true }
    );
  }

  function handleGameEvents() {
    const events = game.drainEvents();

    events.forEach(function (event) {
      if (event.type === "hardDrop") {
        playEffect("drop");
        spawnScorePopup("+" + event.scoreGain, "drop", { x: 74, y: 82 });
        return;
      }

      if (event.type === "lineClear") {
        const label =
          event.cleared + (event.cleared === 1 ? " line" : " lines") + " +" + event.scoreGain;
        playEffect("clear");
        spawnScorePopup(label, "clear", { x: 50, y: 44 });
        setStatus("Line clear: " + event.cleared);
        latestStatusAt = performance.now();
        return;
      }

      if (event.type === "levelUp") {
        playEffect("level");
        spawnScorePopup("Level " + event.level, "level", { x: 50, y: 54 });
        setStatus("Level up: " + event.level);
        latestStatusAt = performance.now();
        return;
      }

      if (event.type === "gameOver") {
        playEffect("gameOver");
      }
    });
  }

  async function runCountdown(seconds) {
    countdownOverlay.hidden = false;

    for (let remaining = seconds; remaining >= 1; remaining -= 1) {
      playEffect("countdown");
      countdownValue.textContent = remaining;
      setStatus("Starting in " + remaining + "...");
      await wait(1000);
    }

    playEffect("start");
    countdownValue.textContent = "Go";
    setStatus("Go");
    await wait(350);
    countdownOverlay.hidden = true;
  }

  function updateScoreboard() {
    const snapshot = game.getSnapshot();
    scoreText.textContent = snapshot.score;
    linesText.textContent = snapshot.lines;
    levelText.textContent = snapshot.level;
  }

  function updatePoseReadout(pose) {
    if (!pose) {
      poseStateText.textContent = "MediaPipe: waiting for frames";
      return;
    }

    if (pose.debug && pose.debug.lastError) {
      poseStateText.textContent =
        "MediaPipe error | " + pose.debug.lastError.slice(0, 60);
      return;
    }

    if (!pose.poseDetected) {
      if (pose.bodyVisible && pose.guideMessage) {
        poseStateText.textContent = "center guide | " + pose.guideMessage;
        return;
      }

      poseStateText.textContent =
        "send " +
        pose.debug.sentFrames +
        " | frames " +
        pose.debug.frames +
        " | body 0";
      return;
    }

    const controlDebug = window.ControlsModule.getDebugState();
    const kickSample = [
      pose.leftKneeY,
      pose.rightKneeY,
      pose.leftAnkleY,
      pose.rightAnkleY,
    ].filter(function (value) {
      return typeof value === "number";
    });
    const kickDelta =
      controlDebug.baselineKickY === null || !kickSample.length
        ? 0
        : controlDebug.baselineKickY - Math.min.apply(null, kickSample);
    const handState =
      pose.leftHandRaised && pose.rightHandRaised
        ? "both"
        : pose.leftHandRaised
          ? "left"
          : pose.rightHandRaised
            ? "right"
            : "down";
    const leanDelta =
      typeof pose.bodyCenterX === "number" &&
      controlDebug.baselineBodyCenterX !== null
        ? pose.bodyCenterX - controlDebug.baselineBodyCenterX
        : 0;

    poseStateText.textContent =
      "send " +
      pose.debug.sentFrames +
      " | frames " +
      pose.debug.frames +
      " | lean " +
      leanDelta.toFixed(3) +
      " | kick " +
      kickDelta.toFixed(3) +
      " | hands " +
      handState;
  }

  async function ensurePoseStarted() {
    if (poseReady) {
      return;
    }

    await window.PoseModule.initPose({
      video: video,
      overlay: overlay,
      onStatus: setStatus,
    });

    poseReady = true;
  }

  function startGameSession() {
    window.ControlsModule.resetControlState();
    game.reset();
    game.setPaused(false);
    updateScoreboard();
    setProgress(0);
    gamePaused = false;
    pauseButton.disabled = false;
    pauseButton.textContent = "Pause";
    setStatus("MediaPipe Pose ready");
    setCalibrationMessage(
      "Stand inside the center guide so only one player is tracked. Lean your body to move two spaces, lift one hand to nudge sideways, lift both hands to change the block, and kick one leg up to hard drop."
    );
    gameActive = true;
  }

  function togglePause() {
    if (!gameActive) {
      return;
    }

    gamePaused = !gamePaused;
    game.setPaused(gamePaused);
    pauseButton.textContent = gamePaused ? "Resume" : "Pause";
    setStatus(gamePaused ? "Game paused" : "Game resumed");
    playEffect(gamePaused ? "pause" : "resume");
    latestStatusAt = performance.now();
  }

  function applyAction(action) {
    if (!action) {
      return;
    }

    if (action === "LEFT") {
      if (game.moveLeft()) {
        playEffect("move");
        setStatus("Left hand detected");
        latestStatusAt = performance.now();
      }
      return;
    }

    if (action === "RIGHT") {
      if (game.moveRight()) {
        playEffect("move");
        setStatus("Right hand detected");
        latestStatusAt = performance.now();
      }
      return;
    }

    if (action === "LEFT_DOUBLE") {
      const movedFirst = game.moveLeft();
      const movedSecond = game.moveLeft();
      const moved = movedFirst || movedSecond;

      if (moved) {
        playEffect("move");
        setStatus("Body lean detected: move left x2");
        latestStatusAt = performance.now();
      }
      return;
    }

    if (action === "RIGHT_DOUBLE") {
      const movedFirst = game.moveRight();
      const movedSecond = game.moveRight();
      const moved = movedFirst || movedSecond;

      if (moved) {
        playEffect("move");
        setStatus("Body lean detected: move right x2");
        latestStatusAt = performance.now();
      }
      return;
    }

    if (action === "ROTATE") {
      if (game.rotate()) {
        playEffect("rotate");
        setStatus("Both hands detected: block changed");
        latestStatusAt = performance.now();
      }
      return;
    }

    if (action === "DROP") {
      if (game.dropFast()) {
        setStatus("Kick hard drop detected");
        latestStatusAt = performance.now();
      }
    }
  }

  async function startOrRestart() {
    startButton.disabled = true;
    pauseButton.disabled = true;
    gameActive = false;
    gamePaused = false;
    game.setPaused(false);

    try {
      ensureAudioReady();
      await ensurePoseStarted();
      await runCountdown(5);
      startGameSession();
      startButton.textContent = "Restart Game";
    } catch (error) {
      countdownOverlay.hidden = true;
      gameActive = false;
      setStatus("Camera start failed");
      setCalibrationMessage(error.message);
      setProgress(0);
      console.error(error);
    } finally {
      startButton.disabled = false;
    }
  }

  function loop(now) {
    const pose = window.getPoseState();
    updatePoseReadout(pose);
    setProgress(
      pose && pose.poseDetected
        ? Math.max(0.12, pose.confidence)
        : pose && pose.bodyVisible
          ? 0.2
          : 0.12
    );

    if (gameActive) {
      if (!gamePaused) {
        const action = window.detectActions(pose);
        applyAction(action);
        game.tick(now);
      }

      handleGameEvents();

      if (!game.getSnapshot().gameOver && now - latestStatusAt > 2200) {
        if (pose && pose.debug && pose.debug.lastError) {
          setStatus("MediaPipe error");
        } else if (gamePaused) {
          setStatus("Game paused");
        } else if (pose && pose.bodyVisible && !pose.poseDetected && pose.guideMessage) {
          setStatus(pose.guideMessage);
        } else if (pose && pose.poseDetected) {
          setStatus(
            "MediaPipe Pose: body detected"
          );
        } else if (pose && pose.debug) {
          setStatus(
            "MediaPipe send " +
              pose.debug.sentFrames +
              " | results " +
              pose.debug.frames +
              " | body 0"
          );
        } else {
          setStatus("MediaPipe waiting for frames");
        }
      }
    }

    if (game.getSnapshot().gameOver) {
      setStatus("Board topped out");
    }

    game.draw();
    updateScoreboard();
    requestAnimationFrame(loop);
  }

  startButton.addEventListener("click", startOrRestart);
  pauseButton.addEventListener("click", togglePause);
  setCalibrationMessage(
    "No calibration needed. Start the camera, step into the center guide, and use lean, hand, and kick gestures."
  );
  updateScoreboard();
  game.draw();
  requestAnimationFrame(loop);
});
