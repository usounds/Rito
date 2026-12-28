import { beforeEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { readLegalDocument } from '../legalDocument';

const read = vi.hoisted(() => vi.fn());
vi.mock('node:fs', () => ({ readFileSync: read }));

beforeEach(() => { read.mockReset().mockReturnValue('document'); });

describe('legal document loading', () => {
    it.each(['tos', 'privacy'] as const)('selects only the supported documents for %s', document => {
        expect(readLegalDocument(document, 'ja')).toBe('document');
        expect(read).toHaveBeenLastCalledWith(path.join(process.cwd(), 'app', '[locale]', document, 'ja.md'), 'utf-8');
        expect(readLegalDocument(document, '../../secret')).toBe('document');
        expect(read).toHaveBeenLastCalledWith(path.join(process.cwd(), 'app', '[locale]', document, 'en.md'), 'utf-8');
    });

    it('falls back to the English document when the Japanese document is missing', () => {
        read.mockImplementationOnce(() => { throw new Error('missing'); });
        expect(readLegalDocument('tos', 'ja')).toBe('document');
        expect(read).toHaveBeenLastCalledWith(path.join(process.cwd(), 'app', '[locale]', 'tos', 'en.md'), 'utf-8');
    });
});
