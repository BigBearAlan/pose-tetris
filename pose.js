(function () {
  const LANDMARK = {
    nose: 0,
    leftShoulder: 11,
    rightShoulder: 12,
    leftWrist: 15,
    rightWrist: 16,
    leftHip: 23,
    rightHip: 24,
    leftKnee: 25,
    rightKnee: 26,
    leftAnkle: 27,
    rightAnkle: 28,
  };

  const STALE_AFTER_MS = 700;
  const MIN_VISIBILITY = 0.22;
  const PLAYER_ZONE = {
    minX: 0.28,
    maxX: 0.72,
    minY: 0.08,
    maxY: 0.94,
    maxCenterOffset: 0.16,
    minTorsoHeight: 0.13,
  };

  let poseDetector = null;
  let cameraStream = null;
  let videoElement = null;
  let overlayCanvas = null;
  let overlayContext = null;
  let latestPose = null;
  let latestPoseTime = 0;
  let onStatus = null;
  let processingFrame = false;
  let animationFrameId = 0;

  const debugState = {
    frames: 0,
    sentFrames: 0,
    poseFrames: 0,
    errors: 0,
    lastError: "",
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function average(values) {
    return values.reduce(function (sum, value) {
      return sum + value;
    }, 0) / values.length;
  }

  function visibilityOf(landmark) {
    return typeof landmark.visibility === "number" ? landmark.visibility : 0.5;
  }

  function clearOverlay() {
    if (!overlayContext || !overlayCanvas) {
      return;
    }

    overlayContext.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  }

  function syncOverlaySize() {
    if (!videoElement || !overlayCanvas) {
      return;
    }

    overlayCanvas.width = videoElement.videoWidth || 640;
    overlayCanvas.height = videoElement.videoHeight || 480;
  }

  function isVisible(landmark) {
    return (
      landmark &&
      Number.isFinite(landmark.x) &&
      Number.isFinite(landmark.y) &&
      (typeof landmark.visibility !== "number" ||
        landmark.visibility >= MIN_VISIBILITY)
    );
  }

  function drawGuideZone(poseState) {
    if (!overlayContext || !overlayCanvas) {
      return;
    }

    const zoneX = PLAYER_ZONE.minX * overlayCanvas.width;
    const zoneY = PLAYER_ZONE.minY * overlayCanvas.height;
    const zoneWidth = (PLAYER_ZONE.maxX - PLAYER_ZONE.minX) * overlayCanvas.width;
    const zoneHeight = (PLAYER_ZONE.maxY - PLAYER_ZONE.minY) * overlayCanvas.height;
    const locked = poseState && poseState.trackingLocked;

    overlayContext.save();
    overlayContext.fillStyle = "rgba(8, 12, 16, 0.48)";
    overlayContext.fillRect(0, 0, overlayCanvas.width, zoneY);
    overlayContext.fillRect(0, zoneY, zoneX, zoneHeight);
    overlayContext.fillRect(
      zoneX + zoneWidth,
      zoneY,
      overlayCanvas.width - zoneX - zoneWidth,
      zoneHeight
    );
    overlayContext.fillRect(
      0,
      zoneY + zoneHeight,
      overlayCanvas.width,
      overlayCanvas.height - zoneY - zoneHeight
    );

    overlayContext.setLineDash([12, 10]);
    overlayContext.lineWidth = locked ? 3 : 2;
    overlayContext.strokeStyle = locked
      ? "rgba(120, 247, 212, 0.95)"
      : "rgba(255, 255, 255, 0.46)";
    overlayContext.strokeRect(zoneX, zoneY, zoneWidth, zoneHeight);
    overlayContext.setLineDash([]);

    overlayContext.fillStyle = locked
      ? "rgba(120, 247, 212, 0.18)"
      : "rgba(255, 255, 255, 0.1)";
    overlayContext.fillRect(zoneX, zoneY, zoneWidth, zoneHeight);

    overlayContext.fillStyle = "rgba(255, 255, 255, 0.9)";
    overlayContext.font = "600 12px 'IBM Plex Mono', monospace";
    overlayContext.fillText("CENTER PLAYER ZONE", zoneX + 12, zoneY + 22);

    if (poseState && poseState.guideMessage && !locked) {
      overlayContext.fillStyle = "rgba(9, 16, 21, 0.82)";
      overlayContext.fillRect(zoneX + 12, zoneY + zoneHeight - 42, 238, 28);
      overlayContext.fillStyle = "#ffffff";
      overlayContext.fillText(
        poseState.guideMessage.toUpperCase(),
        zoneX + 22,
        zoneY + zoneHeight - 22
      );
    }

    overlayContext.restore();
  }

  function drawOverlay(results, poseState) {
    clearOverlay();
    drawGuideZone(poseState);

    if (
      !overlayContext ||
      !results ||
      !results.poseLandmarks ||
      !window.drawConnectors ||
      !window.drawLandmarks
    ) {
      return;
    }

    window.drawConnectors(
      overlayContext,
      results.poseLandmarks,
      window.POSE_CONNECTIONS,
      {
        color:
          poseState && poseState.trackingLocked
            ? "#78f7d4"
            : "rgba(255, 255, 255, 0.4)",
        lineWidth: poseState && poseState.trackingLocked ? 4 : 2,
      }
    );

    window.drawLandmarks(overlayContext, results.poseLandmarks, {
      color:
        poseState && poseState.trackingLocked
          ? "#0b1115"
          : "rgba(255, 255, 255, 0.44)",
      fillColor:
        poseState && poseState.trackingLocked
          ? "#ff6f3c"
          : "rgba(255, 255, 255, 0.2)",
      lineWidth: 2,
      radius: 4,
    });

    if (!poseState || !poseState.trackingLocked) {
      return;
    }

    const torso = poseState.torsoBox;
    const x = torso.minX * overlayCanvas.width;
    const y = torso.minY * overlayCanvas.height;
    const width = (torso.maxX - torso.minX) * overlayCanvas.width;
    const height = (torso.maxY - torso.minY) * overlayCanvas.height;

    overlayContext.save();
    overlayContext.strokeStyle = "rgba(255, 111, 60, 0.92)";
    overlayContext.lineWidth = 3;
    overlayContext.strokeRect(x, y, width, height);

    overlayContext.fillStyle = "rgba(255, 111, 60, 0.92)";
    overlayContext.fillRect(x, Math.max(0, y - 24), 154, 24);
    overlayContext.fillStyle = "#091015";
    overlayContext.font = "600 12px 'IBM Plex Mono', monospace";
    overlayContext.fillText(
      "body " + Math.round(poseState.confidence * 100) + "%",
      x + 8,
      Math.max(16, y - 8)
    );

    overlayContext.beginPath();
    overlayContext.arc(
      poseState.bodyCenterX * overlayCanvas.width,
      poseState.hipY * overlayCanvas.height,
      7,
      0,
      Math.PI * 2
    );
    overlayContext.fill();
    overlayContext.restore();
  }

  function summarizePose(landmarks) {
    const leftShoulder = landmarks[LANDMARK.leftShoulder];
    const rightShoulder = landmarks[LANDMARK.rightShoulder];
    const leftHip = landmarks[LANDMARK.leftHip];
    const rightHip = landmarks[LANDMARK.rightHip];
    const leftWrist = landmarks[LANDMARK.leftWrist];
    const rightWrist = landmarks[LANDMARK.rightWrist];
    const nose = landmarks[LANDMARK.nose];
    const leftKnee = landmarks[LANDMARK.leftKnee];
    const rightKnee = landmarks[LANDMARK.rightKnee];
    const leftAnkle = landmarks[LANDMARK.leftAnkle];
    const rightAnkle = landmarks[LANDMARK.rightAnkle];

    if (
      !isVisible(leftShoulder) ||
      !isVisible(rightShoulder) ||
      !isVisible(leftHip) ||
      !isVisible(rightHip)
    ) {
      return {
        poseDetected: false,
        bodyVisible: false,
        trackingLocked: false,
        inPlayerZone: false,
        guideMessage: "Step into the center guide",
      };
    }

    const torsoXValues = [
      leftShoulder.x,
      rightShoulder.x,
      leftHip.x,
      rightHip.x,
    ].map(function (value) {
      return clamp(value, 0, 1);
    });
    const torsoYValues = [
      leftShoulder.y,
      rightShoulder.y,
      leftHip.y,
      rightHip.y,
    ].map(function (value) {
      return clamp(value, 0, 1);
    });

    const shoulderY = average(
      [leftShoulder.y, rightShoulder.y].map(function (value) {
        return clamp(value, 0, 1);
      })
    );
    const hipY = average(
      [leftHip.y, rightHip.y].map(function (value) {
        return clamp(value, 0, 1);
      })
    );
    const bodyCenterX = average(torsoXValues);
    const torsoHeight = hipY - shoulderY;
    const noseY = isVisible(nose) ? clamp(nose.y, 0, 1) : shoulderY - 0.12;
    const leftWristY = isVisible(leftWrist) ? clamp(leftWrist.y, 0, 1) : 1;
    const rightWristY = isVisible(rightWrist) ? clamp(rightWrist.y, 0, 1) : 1;
    const leftKneeY = isVisible(leftKnee) ? clamp(leftKnee.y, 0, 1) : null;
    const rightKneeY = isVisible(rightKnee) ? clamp(rightKnee.y, 0, 1) : null;
    const leftAnkleY = isVisible(leftAnkle) ? clamp(leftAnkle.y, 0, 1) : null;
    const rightAnkleY = isVisible(rightAnkle) ? clamp(rightAnkle.y, 0, 1) : null;
    const leftHandRaised = leftWristY < shoulderY - 0.07;
    const rightHandRaised = rightWristY < shoulderY - 0.07;
    const confidence = average([
      visibilityOf(leftShoulder),
      visibilityOf(rightShoulder),
      visibilityOf(leftHip),
      visibilityOf(rightHip),
    ]);
    const centered =
      Math.abs(bodyCenterX - 0.5) <= PLAYER_ZONE.maxCenterOffset;
    const inPlayerZone =
      bodyCenterX >= PLAYER_ZONE.minX &&
      bodyCenterX <= PLAYER_ZONE.maxX &&
      shoulderY >= PLAYER_ZONE.minY &&
      hipY <= PLAYER_ZONE.maxY;
    const trackingLocked =
      centered && inPlayerZone && torsoHeight >= PLAYER_ZONE.minTorsoHeight;
    let guideMessage = "";

    if (!trackingLocked && torsoHeight < PLAYER_ZONE.minTorsoHeight) {
      guideMessage = "Step back until shoulders and hips fit";
    } else if (!trackingLocked && !centered) {
      guideMessage = "Move into the center guide";
    } else if (!trackingLocked && !inPlayerZone) {
      guideMessage = "Keep your body inside the center box";
    }

    return {
      poseDetected: trackingLocked,
      bodyVisible: true,
      trackingLocked: trackingLocked,
      inPlayerZone: inPlayerZone,
      guideMessage: guideMessage,
      bodyCenterX: bodyCenterX,
      hipY: hipY,
      shoulderY: shoulderY,
      torsoHeight: torsoHeight,
      noseY: noseY,
      leftWristY: leftWristY,
      rightWristY: rightWristY,
      leftKneeY: leftKneeY,
      rightKneeY: rightKneeY,
      leftAnkleY: leftAnkleY,
      rightAnkleY: rightAnkleY,
      leftHandRaised: leftHandRaised,
      rightHandRaised: rightHandRaised,
      anyHandRaised: leftHandRaised || rightHandRaised,
      confidence: confidence,
      torsoBox: {
        minX: clamp(Math.min.apply(null, torsoXValues) - 0.04, 0, 1),
        maxX: clamp(Math.max.apply(null, torsoXValues) + 0.04, 0, 1),
        minY: clamp(Math.min.apply(null, torsoYValues) - 0.05, 0, 1),
        maxY: clamp(Math.max.apply(null, torsoYValues) + 0.06, 0, 1),
      },
    };
  }

  function handleResults(results) {
    debugState.frames += 1;

    const poseLandmarks = results.poseLandmarks || null;
    const poseState = poseLandmarks
      ? summarizePose(poseLandmarks)
      : {
          poseDetected: false,
          bodyVisible: false,
          trackingLocked: false,
          inPlayerZone: false,
          guideMessage: "Step into the center guide",
        };

    if (poseState.poseDetected) {
      debugState.poseFrames += 1;
    }

    drawOverlay(results, poseState);

    latestPose = {
      poseDetected: Boolean(poseState.poseDetected),
      bodyVisible: Boolean(poseState.bodyVisible),
      trackingLocked: Boolean(poseState.trackingLocked),
      inPlayerZone: Boolean(poseState.inPlayerZone),
      guideMessage: poseState.guideMessage || "",
      bodyCenterX:
        typeof poseState.bodyCenterX === "number" ? poseState.bodyCenterX : null,
      hipY: typeof poseState.hipY === "number" ? poseState.hipY : null,
      shoulderY:
        typeof poseState.shoulderY === "number" ? poseState.shoulderY : null,
      torsoHeight:
        typeof poseState.torsoHeight === "number" ? poseState.torsoHeight : null,
      noseY: typeof poseState.noseY === "number" ? poseState.noseY : null,
      leftWristY:
        typeof poseState.leftWristY === "number" ? poseState.leftWristY : null,
      rightWristY:
        typeof poseState.rightWristY === "number" ? poseState.rightWristY : null,
      leftKneeY:
        typeof poseState.leftKneeY === "number" ? poseState.leftKneeY : null,
      rightKneeY:
        typeof poseState.rightKneeY === "number" ? poseState.rightKneeY : null,
      leftAnkleY:
        typeof poseState.leftAnkleY === "number" ? poseState.leftAnkleY : null,
      rightAnkleY:
        typeof poseState.rightAnkleY === "number" ? poseState.rightAnkleY : null,
      leftHandRaised: Boolean(poseState.leftHandRaised),
      rightHandRaised: Boolean(poseState.rightHandRaised),
      anyHandRaised: Boolean(poseState.anyHandRaised),
      confidence:
        typeof poseState.confidence === "number" ? poseState.confidence : 0,
      torsoBox: poseState.torsoBox || null,
      debug: {
        frames: debugState.frames,
        sentFrames: debugState.sentFrames,
        poseFrames: debugState.poseFrames,
        errors: debugState.errors,
        lastError: debugState.lastError,
      },
    };
    latestPoseTime = performance.now();
  }

  function waitForVideoMetadata() {
    return new Promise(function (resolve) {
      if (videoElement.readyState >= 2) {
        syncOverlaySize();
        resolve();
        return;
      }

      videoElement.onloadedmetadata = function () {
        syncOverlaySize();
        resolve();
      };
    });
  }

  async function processVideoFrame() {
    animationFrameId = window.requestAnimationFrame(processVideoFrame);

    if (
      processingFrame ||
      !poseDetector ||
      !videoElement ||
      videoElement.readyState < 2
    ) {
      return;
    }

    processingFrame = true;

    try {
      debugState.sentFrames += 1;
      await poseDetector.send({ image: videoElement });
    } catch (error) {
      debugState.errors += 1;
      debugState.lastError =
        error && error.message ? error.message : String(error);

      if (onStatus) {
        onStatus("MediaPipe error: " + debugState.lastError);
      }
    } finally {
      processingFrame = false;
    }
  }

  async function initPose(options) {
    if (cameraStream && poseDetector) {
      videoElement = options.video;
      overlayCanvas = options.overlay;
      overlayContext = overlayCanvas.getContext("2d");
      syncOverlaySize();
      return;
    }

    if (!window.Pose) {
      throw new Error("MediaPipe Pose libraries did not load.");
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("This browser does not support webcam access.");
    }

    videoElement = options.video;
    overlayCanvas = options.overlay;
    overlayContext = overlayCanvas.getContext("2d");
    onStatus = typeof options.onStatus === "function" ? options.onStatus : null;

    poseDetector = new window.Pose({
      locateFile: function (file) {
        return "https://cdn.jsdelivr.net/npm/@mediapipe/pose/" + file;
      },
    });

    poseDetector.setOptions({
      modelComplexity: 1,
      smoothLandmarks: true,
      enableSegmentation: false,
      minDetectionConfidence: 0.35,
      minTrackingConfidence: 0.35,
      selfieMode: true,
    });

    poseDetector.onResults(handleResults);

    if (onStatus) {
      onStatus("Requesting webcam access...");
    }

    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        width: { ideal: 960 },
        height: { ideal: 540 },
        facingMode: "user",
      },
    });

    videoElement.srcObject = cameraStream;
    await waitForVideoMetadata();
    await videoElement.play();
    clearOverlay();

    if (!animationFrameId) {
      animationFrameId = window.requestAnimationFrame(processVideoFrame);
    }

    if (onStatus) {
      onStatus("MediaPipe Pose is live. Step into the center guide.");
    }
  }

  function getPoseState() {
    if (!latestPose) {
      return {
        poseDetected: false,
        bodyVisible: false,
        trackingLocked: false,
        inPlayerZone: false,
        guideMessage: "Step into the center guide",
        bodyCenterX: null,
        hipY: null,
        shoulderY: null,
        torsoHeight: null,
        leftKneeY: null,
        rightKneeY: null,
        leftAnkleY: null,
        rightAnkleY: null,
        anyHandRaised: false,
        confidence: 0,
        debug: {
          frames: debugState.frames,
          sentFrames: debugState.sentFrames,
          poseFrames: debugState.poseFrames,
          errors: debugState.errors,
          lastError: debugState.lastError,
        },
      };
    }

    if (performance.now() - latestPoseTime > STALE_AFTER_MS) {
      return {
        poseDetected: false,
        bodyVisible: false,
        trackingLocked: false,
        inPlayerZone: false,
        guideMessage: "Step into the center guide",
        bodyCenterX: null,
        hipY: null,
        shoulderY: null,
        torsoHeight: null,
        leftKneeY: null,
        rightKneeY: null,
        leftAnkleY: null,
        rightAnkleY: null,
        anyHandRaised: false,
        confidence: 0,
        debug: latestPose.debug,
      };
    }

    return latestPose;
  }

  window.PoseModule = {
    initPose: initPose,
    getPoseState: getPoseState,
  };

  window.getPoseState = getPoseState;
})();
