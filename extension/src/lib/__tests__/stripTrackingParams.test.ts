import { describe, expect, it } from 'vitest';
import { stripTrackingParams } from '../stripTrackingParams';

describe('stripTrackingParams', () => {
    it('removes known tracking parameters while preserving normal query parameters and hash', () => {
        const input = 'https://example.com/article?id=42&utm_source=bsky&utm_medium=social&utm_campaign=launch&gclid=123&fbclid=456&ref=top&si=abc&_hsenc=xyz&page=2#section';
        expect(stripTrackingParams(input)).toBe('https://example.com/article?id=42&page=2#section');
    });

    it('returns non-http(s) URLs untouched', () => {
        expect(stripTrackingParams('chrome://extensions/?utm_source=test')).toBe('chrome://extensions/?utm_source=test');
        expect(stripTrackingParams('about:blank')).toBe('about:blank');
        expect(stripTrackingParams('mailto:test@example.com?utm_source=a')).toBe('mailto:test@example.com?utm_source=a');
    });

    it('returns invalid URLs untouched', () => {
        expect(stripTrackingParams('not a valid url')).toBe('not a valid url');
        expect(stripTrackingParams('')).toBe('');
    });

    it('handles http URLs without tracking params', () => {
        expect(stripTrackingParams('http://example.com/path?foo=bar')).toBe('http://example.com/path?foo=bar');
    });
});
