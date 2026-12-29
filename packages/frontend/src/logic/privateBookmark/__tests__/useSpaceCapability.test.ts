import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { usePrivateBookmark } from '@/state/PrivateBookmark';
import { useSpaceCapability } from '../useSpaceCapability';
import type { SpaceCapabilityResult } from '../types';

const check = vi.hoisted(() => vi.fn());
vi.mock('../pdsClient', () => ({ checkSpaceCapability: check }));

beforeEach(() => {
    check.mockReset();
    usePrivateBookmark.getState().reset();
});

describe('useSpaceCapability', () => {
    it('checks the signed-in user and stores the result', async () => {
        check.mockResolvedValue({ status: 'ready', message: 'verified' });
        const { result } = renderHook(() => useSpaceCapability('did:plc:alice'));
        await waitFor(() => expect(result.current).toBe('ready'));
        expect(check).toHaveBeenCalledExactlyOnceWith('did:plc:alice');
        expect(usePrivateBookmark.getState().statusMessage).toBe('verified');
    });

    it('skips anonymous users and completed checks', () => {
        const { rerender } = renderHook(({ did }) => useSpaceCapability(did), { initialProps: { did: null as string | null } });
        act(() => usePrivateBookmark.getState().setCapabilityStatus('ready'));
        rerender({ did: 'did:plc:alice' });
        expect(check).not.toHaveBeenCalled();
    });

    it('reports unsupported when capability detection rejects', async () => {
        check.mockRejectedValue(new Error('unavailable'));
        const { result } = renderHook(() => useSpaceCapability('did:plc:alice'));
        await waitFor(() => expect(result.current).toBe('unsupported'));
    });

    it('ignores the previous account result after an account switch', async () => {
        let resolveOld!: (result: SpaceCapabilityResult) => void;
        check.mockReturnValueOnce(new Promise<SpaceCapabilityResult>(resolve => { resolveOld = resolve; }));
        check.mockResolvedValueOnce({ status: 'needs_auth' });
        const { result, rerender } = renderHook(({ did }) => useSpaceCapability(did), { initialProps: { did: 'did:plc:alice' } });
        await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
        rerender({ did: 'did:plc:bob' });
        await waitFor(() => expect(result.current).toBe('needs_auth'));
        await act(async () => resolveOld({ status: 'ready' }));
        expect(result.current).toBe('needs_auth');
    });
});
