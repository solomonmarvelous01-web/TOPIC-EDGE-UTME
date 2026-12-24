export const OFFICIAL_BRAND_NAME = 'TopicEdge UTME';
export const OFFICIAL_GROUP_ID = 'official-topicedge-utme';
export const OFFICIAL_COMPETITION_GROUP_ID = 'official-topicedge-competition';
export const OFFICIAL_COMPETITION_GROUP_NAME = 'TopicEdge Competition';
export const OFFICIAL_INTERACTION_GROUP_ID = 'official-topicedge-interaction';
export const OFFICIAL_INTERACTION_GROUP_NAME = 'TopicEdge Interaction';

export const OFFICIAL_GROUP_IDS = [
  OFFICIAL_GROUP_ID,
  OFFICIAL_COMPETITION_GROUP_ID,
  OFFICIAL_INTERACTION_GROUP_ID,
] as const;

export function isOfficialStudyGroupId(groupId?: string | null): boolean {
  return (
    groupId === OFFICIAL_GROUP_ID ||
    groupId === OFFICIAL_COMPETITION_GROUP_ID ||
    groupId === OFFICIAL_INTERACTION_GROUP_ID
  );
}

export function isOfficialStudyGroup(
  group?: { id?: string | null; isOfficial?: boolean | null } | null
): boolean {
  if (!group) return false;
  return Boolean(group.isOfficial || isOfficialStudyGroupId(group.id));
}

export const STAR_THRESHOLDS = {
  oneStar: 200,
  twoStars: 500,
  threeStars: 2000,
} as const;

export type StarBadgeTone = 'accepted' | 'verified1' | 'verified2' | 'verified3' | 'official';

export interface GroupStarTier {
  stars: 0 | 1 | 2 | 3;
  label: string;
  shortLabel: string;
  nextTarget: number | null;
  badgeTone: StarBadgeTone;
}

/**
 * Automatic verification star tier:
 * - Official app owner group ("TopicEdge UTME"): always 3 stars (even under 200 members).
 * - Regular groups:
 *   - 0–199 approved members: Accepted (0 stars)
 *   - 200–499 approved members: 1 star
 *   - 500–1,999 approved members: 2 stars
 *   - 2,000+ approved members: 3 stars
 */
export function getGroupStarTier(approvedCount: number, isOfficial?: boolean): GroupStarTier {
  if (isOfficial) {
    return {
      stars: 3,
      label: 'Official Verified',
      shortLabel: '3★ Official',
      nextTarget: null,
      badgeTone: 'official',
    };
  }
  const safeCount = Math.max(0, Math.floor(Number.isFinite(approvedCount) ? approvedCount : 0));
  if (safeCount >= STAR_THRESHOLDS.threeStars) {
    return {
      stars: 3,
      label: 'Verified (2,000+)',
      shortLabel: '3★ Verified',
      nextTarget: null,
      badgeTone: 'verified3',
    };
  }
  if (safeCount >= STAR_THRESHOLDS.twoStars) {
    return {
      stars: 2,
      label: 'Verified (500+)',
      shortLabel: '2★ Verified',
      nextTarget: STAR_THRESHOLDS.threeStars,
      badgeTone: 'verified2',
    };
  }
  if (safeCount >= STAR_THRESHOLDS.oneStar) {
    return {
      stars: 1,
      label: 'Verified (200+)',
      shortLabel: '1★ Verified',
      nextTarget: STAR_THRESHOLDS.twoStars,
      badgeTone: 'verified1',
    };
  }
  return {
    stars: 0,
    label: 'Accepted',
    shortLabel: 'Accepted',
    nextTarget: STAR_THRESHOLDS.oneStar,
    badgeTone: 'accepted',
  };
}

/**
 * Returns the public display name inside Study Chat so the platform owner's
 * personal name and email are never exposed publicly.
 */
export function getPublicDisplayName(rawName: string, isOfficialIdentity: boolean): string {
  if (isOfficialIdentity) return OFFICIAL_BRAND_NAME;
  return (rawName || '').trim() || 'Student';
}
