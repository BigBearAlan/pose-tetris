(function () {
  const BOARD_WIDTH = 10;
  const BOARD_HEIGHT = 20;

  const SHAPES = {
    I: [[1, 1, 1, 1]],
    O: [
      [1, 1],
      [1, 1],
    ],
    T: [
      [0, 1, 0],
      [1, 1, 1],
    ],
    S: [
      [0, 1, 1],
      [1, 1, 0],
    ],
    Z: [
      [1, 1, 0],
      [0, 1, 1],
    ],
    J: [
      [1, 0, 0],
      [1, 1, 1],
    ],
    L: [
      [0, 0, 1],
      [1, 1, 1],
    ],
  };

  const COLORS = {
    I: "#5de5ff",
    O: "#ffd447",
    T: "#ff7c54",
    S: "#74f4bf",
    Z: "#ff5678",
    J: "#6f8dff",
    L: "#ffa14a",
  };

  const LINE_SCORES = [0, 120, 320, 540, 860];

  function cloneMatrix(matrix) {
    return matrix.map(function (row) {
      return row.slice();
    });
  }

  function rotateMatrix(matrix) {
    return matrix[0].map(function (_, columnIndex) {
      return matrix
        .map(function (row) {
          return row[columnIndex];
        })
        .reverse();
    });
  }

  function createEmptyBoard() {
    return Array.from({ length: BOARD_HEIGHT }, function () {
      return Array.from({ length: BOARD_WIDTH }, function () {
        return null;
      });
    });
  }

  class TetrisGame {
    constructor(canvas) {
      this.canvas = canvas;
      this.context = canvas.getContext("2d");
      this.board = createEmptyBoard();
      this.bag = [];
      this.currentPiece = null;
      this.score = 0;
      this.lines = 0;
      this.level = 1;
      this.gameOver = false;
      this.gameOverAt = 0;
      this.paused = false;
      this.eventQueue = [];
      this.lastFallAt = performance.now();
      this.reset();
    }

    reset() {
      this.board = createEmptyBoard();
      this.bag = [];
      this.currentPiece = null;
      this.score = 0;
      this.lines = 0;
      this.level = 1;
      this.gameOver = false;
      this.gameOverAt = 0;
      this.paused = false;
      this.eventQueue = [];
      this.lastFallAt = performance.now();
      this.spawnPiece();
    }

    setPaused(paused) {
      this.paused = Boolean(paused);
      this.lastFallAt = performance.now();
    }

    emitEvent(type, payload) {
      this.eventQueue.push(
        Object.assign(
          {
            type: type,
            at: performance.now(),
          },
          payload || {}
        )
      );
    }

    drainEvents() {
      const events = this.eventQueue.slice();
      this.eventQueue.length = 0;
      return events;
    }

    refillBag() {
      this.bag = Object.keys(SHAPES);

      for (let index = this.bag.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        const temp = this.bag[index];
        this.bag[index] = this.bag[swapIndex];
        this.bag[swapIndex] = temp;
      }
    }

    nextPieceType() {
      if (!this.bag.length) {
        this.refillBag();
      }

      return this.bag.pop();
    }

    spawnPiece() {
      const type = this.nextPieceType();
      const shape = cloneMatrix(SHAPES[type]);
      const x = Math.floor((BOARD_WIDTH - shape[0].length) / 2);

      this.currentPiece = {
        type: type,
        shape: shape,
        x: x,
        y: 0,
      };

      if (this.hasCollision(this.currentPiece, 0, 0, shape)) {
        this.gameOver = true;
        this.gameOverAt = performance.now();
        this.emitEvent("gameOver");
      }
    }

    hasCollision(piece, offsetX, offsetY, testShape) {
      const shape = testShape || piece.shape;

      for (let row = 0; row < shape.length; row += 1) {
        for (let column = 0; column < shape[row].length; column += 1) {
          if (!shape[row][column]) {
            continue;
          }

          const nextX = piece.x + column + offsetX;
          const nextY = piece.y + row + offsetY;

          if (nextX < 0 || nextX >= BOARD_WIDTH || nextY >= BOARD_HEIGHT) {
            return true;
          }

          if (nextY >= 0 && this.board[nextY][nextX]) {
            return true;
          }
        }
      }

      return false;
    }

    moveLeft() {
      if (this.gameOver || !this.currentPiece) {
        return false;
      }

      if (!this.hasCollision(this.currentPiece, -1, 0)) {
        this.currentPiece.x -= 1;
        return true;
      }

      return false;
    }

    moveRight() {
      if (this.gameOver || !this.currentPiece) {
        return false;
      }

      if (!this.hasCollision(this.currentPiece, 1, 0)) {
        this.currentPiece.x += 1;
        return true;
      }

      return false;
    }

    rotate() {
      if (this.gameOver || !this.currentPiece) {
        return false;
      }

      const rotated = rotateMatrix(this.currentPiece.shape);
      const kicks = [0, -1, 1, -2, 2];

      for (let index = 0; index < kicks.length; index += 1) {
        const kick = kicks[index];

        if (!this.hasCollision(this.currentPiece, kick, 0, rotated)) {
          this.currentPiece.shape = rotated;
          this.currentPiece.x += kick;
          return true;
        }
      }

      return false;
    }

    dropFast() {
      if (this.gameOver || !this.currentPiece) {
        return false;
      }

      let dropDistance = 0;

      while (!this.hasCollision(this.currentPiece, 0, 1)) {
        this.currentPiece.y += 1;
        this.score += 2;
        dropDistance += 1;
      }

      if (!dropDistance) {
        return false;
      }

      this.emitEvent("hardDrop", {
        distance: dropDistance,
        scoreGain: dropDistance * 2,
      });
      this.lockPiece();

      this.lastFallAt = performance.now();
      return true;
    }

    stepDown() {
      if (!this.currentPiece) {
        return;
      }

      if (!this.hasCollision(this.currentPiece, 0, 1)) {
        this.currentPiece.y += 1;
        return;
      }

      this.lockPiece();
    }

    lockPiece() {
      if (!this.currentPiece) {
        return;
      }

      const piece = this.currentPiece;

      for (let row = 0; row < piece.shape.length; row += 1) {
        for (let column = 0; column < piece.shape[row].length; column += 1) {
          if (!piece.shape[row][column]) {
            continue;
          }

          const boardY = piece.y + row;
          const boardX = piece.x + column;

          if (boardY < 0) {
            this.gameOver = true;
            this.gameOverAt = performance.now();
            this.emitEvent("gameOver");
            return;
          }

          this.board[boardY][boardX] = piece.type;
        }
      }

      this.clearLines();
      this.spawnPiece();
      this.lastFallAt = performance.now();
    }

    clearLines() {
      let cleared = 0;
      const previousLevel = this.level;

      for (let row = BOARD_HEIGHT - 1; row >= 0; row -= 1) {
        const isComplete = this.board[row].every(function (cell) {
          return Boolean(cell);
        });

        if (!isComplete) {
          continue;
        }

        this.board.splice(row, 1);
        this.board.unshift(Array.from({ length: BOARD_WIDTH }, function () {
          return null;
        }));
        cleared += 1;
        row += 1;
      }

      if (!cleared) {
        return;
      }

      this.lines += cleared;
      this.level = 1 + Math.floor(this.lines / 8);

      const scoreGain = LINE_SCORES[cleared] * this.level;
      this.score += scoreGain;

      this.emitEvent("lineClear", {
        cleared: cleared,
        scoreGain: scoreGain,
      });

      if (this.level > previousLevel) {
        this.emitEvent("levelUp", {
          level: this.level,
        });
      }
    }

    getDropInterval() {
      return Math.max(150, 720 - (this.level - 1) * 55);
    }

    tick(now) {
      const frameTime = typeof now === "number" ? now : performance.now();

      if (this.paused) {
        this.lastFallAt = frameTime;
        return;
      }

      if (this.gameOver) {
        if (frameTime - this.gameOverAt > 1600) {
          this.reset();
        }
        return;
      }

      if (frameTime - this.lastFallAt >= this.getDropInterval()) {
        this.stepDown();
        this.lastFallAt = frameTime;
      }
    }

    getSnapshot() {
      return {
        score: this.score,
        lines: this.lines,
        level: this.level,
        gameOver: this.gameOver,
      };
    }

    drawCell(ctx, x, y, color) {
      const cellWidth = this.canvas.width / BOARD_WIDTH;
      const cellHeight = this.canvas.height / BOARD_HEIGHT;
      const pixelX = x * cellWidth;
      const pixelY = y * cellHeight;
      const insetX = Math.max(1, cellWidth * 0.08);
      const insetY = Math.max(1, cellHeight * 0.08);

      ctx.fillStyle = color;
      ctx.fillRect(
        pixelX + insetX,
        pixelY + insetY,
        cellWidth - insetX * 2,
        cellHeight - insetY * 2
      );

      ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
      ctx.lineWidth = 1;
      ctx.strokeRect(
        pixelX + insetX,
        pixelY + insetY,
        cellWidth - insetX * 2,
        cellHeight - insetY * 2
      );
    }

    drawBoardBackground(ctx) {
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

      const gradient = ctx.createLinearGradient(0, 0, 0, this.canvas.height);
      gradient.addColorStop(0, "#12181c");
      gradient.addColorStop(1, "#1b252c");

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

      ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
      ctx.lineWidth = 1;

      const cellWidth = this.canvas.width / BOARD_WIDTH;
      const cellHeight = this.canvas.height / BOARD_HEIGHT;

      for (let column = 0; column <= BOARD_WIDTH; column += 1) {
        const x = column * cellWidth;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.canvas.height);
        ctx.stroke();
      }

      for (let row = 0; row <= BOARD_HEIGHT; row += 1) {
        const y = row * cellHeight;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.canvas.width, y);
        ctx.stroke();
      }
    }

    drawBoard(ctx) {
      for (let row = 0; row < BOARD_HEIGHT; row += 1) {
        for (let column = 0; column < BOARD_WIDTH; column += 1) {
          const cell = this.board[row][column];

          if (!cell) {
            continue;
          }

          this.drawCell(ctx, column, row, COLORS[cell]);
        }
      }
    }

    drawPiece(ctx) {
      if (!this.currentPiece) {
        return;
      }

      for (let row = 0; row < this.currentPiece.shape.length; row += 1) {
        for (
          let column = 0;
          column < this.currentPiece.shape[row].length;
          column += 1
        ) {
          if (!this.currentPiece.shape[row][column]) {
            continue;
          }

          const drawY = this.currentPiece.y + row;

          if (drawY < 0) {
            continue;
          }

          this.drawCell(
            ctx,
            this.currentPiece.x + column,
            drawY,
            COLORS[this.currentPiece.type]
          );
        }
      }
    }

    drawGameOver(ctx) {
      if (!this.gameOver) {
        return;
      }

      ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.font = "700 28px 'Space Grotesk', sans-serif";
      ctx.fillText("Board topped out", this.canvas.width / 2, this.canvas.height / 2);

      ctx.font = "500 14px 'IBM Plex Mono', monospace";
      ctx.fillText(
        "Resetting in a moment...",
        this.canvas.width / 2,
        this.canvas.height / 2 + 28
      );
    }

    drawPaused(ctx) {
      if (!this.paused || this.gameOver) {
        return;
      }

      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.font = "700 30px 'Space Grotesk', sans-serif";
      ctx.fillText("Paused", this.canvas.width / 2, this.canvas.height / 2);

      ctx.font = "500 14px 'IBM Plex Mono', monospace";
      ctx.fillText(
        "Press resume when you are ready",
        this.canvas.width / 2,
        this.canvas.height / 2 + 28
      );
    }

    draw(ctx) {
      const targetContext = ctx || this.context;

      this.drawBoardBackground(targetContext);
      this.drawBoard(targetContext);
      this.drawPiece(targetContext);
      this.drawPaused(targetContext);
      this.drawGameOver(targetContext);
    }
  }

  window.TetrisGame = TetrisGame;
})();
