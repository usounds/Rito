import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test-utils';
import messages from '@/messages/ja.json';

const postMock = vi.hoisted(() => vi.fn());
const notifyShowMock = vi.hoisted(() => vi.fn());
const xrpcState = vi.hoisted(() => ({
    thisClient: { post: postMock } as { post: typeof postMock } | null,
    activeDid: 'did:plc:alice',
}));

vi.mock('next-intl', () => ({
    useMessages: () => messages,
}));
vi.mock('@mantine/notifications', () => ({
    notifications: { show: notifyShowMock },
}));
vi.mock('@/state/XrpcAgent', () => ({
    useXrpcAgentStore: (selector: (s: typeof xrpcState) => unknown) => selector(xrpcState),
}));

import { RegistSchema } from '../RegistSchema';

const fetchMock = vi.mocked(fetch);

beforeEach(() => {
    postMock.mockReset();
    notifyShowMock.mockReset();
    fetchMock.mockReset();
    xrpcState.thisClient = { post: postMock };
    xrpcState.activeDid = 'did:plc:alice';
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('RegistSchema', () => {
    it('validates schema requirement and creates a new schema record', async () => {
        const onClose = vi.fn();
        render(<RegistSchema nsid="com.example.post" isCreate={true} domain="example.com" onClose={onClose} />);

        // Missing did/rkey shows validation error
        fireEvent.click(screen.getByRole('button', { name: messages.editschema.button.regist }));
        expect(await screen.findByText(messages.editschema.error.schemaRequired)).toBeInTheDocument();
        expect(postMock).not.toHaveBeenCalled();

        // Fill valid schema and submit
        const schemaInput = screen.getByLabelText(messages.editschema.field.schema.title);
        fireEvent.change(schemaInput, { target: { value: 'https://example.com/{did}/{rkey}' } });
        postMock.mockResolvedValueOnce({ ok: true });
        fireEvent.click(screen.getByRole('button', { name: messages.editschema.button.regist }));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(postMock).toHaveBeenCalledWith('com.atproto.repo.applyWrites', expect.objectContaining({
            input: expect.objectContaining({
                writes: [expect.objectContaining({ $type: 'com.atproto.repo.applyWrites#create' })],
            }),
        }));
    });

    it('toggles missing.schema switch, updates existing schema, and handles delete + errors', async () => {
        const onClose = vi.fn();
        render(
            <RegistSchema
                nsid="com.example.post"
                isCreate={false}
                schema="https://example.com/{did}/{rkey}"
                domain="example.com"
                onClose={onClose}
            />
        );

        const nsidInput = screen.getByLabelText(messages.editschema.field.nsid.title);
        fireEvent.change(nsidInput, { target: { value: 'com.example.updated' } });

        // Toggle invalid/missing switch on and off
        const invalidSwitch = screen.getByLabelText(messages.editschema.field.invalid.title);
        fireEvent.click(invalidSwitch);
        expect(screen.queryByLabelText(messages.editschema.field.schema.title)).not.toBeInTheDocument();

        // Update failure notification
        postMock.mockRejectedValueOnce(new Error('boom'));
        fireEvent.click(screen.getByRole('button', { name: messages.editschema.button.regist }));
        await waitFor(() => expect(notifyShowMock).toHaveBeenCalledWith(expect.objectContaining({ color: 'red' })));

        // Toggle back off
        fireEvent.click(invalidSwitch);
        expect(screen.getByLabelText(messages.editschema.field.schema.title)).toHaveValue('https://example.com/');

        // Delete success
        fetchMock.mockResolvedValueOnce(Response.json({ csrfToken: 'c1' }));
        postMock.mockResolvedValueOnce({ ok: true });
        fireEvent.click(screen.getByRole('button', { name: messages.editschema.button.delete }));
        await waitFor(() => expect(onClose).toHaveBeenCalled());

        // Delete error
        fetchMock.mockRejectedValueOnce(new Error('csrf fail'));
        fireEvent.click(screen.getByRole('button', { name: messages.editschema.button.delete }));
        await waitFor(() => expect(notifyShowMock).toHaveBeenCalledTimes(3));
    });

    it('returns early when thisClient is null', () => {
        xrpcState.thisClient = null;
        render(<RegistSchema nsid="com.example.post" isCreate={true} domain="example.com" onClose={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: messages.editschema.button.regist }));
        expect(postMock).not.toHaveBeenCalled();
    });
});
