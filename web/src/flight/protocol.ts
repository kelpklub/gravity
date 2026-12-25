import type { Flight } from './model.ts';
import type { Forecast } from './forecast.ts';

export type Command =
  | { type: 'refine' | 'assist' | 'start' | 'pause' | 'play' | 'warp' }
  | { type: 'reset'; id: string }
  | { type: 'recycle'; buffer: ArrayBuffer }
  | { type: 'paths' | 'economy'; enabled: boolean }
  | { type: 'tick'; sentAt: number; elapsed: number }
  | { type: 'rate'; value: number }
  | { type: 'target'; value: string }
  | {
      type: 'plan';
      preview?: boolean;
      id?: number;
      change: { kind?: 'burn' | 'chute'; time?: number; radial?: number; prograde?: number };
    }
  | { type: 'incoming'; id?: number }
  | { type: 'arm' | 'delete'; id: number };

export type Stamp = { requestId: number; revision: number; stateVersion: number };
export type Reply = Stamp &
  (
    | {
        type: 'state';
        sentAt?: number;
        physics?: number;
        flight: Flight;
        added?: number;
        burnedId?: number;
        error?: string;
      }
    | {
        type: 'forecast';
        samples: Float64Array<ArrayBuffer>;
        duration: number;
        path: Forecast;
        beforeId?: number;
      }
  );
export const matches = (a: Stamp, b: Stamp) =>
  a.requestId === b.requestId && a.revision === b.revision && a.stateVersion === b.stateVersion;
