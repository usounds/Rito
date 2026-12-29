import { describe, expect, it, vi } from 'vitest';

vi.mock('../../data/publicSuffixList.json', () => ({
    default: ['app', 'com', 'jp', 'co.jp'],
}));

import { aggregateNsids, nsidToDomain } from '../HandleNsidAggregation';

describe('HandleNsidAggregation', () => {
    describe('aggregateNsids', () => {
        it('PSLに基づいてNSIDを集約し、重複排除とソートを行う', () => {
            const result = aggregateNsids([
                'com.example.feed.post',
                'app.bsky.feed.like',
                'app.bsky.actor.profile',
                'jp.co.example.bookmark',
                'blue.rito.feed.bookmark',
                'single',
            ]);

            expect(result).toEqual([
                'app.bsky',
                'blue.rito',
                'com.example',
                'jp.co.example',
                'single',
            ]);
        });
    });

    describe('nsidToDomain', () => {
        it('NSIDのセグメントを反転してドメイン文字列を返す', () => {
            expect(nsidToDomain('app.bsky')).toBe('bsky.app');
            expect(nsidToDomain('jp.co.example')).toBe('example.co.jp');
        });
    });
});
