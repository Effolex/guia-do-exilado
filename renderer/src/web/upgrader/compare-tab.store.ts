import { Injectable, signal } from '@angular/core';
import type { PobEvaluateData } from '../background/bridge';

// The item being compared, kept while the app is open so leaving the Upgrader does not lose it.
@Injectable({ providedIn: 'root' })
export class CompareTabStore {
  readonly raw = signal('');
  readonly result = signal<PobEvaluateData | null>(null);
  // Loaded build of the result, or of the one being worked out.
  resultFor: unknown = null;
  // Number of the newest request; older answers are dropped.
  runSeq = 0;
}
