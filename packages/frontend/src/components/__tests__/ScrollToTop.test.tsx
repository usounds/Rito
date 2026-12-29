import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test-utils';
import { ScrollToTop } from '../ScrollToTop';

const scrollToMock = vi.fn();
let scrollY = 500;

vi.mock('@mantine/hooks', async () => {
    const actual = await vi.importActual<typeof import('@mantine/hooks')>('@mantine/hooks');
    return {
        ...actual,
        useWindowScroll: () => [{ x: 0, y: scrollY }, scrollToMock],
    };
});

describe('ScrollToTop', () => {
    it('renders button when scrolled past 400 and scrolls to top on click', () => {
        scrollY = 500;
        render(<ScrollToTop />);
        fireEvent.click(screen.getByRole('button', { name: 'Scroll to top' }));
        expect(scrollToMock).toHaveBeenCalledWith({ y: 0 });
    });

    it('hides button when near top', () => {
        scrollY = 100;
        render(<ScrollToTop />);
        expect(screen.queryByRole('button', { name: 'Scroll to top' })).not.toBeInTheDocument();
    });
});
