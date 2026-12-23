export const GameState = Object.freeze({
  WAITING: "WAITING",
  GENERATING: "GENERATING",
  COUNTDOWN: "COUNTDOWN",
  PLAYING: "PLAYING",
  FINISHED: "FINISHED",
});

/** @typedef {"WAITING" | "GENERATING" | "COUNTDOWN" | "PLAYING" | "FINISHED"} GameStateValue */

/** @type {Record<GameStateValue, Set<GameStateValue>>} */
const TRANSITIONS = Object.freeze({
  [GameState.WAITING]: new Set([GameState.GENERATING]),
  [GameState.GENERATING]: new Set([GameState.COUNTDOWN, GameState.FINISHED, GameState.WAITING]),
  [GameState.COUNTDOWN]: new Set([GameState.PLAYING, GameState.FINISHED]),
  [GameState.PLAYING]: new Set([GameState.FINISHED]),
  [GameState.FINISHED]: new Set([GameState.WAITING]),
});

export class GameStateMachine {
  constructor() {
    /** @type {GameStateValue} */
    this.current = GameState.WAITING;
  }

  /** @param {GameStateValue} next */
  canTransition(next) {
    return TRANSITIONS[this.current]?.has(next) ?? false;
  }

  /** @param {GameStateValue} next */
  transition(next) {
    if (next === this.current) return;
    if (!this.canTransition(next)) {
      throw new Error(`Invalid game-state transition: ${this.current} -> ${next}`);
    }
    this.current = next;
  }

  reset() {
    this.current = GameState.WAITING;
  }
}
