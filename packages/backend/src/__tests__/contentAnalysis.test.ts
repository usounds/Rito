import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ moderation: vi.fn(), completion: vi.fn(), error: vi.fn() }));
vi.mock('openai', () => ({ default: class {
    moderations = { create: mocks.moderation };
    chat = { completions: { create: mocks.completion } };
} }));
vi.mock('../logger.js', () => ({ default: { error: mocks.error } }));
import { checkModeration, classifyCategory } from '../services/contentAnalysis.js';

beforeEach(() => vi.resetAllMocks());

describe('content analysis', () => {
    it('deduplicates flagged categories across moderation results', async () => {
        mocks.moderation.mockResolvedValue({ results: [{ categories: { violence: true, hate: false } }, { categories: { violence: true, hate: true } }] });
        expect(await checkModeration(['first', 'second'])).toEqual(['violence', 'hate']);
        expect(mocks.moderation).toHaveBeenCalledWith({ model: 'omni-moderation-latest', input: ['first', 'second'] });
    });
    it('propagates moderation failure', async () => {
        mocks.moderation.mockRejectedValue(new Error('unavailable'));
        await expect(checkModeration(['text'])).rejects.toThrow('unavailable');
        expect(mocks.error).toHaveBeenCalled();
    });
    it('chooses the majority category and normalizes responses', async () => {
        for (const content of [' Technology ', 'food', 'technology']) mocks.completion.mockResolvedValueOnce({ choices: [{ message: { content } }] });
        expect(await classifyCategory('title', 'description', 'comment', ['tag'])).toBe('technology');
        expect(mocks.completion).toHaveBeenCalledTimes(3);
    });
    it('defaults to general for invalid or missing categories', async () => {
        mocks.completion.mockResolvedValueOnce({ choices: [] }).mockResolvedValueOnce({ choices: [{ message: { content: 'unknown' } }] }).mockResolvedValueOnce({ choices: [{ message: { content: null } }] });
        expect(await classifyCategory('', '', '', [])).toBe('general');
    });
    it('handles single-count ties deterministically', async () => {
        for (const content of ['food', 'travel', 'photo']) mocks.completion.mockResolvedValueOnce({ choices: [{ message: { content } }] });
        expect(await classifyCategory('title', 'description', 'comment', [])).toBe('photo');
    });
    it('returns null on classification failure', async () => {
        mocks.completion.mockRejectedValue(new Error('unavailable'));
        expect(await classifyCategory('', '', '', [])).toBeNull();
    });
});
