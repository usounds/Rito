import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test-utils';
import LanguageToggle from '../LanguageToggle';

const replaceMock = vi.fn();
const startMock = vi.fn();
let mockPathname = '/ja/about';

vi.mock('next/navigation', () => ({
    useRouter: () => ({ replace: replaceMock }),
    usePathname: () => mockPathname,
}));
vi.mock('nextjs-toploader', () => ({
    useTopLoader: () => ({ start: startMock }),
}));

afterEach(() => {
    replaceMock.mockReset();
    startMock.mockReset();
    window.history.replaceState({}, '', '/');
});

describe('LanguageToggle', () => {
    it('switches /ja to /en preserving query and hash', () => {
        mockPathname = '/ja/bookmark/search';
        window.history.replaceState({}, '', '/ja/bookmark/search?tag=tech#top');
        render(<LanguageToggle />);
        fireEvent.click(screen.getByRole('button', { name: 'Toggle language' }));
        expect(startMock).toHaveBeenCalled();
        expect(replaceMock).toHaveBeenCalledWith('/en/bookmark/search?tag=tech#top');
    });

    it('switches /en to /ja', () => {
        mockPathname = '/en/about';
        render(<LanguageToggle />);
        fireEvent.click(screen.getByRole('button', { name: 'Toggle language' }));
        expect(replaceMock).toHaveBeenCalledWith('/ja/about');
    });
});
