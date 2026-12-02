import { describe, expect, it } from 'vitest';
import {
  computeProSubscriptionBadgeInfo,
  type UserSubscriptionInfo,
} from '@/services/monetization/monetizationService';

const DAY_MS = 86_400_000;
const BASE_NOW = new Date('2026-12-02T08:00:00.000Z').getTime();

function makeSub(overrides: Partial<UserSubscriptionInfo> = {}): UserSubscriptionInfo {
  return {
    tierId: 'pro_monthly',
    tierName: 'Pro Bulanan',
    status: 'active',
    startsAt: new Date(BASE_NOW - 10 * DAY_MS).toISOString(),
    expiresAt: new Date(BASE_NOW + 20 * DAY_MS).toISOString(),
    updatedAt: new Date(BASE_NOW - 10 * DAY_MS).toISOString(),
    ...overrides,
  };
}

describe('computeProSubscriptionBadgeInfo', () => {
  it('returns no Pro badge and no renewal CTA for Free users', () => {
    const info = computeProSubscriptionBadgeInfo(
      makeSub({ tierId: 'free', tierName: 'Free', expiresAt: null }),
      false,
      BASE_NOW
    );
    expect(info.hasProBadge).toBe(false);
    expect(info.canRenewNow).toBe(false);
    expect(info.remainingLabel).toBe('');
  });

  it('shows remaining days without renewal CTA when Pro user has 25 days left', () => {
    const info = computeProSubscriptionBadgeInfo(
      makeSub({ expiresAt: new Date(BASE_NOW + 25 * DAY_MS).toISOString() }),
      true,
      BASE_NOW
    );
    expect(info.hasProBadge).toBe(true);
    expect(info.isLifetime).toBe(false);
    expect(info.remainingDays).toBe(25);
    expect(info.remainingLabel).toBe('Sisa 25 hari');
    expect(info.canRenewNow).toBe(false);
    expect(info.expiresDateLabel).toBeTruthy();
  });

  it('enables renewal CTA when timed Pro user has strictly < 5 days left (4.4 days)', () => {
    const info = computeProSubscriptionBadgeInfo(
      makeSub({ expiresAt: new Date(BASE_NOW + 4.4 * DAY_MS).toISOString() }),
      true,
      BASE_NOW
    );
    expect(info.hasProBadge).toBe(true);
    expect(info.remainingDays).toBe(4);
    expect(info.remainingLabel).toBe('Sisa 4 hari lagi');
    expect(info.canRenewNow).toBe(true);
  });

  it('shows remaining hours and enables renewal CTA when Pro user has 10 hours left', () => {
    const info = computeProSubscriptionBadgeInfo(
      makeSub({ expiresAt: new Date(BASE_NOW + 10 * 3_600_000).toISOString() }),
      true,
      BASE_NOW
    );
    expect(info.hasProBadge).toBe(true);
    expect(info.remainingDays).toBe(0);
    expect(info.remainingLabel).toBe('Sisa 10 jam lagi');
    expect(info.canRenewNow).toBe(true);
  });

  it('shows Aktif Selamanya and disables renewal CTA for Lifetime Pro user', () => {
    const info = computeProSubscriptionBadgeInfo(
      makeSub({ tierId: 'pro_lifetime', tierName: 'Pro Lifetime', expiresAt: null }),
      true,
      BASE_NOW
    );
    expect(info.hasProBadge).toBe(true);
    expect(info.isLifetime).toBe(true);
    expect(info.remainingDays).toBeNull();
    expect(info.remainingLabel).toBe('Aktif Selamanya');
    expect(info.canRenewNow).toBe(false);
  });

  it('disables Pro badge when subscription expiresAt is in the past', () => {
    const info = computeProSubscriptionBadgeInfo(
      makeSub({ expiresAt: new Date(BASE_NOW - 1000).toISOString() }),
      true,
      BASE_NOW
    );
    expect(info.hasProBadge).toBe(false);
    expect(info.canRenewNow).toBe(false);
  });
});
