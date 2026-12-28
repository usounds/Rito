import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@/test-utils';
import { Footer } from '../footer/Footer';

vi.mock('next-intl/server', () => ({
    getTranslations: async () => (key: string) => key,
}));

describe('Footer', () => {
    it('renders localized internal links and external social links', async () => {
        render(await Footer({ locale: 'ja' }));
        expect(screen.getByRole('link', { name: 'header.termofuse' })).toHaveAttribute('href', '/ja/tos');
        expect(screen.getByRole('link', { name: 'header.privacypolicy' })).toHaveAttribute('href', '/ja/privacy');
        expect(screen.getByRole('link', { name: 'status.title' })).toHaveAttribute('href', '/ja/status');
        expect(screen.getByRole('link', { name: 'Bluesky' })).toHaveAttribute('href', 'https://bsky.app/profile/rito.blue');
        expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/usounds/Rito');
    });
});
