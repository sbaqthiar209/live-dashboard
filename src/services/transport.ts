export interface TransportHandlers {
  onOpen: () => void;
  /** Receives whatever arrived, unvalidated. */
  onMessage: (data: unknown) => void;
  onClose: () => void;
}

export interface Transport {
  close: () => void;
}

export type TransportFactory = (handlers: TransportHandlers) => Transport;
