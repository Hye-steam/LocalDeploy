import {
  CONTEXT_DEFAULTS_BY_TIER,
  ONBOARDING_PALS,
  TOPIC_TO_PAL,
  entryId,
  recommendedTierForDeviceTier,
  resolvePalForTopic,
  resolveRecommendedEntry,
} from '../onboardingPals';
import {TOPIC_KEYS} from '../types';

const ID_PATTERN = /^[^/]+\/[^/]+\/[^/]+\.gguf$/;

const allEntries = ONBOARDING_PALS.flatMap(p =>
  p.models.map(m => [p.key, m.tier, m] as const),
);

describe('onboardingPals', () => {
  it('exposes five pals (pip/codie/sage/echo/muse)', () => {
    expect(ONBOARDING_PALS.map(p => p.key)).toEqual([
      'pip',
      'codie',
      'sage',
      'echo',
      'muse',
    ]);
  });

  it('maps every topic key to a pal; else falls back to pip', () => {
    for (const key of TOPIC_KEYS) {
      expect(TOPIC_TO_PAL[key]).toBeDefined();
    }
    expect(TOPIC_TO_PAL.else.key).toBe('pip');
    expect(TOPIC_TO_PAL.smartchat.key).toBe('pip');
  });

  it('resolvePalForTopic handles null (treated as else → pip)', () => {
    expect(resolvePalForTopic(null).key).toBe('pip');
  });

  it.each(ONBOARDING_PALS.map(p => [p.key, p] as const))(
    'pal %s has 3 tiers in quick/balanced/best order with exactly one recommended (balanced)',
    (_key, pal) => {
      expect(pal.models).toHaveLength(3);
      expect(pal.models.map(m => m.tier)).toEqual([
        'quick',
        'balanced',
        'best',
      ]);
      const recommended = pal.models.filter(m => m.recommended);
      expect(recommended).toHaveLength(1);
      expect(recommended[0].tier).toBe('balanced');
    },
  );

  it.each(allEntries)(
    '%s/%s entry has non-empty repo/filename and id matches the canonical shape',
    (_palKey, _tier, entry) => {
      expect(entry.repo.length).toBeGreaterThan(0);
      expect(entry.filename.length).toBeGreaterThan(0);
      expect(entryId(entry)).toMatch(ID_PATTERN);
    },
  );

  it.each(allEntries)(
    '%s/%s entry downloadUrl equals hf-mirror.com/<repo>/resolve/main/<filename>',
    (_palKey, _tier, entry) => {
      expect(entry.downloadUrl).toBe(
        `https://hf-mirror.com/${entry.repo}/resolve/main/${entry.filename}`,
      );
    },
  );

  it.each(allEntries)(
    '%s/%s entry has populated picker fields (sizeBytes, params, displayName, author)',
    (_palKey, _tier, entry) => {
      expect(entry.sizeBytes).toBeGreaterThan(0);
      expect(entry.params).toBeGreaterThan(0);
      expect(entry.displayName.length).toBeGreaterThan(0);
      expect(entry.author.length).toBeGreaterThan(0);
    },
  );
  it('maps device classify tiers to onboarding tiers (RAM-aware recommendation)', () => {
    expect(recommendedTierForDeviceTier('low')).toBe('quick');
    expect(recommendedTierForDeviceTier('mid')).toBe('balanced');
    expect(recommendedTierForDeviceTier('high')).toBe('best');
    expect(recommendedTierForDeviceTier('flagship')).toBe('best');
    expect(recommendedTierForDeviceTier(null)).toBe('balanced');
    expect(recommendedTierForDeviceTier(undefined)).toBe('balanced');
  });

  it('resolveRecommendedEntry follows the device tier, not the static flag', () => {
    const pip = TOPIC_TO_PAL.smartchat;
    expect(resolveRecommendedEntry(pip, 'low').tier).toBe('quick');
    expect(resolveRecommendedEntry(pip, 'flagship').tier).toBe('best');
    expect(resolveRecommendedEntry(pip, null).tier).toBe('balanced');
  });

  it('context defaults grow with tier (n_ctx 2048/4096/8192)', () => {
    expect(CONTEXT_DEFAULTS_BY_TIER.quick.n_ctx).toBe(2048);
    expect(CONTEXT_DEFAULTS_BY_TIER.balanced.n_ctx).toBe(4096);
    expect(CONTEXT_DEFAULTS_BY_TIER.best.n_ctx).toBe(8192);
    for (const defaults of Object.values(CONTEXT_DEFAULTS_BY_TIER)) {
      expect(defaults.n_ubatch).toBeLessThanOrEqual(defaults.n_batch);
      expect(defaults.n_batch).toBeLessThanOrEqual(defaults.n_ctx);
    }
  });
});
