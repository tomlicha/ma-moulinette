/** Ce qui, pendant une sortie, aide le cycliste ou lui impose son allure. */
export interface SegmentHelp {
  /** Séance de groupe : le rythme est imposé. */
  paced: boolean;
  /** Dans un groupe parti, balade comprise : sa puissance simulée y est aidée. */
  groupRunning: boolean;
  /** On suit un coureur. */
  following: boolean;
  /** Palier en roue libre d'une séance : on roule comme à plat, même dans une montée. */
  freeWheel: boolean;
}

/** Un segment ne se chronomètre que sans aide : un temps aidé ne se compare à aucun autre. */
export const segmentEligible = ({ paced, groupRunning, following, freeWheel }: SegmentHelp): boolean => !paced && !groupRunning && !following && !freeWheel;
