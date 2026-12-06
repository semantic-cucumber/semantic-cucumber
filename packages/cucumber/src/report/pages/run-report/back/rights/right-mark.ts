import type { RightMark } from './right-marks';

/** The class that colours a mark of the rights. */
export const MARK_CLASS: Readonly<Record<RightMark, string>> = {
  allowed: 'st-ok',
  unauthenticated: 'st-no',
  forbidden: 'st-no',
  possibleLeak: 'st-leak',
  neutralised: 'st-neu',
  unmeasured: 'st-unk',
  inconclusive: 'st-inc',
  unknown: 'st-unk',
};

