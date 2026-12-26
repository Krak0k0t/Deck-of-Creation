import { Emitter } from '../core/events';

export type Side = 'player' | 'enemy';

export interface TurnState {
  round: number;
  side: Side;
}

export class TurnSystem {
  private state: TurnState;
  readonly events = new Emitter<{ turnStarted: TurnState; turnEnded: TurnState }>();

  constructor(round = 1, side: Side = 'player') {
    this.state = { round: Math.max(1, round), side };
  }

  get current(): Readonly<TurnState> {
    return this.state;
  }

  endTurn(): TurnState {
    this.events.emit('turnEnded', this.state);
    this.state =
      this.state.side === 'player'
        ? { round: this.state.round, side: 'enemy' }
        : { round: this.state.round + 1, side: 'player' };
    this.events.emit('turnStarted', this.state);
    return this.state;
  }
}
