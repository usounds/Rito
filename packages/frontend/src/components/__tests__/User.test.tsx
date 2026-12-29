import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '../../test-utils';
import User from '../user/User';

const publicAgent = vi.hoisted(() => ({ get: vi.fn() }));
const get = publicAgent.get;
vi.mock('@/state/XrpcAgent', () => ({ useXrpcAgentStore: (selector: (state: unknown) => unknown) => selector({ publicAgent }) }));

beforeEach(() => { get.mockReset(); });

describe('user profile link', () => {
    it.each([{ displayName: 'Alice', avatar: 'https://example.com/avatar' }, {}])('loads a profile and falls back to its handle %#', async extra => {
        get.mockResolvedValue({ ok: true, data: { handle: 'alice.example', ...extra } });
        render(<User did="did:plc:alice" />);
        expect(await screen.findByText('@alice.example')).toBeVisible();
        expect(screen.getByText(extra.displayName || 'alice.example')).toBeVisible();
        expect(screen.getByRole('link')).toHaveAttribute('href', 'https://bsky.app/profile/did:plc:alice');
    });
    it('handles profile lookup failure', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            get.mockRejectedValue(new Error('offline'));
            render(<User did="did:plc:alice" />);
            await waitFor(() => expect(log).toHaveBeenCalled());
            expect(screen.getByText('@Loading...')).toBeVisible();
        } finally { log.mockRestore(); }
    });
});
