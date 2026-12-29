import { describe, expect, it } from 'vitest';
import { getJetstreamStatus } from '../jetstreamStatus';

const now = Date.UTC(2025, 0, 1, 12);

describe('Jetstream status', () => {
    it('reports missing records as delayed without an elapsed time', () => {
        expect(getJetstreamStatus(undefined, now)).toEqual({ delayed: true, diffMinutes: 0 });
    });

    it.each([
        String(now * 1000),
        `seq:${now * 1000}`,
        `seq:${now}`,
        '24664288881',
        'seq:invalid',
        'seq:invalid-date',
        `seq:${(now + 60000) * 1000}`,
        `seq:${(now - 300000) * 1000}`,
    ])('reports no delay for %s', index => {
        expect(getJetstreamStatus(index, now)).toEqual({ delayed: false, diffMinutes: 0 });
    });

    it.each([String((now - 600000) * 1000), `seq:${now - 600000}`, 'seq:2025-01-01'])('reports a delay for %s', index => {
        expect(getJetstreamStatus(index, now).delayed).toBe(true);
        expect(getJetstreamStatus(index, now).diffMinutes).toBeGreaterThanOrEqual(10);
    });
});
