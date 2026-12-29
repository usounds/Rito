import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/test-utils';

vi.mock('@mantine/core', async () => {
    const actual = await vi.importActual<typeof import('@mantine/core')>('@mantine/core');
    return {
        ...actual,
        Transition: ({ mounted, children }: { mounted: boolean; children: (styles: Record<string, unknown>) => React.ReactNode }) =>
            mounted ? <>{children({})}</> : null,
    };
});

import { CookieConsent } from '../CookieConsent';

beforeEach(() => {
    vi.useFakeTimers();
    document.cookie = 'cookie-consent=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
});

afterEach(() => {
    vi.useRealTimers();
    delete (window as Window & { gtag?: unknown }).gtag;
    vi.restoreAllMocks();
});

describe('CookieConsent', () => {
    it('shows banner after delay when consent cookie is absent and updates gtag on accept/decline', () => {
        const gtag = vi.fn();
        (window as Window & { gtag?: typeof gtag }).gtag = gtag;

        render(<CookieConsent locale="ja" />);
        expect(screen.queryByRole('button', { name: 'accept' })).not.toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(1500);
        });
        expect(screen.getByRole('button', { name: 'accept' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'readMore' })).toHaveAttribute('href', '/ja/privacy');

        fireEvent.click(screen.getByRole('button', { name: 'accept' }));
        expect(gtag).toHaveBeenCalledWith('consent', 'update', {
            analytics_storage: 'granted',
            ad_storage: 'granted',
            ad_user_data: 'granted',
            ad_personalization: 'granted',
        });
    });

    it('supports declining without gtag present', () => {
        render(<CookieConsent locale="en" />);
        act(() => {
            vi.advanceTimersByTime(1500);
        });
        expect(screen.getByRole('link', { name: 'readMore' })).toHaveAttribute('href', '/en/privacy');
        fireEvent.click(screen.getByRole('button', { name: 'decline' }));
        expect(screen.queryByRole('button', { name: 'decline' })).not.toBeInTheDocument();
    });

    it('does not show banner when cookie-consent cookie already exists', () => {
        Object.defineProperty(document, 'cookie', {
            configurable: true,
            get: () => 'cookie-consent=granted',
            set: () => {},
        });
        render(<CookieConsent locale="ja" />);
        act(() => {
            vi.advanceTimersByTime(1500);
        });
        expect(screen.queryByRole('button', { name: 'accept' })).not.toBeInTheDocument();
    });
});
