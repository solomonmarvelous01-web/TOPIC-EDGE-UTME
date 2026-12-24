import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICIAL_BRAND_NAME,
  getGroupStarTier,
  getPublicDisplayName,
} from './groupBadges';

test('official TopicEdge UTME group always gets 3 stars regardless of member count', () => {
  const tier0 = getGroupStarTier(0, true);
  assert.equal(tier0.stars, 3);
  assert.equal(tier0.badgeTone, 'official');
  assert.equal(tier0.nextTarget, null);

  const tier50 = getGroupStarTier(50, true);
  assert.equal(tier50.stars, 3);
  assert.equal(tier50.badgeTone, 'official');
});

test('regular groups automatically earn 1 star at 200, 2 stars at 500, and 3 stars at 2,000', () => {
  assert.equal(getGroupStarTier(0, false).stars, 0);
  assert.equal(getGroupStarTier(199, false).stars, 0);
  assert.equal(getGroupStarTier(199, false).nextTarget, 200);

  assert.equal(getGroupStarTier(200, false).stars, 1);
  assert.equal(getGroupStarTier(499, false).stars, 1);
  assert.equal(getGroupStarTier(499, false).nextTarget, 500);

  assert.equal(getGroupStarTier(500, false).stars, 2);
  assert.equal(getGroupStarTier(1999, false).stars, 2);
  assert.equal(getGroupStarTier(1999, false).nextTarget, 2000);

  assert.equal(getGroupStarTier(2000, false).stars, 3);
  assert.equal(getGroupStarTier(5000, false).stars, 3);
  assert.equal(getGroupStarTier(5000, false).nextTarget, null);
});

test('owner public display name is always TopicEdge UTME while students keep their names', () => {
  assert.equal(getPublicDisplayName('Solomon Marvelous', true), OFFICIAL_BRAND_NAME);
  assert.equal(getPublicDisplayName('solomonmarvelous01@gmail.com', true), OFFICIAL_BRAND_NAME);
  assert.equal(getPublicDisplayName('Chidi Okafor', false), 'Chidi Okafor');
  assert.equal(getPublicDisplayName('  ', false), 'Student');
});
