import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test-utils';
import DiscoverTabs from '../DiscoverTabs';

const pushMock = vi.hoisted(() => vi.fn());
let currentSearch = 'category=technology';

vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: pushMock }),
    usePathname: () => '/ja/bookmark/discover',
    useSearchParams: () => new URLSearchParams(currentSearch),
}));
vi.mock('next-intl', () => ({
    useTranslations: () => (key: string) => key,
}));

beforeEach(() => {
    pushMock.mockReset();
    currentSearch = 'category=technology';
    HTMLElement.prototype.scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollBy = vi.fn();
});

describe('DiscoverTabs', () => {
    it('pushes selected category and deletes category param for discover', () => {
        render(<DiscoverTabs activeTab="technology" />);

        fireEvent.click(screen.getByRole('button', { name: 'category.food' }));
        expect(pushMock).toHaveBeenCalledWith('/ja/bookmark/discover?category=food');

        fireEvent.click(screen.getByRole('button', { name: 'category.discover' }));
        expect(pushMock).toHaveBeenCalledWith('/ja/bookmark/discover?');
    });

    it('scrolls left and right when arrow buttons are clicked', () => {
        render(<DiscoverTabs activeTab="discover" />);
        fireEvent.click(screen.getByRole('button', { name: 'Scroll left' }));
        fireEvent.click(screen.getByRole('button', { name: 'Scroll right' }));
        expect(HTMLElement.prototype.scrollBy).toHaveBeenCalledWith({ left: -240, behavior: 'smooth' });
        expect(HTMLElement.prototype.scrollBy).toHaveBeenCalledWith({ left: 240, behavior: 'smooth' });
    });
});
