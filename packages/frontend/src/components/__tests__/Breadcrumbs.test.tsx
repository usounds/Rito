import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@/test-utils';
import Breadcrumbs from '../Breadcrumbs';

vi.mock('@/i18n/routing', () => ({
    Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
        <a href={href} {...rest}>{children}</a>
    ),
}));

describe('Breadcrumbs', () => {
    it('renders Home crumb plus linked, relative, absolute, and plain text items with JSON-LD', () => {
        const { container } = render(
            <Breadcrumbs
                items={[
                    { label: 'Bookmarks', href: 'bookmark/search' },
                    { label: 'External', href: 'https://example.com/page' },
                    { label: 'Current' },
                ]}
            />
        );

        expect(screen.getByRole('link', { name: 'header.home' })).toHaveAttribute('href', '/');
        expect(screen.getByRole('link', { name: 'Bookmarks' })).toHaveAttribute('href', 'bookmark/search');
        expect(screen.getByRole('link', { name: 'External' })).toHaveAttribute('href', 'https://example.com/page');
        expect(screen.getByText('Current')).toBeInTheDocument();

        const script = container.querySelector('script[type="application/ld+json"]');
        expect(script).not.toBeNull();
        const jsonLd = JSON.parse(script!.textContent || '{}');
        expect(jsonLd.itemListElement[0].item).toBe('https://rito.blue/ja');
        expect(jsonLd.itemListElement[1].item).toBe('https://rito.blue/ja/bookmark/search');
        expect(jsonLd.itemListElement[2].item).toBe('https://example.com/page');
        expect(jsonLd.itemListElement[3].item).toBeUndefined();
    });
});
