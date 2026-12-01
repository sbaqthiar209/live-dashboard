export interface SimulatorSettings {
  /** Events per second. */
  readonly rate: number;
  /** The server refuses connections. */
  readonly outage: boolean;
  /** The connection stays open but sends nothing. */
  readonly silent: boolean;
  /** Mix a few invalid records into the feed. */
  readonly malformed: boolean;
}

/** The controls the interface may use. Connecting is left to the stream hook. */
export interface Simulator {
  readonly getSettings: () => SimulatorSettings;
  readonly update: (changes: Partial<SimulatorSettings>) => void;
  readonly burst: () => void;
  readonly drop: () => void;
}
