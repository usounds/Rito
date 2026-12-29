import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@/test-utils';
import messages from '@/messages/ja.json';
import MyAppsPage from '../page';

const session = vi.hoisted(() => ({ activeDid: 'did:plc:alice' as string | null }));
vi.mock('@/state/XrpcAgent', () => ({ useXrpcAgentStore: () => session }));
vi.mock('next-intl', () => ({ useMessages: () => messages, useTranslations: () => (key: string) => key }));
vi.mock('@/components/header/LoginButtonOrUser', () => ({ LoginButtonOrUser: () => <button>Login</button> }));
vi.mock('@/components/Breadcrumbs', () => ({ default: () => null }));
vi.mock('@/components/bookmarkcard/Article', () => ({ Article: ({ title, url }: { title: string; url: string }) => <a href={url}>{title}</a> }));
vi.mock('@/logic/HandleNsidAggregation', () => ({ nsidToDomain: () => 'example.com' }));

const fetchMock = vi.mocked(fetch);
beforeEach(() => {
    fetchMock.mockReset();
    session.activeDid = 'did:plc:alice';
});

describe('my apps page', () => {
    it('requests login for an anonymous visitor', () => {
        session.activeDid = null;
        render(<MyAppsPage />);
        expect(screen.getByRole('button', { name: 'Login' })).toBeVisible();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('loads repository collections and renders their app bookmarks', async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ collections: ['com.example.app', 'com.example.other'] })).mockResolvedValueOnce(Response.json({ results: {
            'com.example.app': { nsid: 'com.example.app', domain: 'example.com', schema: 'https://example.com/app', ogpTitle: 'Example app', ogpDescription: 'description', tags: ['tech'], ogpImage: 'https://example.com/image', indexedAt: '2025-01-01', moderations: [] },
            'com.example.other': { nsid: 'com.example.other' },
        } }));
        render(<MyAppsPage />);
        expect(await screen.findByRole('link', { name: 'Example app' })).toHaveAttribute('href', 'https://example.com/app');
        expect(screen.getByRole('link', { name: 'com.example.other' })).toHaveAttribute('href', 'https://example.com/');
    });

    it.each([200, 401, 403])('shows an empty collection for status %s', async status => {
        fetchMock.mockResolvedValueOnce(Response.json({ collections: [] }, { status }));
        render(<MyAppsPage />);
        expect(await screen.findByText(messages.detail.inform.nobookmark)).toBeVisible();
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('shows repository and app lookup errors', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            fetchMock.mockResolvedValueOnce(new Response('offline', { status: 503 }));
            const { unmount } = render(<MyAppsPage />);
            expect(await screen.findByText(/Failed to fetch collections/)).toBeVisible();
            unmount();
            fetchMock.mockResolvedValueOnce(Response.json({ collections: ['com.example.app'] })).mockResolvedValueOnce(new Response('offline', { status: 503 }));
            render(<MyAppsPage />);
            await waitFor(() => expect(screen.getByText(/Failed to fetch app bookmarks/)).toBeVisible());
        } finally { log.mockRestore(); }
    });
});
