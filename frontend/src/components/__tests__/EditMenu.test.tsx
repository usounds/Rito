import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../../test-utils';
import messages from '@/messages/ja.json';
import EditMenu from '../EditMenu';

const mocks = vi.hoisted(() => ({
    push: vi.fn(),
    publicBookmarks: [] as { uri: string; subject: string }[],
    privateBookmarks: [] as { uri: string; subject: string }[],
}));
vi.mock('next-intl', () => ({ useLocale: () => 'ja', useMessages: () => messages }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/state/MyBookmark', () => ({ useMyBookmark: (selector: (state: unknown) => unknown) => selector({ myBookmark: mocks.publicBookmarks }) }));
vi.mock('@/state/PrivateBookmark', () => ({ usePrivateBookmark: (selector: (state: unknown) => unknown) => selector({ bookmarks: mocks.privateBookmarks }) }));
vi.mock('@/components/DeleteBookmark', () => ({ DeleteBookmark: ({ aturi, onClose }: { aturi?: string; onClose: () => void }) => <button onClick={onClose}>Delete {aturi}</button> }));
vi.mock('@/components/ShareOnBluesky', () => ({ ShareOnBluesky: ({ subject, forceOriginalLink, onClose }: { subject: string; forceOriginalLink: boolean; onClose: () => void }) => <button onClick={onClose}>Share {subject} {String(forceOriginalLink)}</button> }));

const subject = 'https://example.com/article';
const uri = 'at://did:plc:alice/blue.rito.feed.bookmark/key';
const privateUri = 'at:space/did:plc:alice/blue.rito.space.bookmark/self/key';

beforeEach(() => {
    mocks.push.mockClear();
    mocks.publicBookmarks = [];
    mocks.privateBookmarks = [];
    vi.stubEnv('NEXT_PUBLIC_URL', 'https://rito.blue');
});

function openMenu() {
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
}

describe('bookmark action menu', () => {
    it('offers registration when no matching bookmark exists', async () => {
        mocks.publicBookmarks = [{ uri, subject: 'other' }];
        render(<EditMenu subject={subject} title="Article" />);
        openMenu();
        fireEvent.click(await screen.findByText(messages.detail.menu.regist.title));
        expect(mocks.push).toHaveBeenCalledWith(expect.stringContaining(`subject=${encodeURIComponent(subject)}`));
    });
    it('recognizes a public bookmark with tracking parameters and a trailing slash', async () => {
        mocks.publicBookmarks = [{ uri, subject: `${subject}/?utm_source=test` }];
        render(<EditMenu subject={subject} title="Article" />);
        openMenu();
        fireEvent.click(await screen.findByText(messages.detail.menu.edit.title));
        expect(mocks.push).toHaveBeenCalledWith(expect.stringContaining(`aturi=${encodeURIComponent(uri)}`));
        expect(mocks.push.mock.calls[0][0]).not.toContain('isPrivate=true');
        openMenu();
        fireEvent.click(await screen.findByText(messages.detail.menu.delete.title));
        fireEvent.click(await screen.findByText(`Delete ${uri}`));
    });
    it('recognizes a private bookmark and routes to private editing', async () => {
        mocks.privateBookmarks = [{ uri: privateUri, subject: 'https://other.example' }, { uri: privateUri, subject }];
        render(<EditMenu subject={subject} title="Article" isPrivate />);
        openMenu();
        fireEvent.click(await screen.findByText(messages.detail.menu.edit.title));
        expect(mocks.push).toHaveBeenCalledWith(expect.stringContaining('isPrivate=true'));
        openMenu();
        fireEvent.click(await screen.findByText(messages.detail.menu.share.title));
        fireEvent.click(await screen.findByText(`Share ${subject} true`));
    });
    it('shares public bookmarks using the Rito detail URL', async () => {
        render(<EditMenu subject={subject} title="Article" />);
        openMenu();
        fireEvent.click(await screen.findByText(messages.detail.menu.share.title));
        const expectedLabel = `Share https://rito.blue/ja/bookmark/details?uri=${encodeURIComponent(subject)} false`;
        const shareButton = await screen.findByText(expectedLabel);
        expect(shareButton).toBeInTheDocument();
        fireEvent.click(shareButton);
    });
});
