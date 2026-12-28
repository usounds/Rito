import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compressImage } from '../ImageCompression';

const createImageBitmapMock = vi.fn();
const drawImageMock = vi.fn();
const toBlobMock = vi.fn();
const getContextMock = vi.fn();

beforeEach(() => {
    vi.stubGlobal('createImageBitmap', createImageBitmapMock);
    createImageBitmapMock.mockReset();
    drawImageMock.mockReset();
    toBlobMock.mockReset();
    getContextMock.mockReset();

    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
        if (tag === 'canvas') {
            return {
                width: 0,
                height: 0,
                getContext: getContextMock,
                toBlob: toBlobMock,
            } as unknown as HTMLCanvasElement;
        }
        return document.createElement(tag);
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('compressImage', () => {
    it('returns original blob when already within maxSizeBytes', async () => {
        const small = new Blob(['ok'], { type: 'image/png' });
        await expect(compressImage(small, 100)).resolves.toBe(small);
        expect(createImageBitmapMock).not.toHaveBeenCalled();
    });

    it('resizes wide images and returns first compressed blob meeting size limit', async () => {
        const big = new Blob([new Uint8Array(200)], { type: 'image/png' });
        createImageBitmapMock.mockResolvedValueOnce({ width: 2400, height: 1200 });
        getContextMock.mockReturnValueOnce({ drawImage: drawImageMock });
        const compressed = new Blob([new Uint8Array(50)], { type: 'image/jpeg' });
        toBlobMock
            .mockImplementationOnce((cb: BlobCallback) => cb(new Blob([new Uint8Array(150)])))
            .mockImplementationOnce((cb: BlobCallback) => cb(compressed));

        const result = await compressImage(big, 100, 1200);
        expect(result).toBe(compressed);
        expect(drawImageMock).toHaveBeenCalledWith(expect.anything(), 0, 0, 1200, 600);
    });

    it('falls back to quality 0.1 when loop finishes oversized, and rejects if null', async () => {
        const big = new Blob([new Uint8Array(200)], { type: 'image/png' });
        createImageBitmapMock.mockResolvedValueOnce({ width: 800, height: 600 });
        getContextMock.mockReturnValueOnce({ drawImage: drawImageMock });
        const fallback = new Blob([new Uint8Array(120)], { type: 'image/jpeg' });
        toBlobMock.mockImplementation((cb: BlobCallback, _type: string, q?: number) => {
            if (q === 0.1) cb(fallback);
            else cb(new Blob([new Uint8Array(150)]));
        });

        await expect(compressImage(big, 100, 1200)).resolves.toBe(fallback);

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        createImageBitmapMock.mockResolvedValueOnce({ width: 800, height: 600 });
        getContextMock.mockReturnValueOnce({ drawImage: drawImageMock });
        toBlobMock.mockImplementation((cb: BlobCallback) => cb(null));
        await expect(compressImage(big, 100, 1200)).rejects.toThrow('Compression failed');
        expect(errorSpy).toHaveBeenCalled();
    });

    it('throws when canvas 2d context is unavailable', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const big = new Blob([new Uint8Array(200)], { type: 'image/png' });
        createImageBitmapMock.mockResolvedValueOnce({ width: 800, height: 600 });
        getContextMock.mockReturnValueOnce(null);

        await expect(compressImage(big, 100)).rejects.toThrow('Canvas context not available');
        expect(errorSpy).toHaveBeenCalled();
    });
});
