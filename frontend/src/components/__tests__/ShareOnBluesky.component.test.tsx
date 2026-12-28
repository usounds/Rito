import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '../../test-utils';
import messages from '@/messages/ja.json';
import { usePreferenceStore } from '@/state/PreferenceStore';
import { ShareOnBluesky } from '../ShareOnBluesky';
import { notifications } from '@mantine/notifications';

const mocks = vi.hoisted(() => ({ post: vi.fn(), compress: vi.fn(), connected: true }));
vi.mock('next-intl', () => ({ useMessages: () => messages }));
vi.mock('@/state/XrpcAgent', () => ({ useXrpcAgentStore: (selector: (state: unknown) => unknown) => selector({ activeDid: 'did:plc:alice', userProf: { handle: 'alice.example' }, thisClient: mocks.connected ? { post: mocks.post } : null }) }));
vi.mock('@/logic/ImageCompression', () => ({ compressImage: mocks.compress }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const subject = 'https://rito.blue/details';
const originalUrl = 'https://example.com/article';
const close = vi.fn();
const fetchMock = vi.mocked(fetch);

beforeEach(() => {
    vi.resetAllMocks();
    mocks.connected = true;
    mocks.post.mockResolvedValue({ ok: true });
    usePreferenceStore.getState().setIsUseOriginalLink(false);
    fetchMock.mockImplementation(async () => Response.json({ csrfToken: 'token' }));
});

function open(props: Partial<React.ComponentProps<typeof ShareOnBluesky>> = {}) {
    return render(<ShareOnBluesky subject={subject} title="Article" originalUrl={originalUrl} tags={['#my tag']} onClose={close} {...props} />);
}

async function submit() {
    fireEvent.click(screen.getByRole('button', { name: messages.share.button.share }));
    await waitFor(() => expect(close).toHaveBeenCalled());
}

describe('Bluesky sharing', () => {
    it('publishes the Rito link with sanitized tags and source title', async () => {
        open();
        fireEvent.change(screen.getByRole('textbox', { name: messages.share.field.comment }), { target: { value: 'My comment' } });
        await submit();
        expect(mocks.post).toHaveBeenCalledWith('com.atproto.repo.applyWrites', expect.objectContaining({ input: expect.objectContaining({ writes: [expect.objectContaining({ value: expect.objectContaining({ text: expect.stringContaining('#mytag'), embed: expect.objectContaining({ external: expect.objectContaining({ uri: subject, title: expect.stringContaining('example.com') }) }) }) })] }), headers: { 'X-CSRF-Token': 'token' } }));
        expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ color: 'teal' }));
    });
    it('uses the original URL and uploaded thumbnail when selected', async () => {
        const image = new Blob(['image'], { type: 'image/png' });
        const thumb = { $type: 'blob', ref: { $link: 'cid' }, mimeType: 'image/png', size: 5 };
        mocks.compress.mockResolvedValue(image);
        fetchMock.mockImplementation(async input => {
            if (String(input).includes('proxyImage')) return new Response(image);
            if (String(input).includes('uploadBlob')) return Response.json({ blob: thumb });
            return Response.json({ csrfToken: 'token' });
        });
        open({ image: 'https://example.com/image.png', description: 'Original description' });
        fireEvent.click(screen.getByRole('switch'));
        await submit();
        expect(mocks.compress).toHaveBeenCalled();
        expect(mocks.post.mock.calls[0][1].input.writes[0].value.embed.external).toEqual({ uri: originalUrl, title: 'Article', description: 'Original description', thumb });
    });
    it('keeps sharing when compression fails and upload is rejected', async () => {
        usePreferenceStore.getState().setIsUseOriginalLink(true);
        mocks.compress.mockRejectedValue(new Error('compression'));
        fetchMock.mockImplementation(async input => {
            if (String(input).includes('proxyImage')) return new Response(new Blob(['image']));
            if (String(input).includes('uploadBlob')) return Response.json({}, { status: 400 });
            return Response.json({ csrfToken: 'token' });
        });
        open({ image: 'https://example.com/img', title: '' });
        await submit();
        expect(mocks.post.mock.calls[0][1].input.writes[0].value.embed.external).toEqual(expect.objectContaining({ uri: originalUrl, title: 'example.com', thumb: undefined }));
    });
    it('forces the original URL for private bookmarks without a preference switch', async () => {
        open({ forceOriginalLink: true });
        expect(screen.queryByRole('switch')).not.toBeInTheDocument();
        await submit();
        expect(mocks.post.mock.calls[0][1].input.writes[0].value.embed.external.uri).toBe(originalUrl);
    });
    it.each(['rejection', 'error response'])('shows an error notification on %s', async failure => {
        if (failure === 'rejection') mocks.post.mockRejectedValue(new Error('network'));
        else mocks.post.mockResolvedValue({ ok: false });
        open({ originalUrl: undefined, tags: undefined });
        await submit();
        expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ color: 'red', message: messages.share.inform.error }));
    });
    it('does not post without a client and allows cancellation', () => {
        mocks.connected = false;
        open();
        fireEvent.click(screen.getByRole('button', { name: messages.share.button.share }));
        expect(mocks.post).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: messages.share.button.close }));
        expect(close).toHaveBeenCalled();
    });
});
