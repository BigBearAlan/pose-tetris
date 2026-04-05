# Pose Tetris

Pose Tetris is a browser-based Tetris game controlled by body gestures through your webcam. It uses MediaPipe Pose for live motion tracking and HTML5 Canvas for the game board, overlay, and feedback effects.

## Features

- Centered-player tracking zone to reduce background distraction and only accept one player in the middle of the frame
- Gesture-based controls driven by MediaPipe Pose
- 5-second start countdown and pause/resume gameplay
- Sound effects for movement, countdown, line clears, level ups, pause/resume, and game over
- Floating score and level popups for clearer gameplay feedback
- Runs fully in the browser with no backend

## Controls

- Lift left hand: move right
- Lift right hand: move left
- Lean body left/right: move 2 spaces left/right
- Lift both hands: change block
- Kick/lift foot: hard drop

## How To Run

1. Open `index.html` in a modern desktop browser.
2. Allow webcam access when prompted.
3. Stand inside the center guide in the camera view.
4. Press `Start Camera & Track Body` and wait for the countdown.

## Tech Stack

- Vanilla JavaScript
- HTML5 Canvas
- MediaPipe Pose
- Browser Web Audio API

## Notes

- Designed for one centered player only
- Webcam access is required
- Best experience is on a desktop or laptop browser with enough room to show your upper body and one leg
