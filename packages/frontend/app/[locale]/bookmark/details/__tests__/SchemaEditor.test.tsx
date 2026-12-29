import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test-utils';
import messages from '@/messages/ja.json';

const prefState = vi.hoisted(() => ({
    isDeveloper: true,
    setIsDeveloper: vi.fn(),
}));
const xrpcState = vi.hoisted(() => ({
    activeDid: 'did:plc:alice',
}));

vi.mock('next-intl', () => ({
    useMessages: () => messages,
}));
vi.mock('@/state/XrpcAgent', () => ({
    useXrpcAgentStore: (selector: (s: typeof xrpcState) => unknown) => selector(xrpcState),
}));
vi.mock('@/state/PreferenceStore', () => ({
    usePreferenceStore: (selector: (s: typeof prefState) => unknown) => selector(prefState),
}));
vi.mock('../RegistSchema', () => ({
    RegistSchema: ({ nsid, isCreate }: { nsid: string; isCreate: boolean }) => (
        <div data-testid="regist-modal">{nsid}:{isCreate ? 'create' : 'update'}</div>
    ),
}));

import { SchemaEditor } from '../SchemaEditor';

const fetchMock = vi.mocked(fetch);

beforeEach(() => {
    fetchMock.mockReset();
    prefState.isDeveloper = true;
    prefState.setIsDeveloper.mockReset();
    xrpcState.activeDid = 'did:plc:alice';
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('SchemaEditor', () => {
    it('shows error state when UFO API fails and empty state when no matches', async () => {
        fetchMock.mockResolvedValueOnce(new Response('err', { status: 500 }));
        const { unmount } = render(<SchemaEditor nsid="com.example" domain="example.com" />);
        expect(await screen.findByText(/Error: Failed to fetch UFO data/)).toBeInTheDocument();
        unmount();

        fetchMock
            .mockResolvedValueOnce(Response.json({ matches: [] }))
            .mockResolvedValueOnce(Response.json([]));
        render(<SchemaEditor nsid="com.example" domain="example.com" />);
        expect(await screen.findByText(messages.editschema.inform.nolexicon)).toBeInTheDocument();
    });

    it('merges owner, majority others, and empty resolvers and opens modal with correct isCreate', async () => {
        fetchMock
            .mockResolvedValueOnce(Response.json({
                matches: [
                    { nsid: 'com.example.owner', creates: 1, updates: 0, deletes: 0, dids_estimate: 1 },
                    { nsid: 'com.example.other', creates: 1, updates: 0, deletes: 0, dids_estimate: 1 },
                    { nsid: 'com.example.none', creates: 1, updates: 0, deletes: 0, dids_estimate: 1 },
                ],
            }))
            .mockResolvedValueOnce(Response.json([
                { nsid: 'com.example.owner', did: 'did:plc:alice', schema: 'https://owner.example/{did}/{rkey}', verified: true },
                { nsid: 'com.example.other', did: 'did:plc:bob', schema: 'https://a.example/{did}/{rkey}', verified: false },
                { nsid: 'com.example.other', did: 'did:plc:carol', schema: 'https://b.example/{did}/{rkey}', verified: false },
                { nsid: 'com.example.other', did: 'did:plc:dave', schema: 'https://b.example/{did}/{rkey}', verified: false },
            ]));

        render(<SchemaEditor nsid="com.example" domain="example.com" />);
        expect(await screen.findByText('com.example.owner')).toBeInTheDocument();
        expect(screen.getByText('Owner')).toBeInTheDocument();
        expect(screen.getByText('https://b.example/{did}/{rkey}')).toBeInTheDocument();
        expect(screen.getByText('2')).toBeInTheDocument();

        const buttons = screen.getAllByRole('button', { name: messages.editschema.button.regist });
        // owner (activeDid matches) -> update
        fireEvent.click(buttons[0]);
        expect(await screen.findByTestId('regist-modal')).toHaveTextContent('com.example.owner:update');

        // none -> create
        fireEvent.click(buttons[2]);
        await waitFor(() => expect(screen.getByTestId('regist-modal')).toHaveTextContent('com.example.none:create'));

        // Toggle developer switch
        fireEvent.click(screen.getByLabelText(messages.detail.field.developer.title));
        expect(prefState.setIsDeveloper).toHaveBeenCalledWith(false);
    });
});
