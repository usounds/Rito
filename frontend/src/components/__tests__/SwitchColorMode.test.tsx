import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/test-utils';
import { SwitchColorMode } from '../SwitchColorMode';

const setColorSchemeMock = vi.fn();
let mockScheme: 'light' | 'dark' = 'light';

vi.mock('@mantine/core', async () => {
    const actual = await vi.importActual<typeof import('@mantine/core')>('@mantine/core');
    return {
        ...actual,
        useMantineColorScheme: () => ({ setColorScheme: setColorSchemeMock }),
        useComputedColorScheme: () => mockScheme,
    };
});

afterEach(() => {
    vi.useRealTimers();
    setColorSchemeMock.mockReset();
    mockScheme = 'light';
});

describe('SwitchColorMode', () => {
    it('renders placeholder before mount and toggles light/dark after mount', () => {
        vi.useFakeTimers();
        const { unmount } = render(<SwitchColorMode />);
        expect(screen.getByRole('button', { name: 'Toggle color scheme' })).toBeInTheDocument();

        act(() => {
            vi.runAllTimers();
        });
        fireEvent.click(screen.getByRole('button', { name: 'Toggle color scheme' }));
        expect(setColorSchemeMock).toHaveBeenCalledWith('dark');
        unmount();

        mockScheme = 'dark';
        render(<SwitchColorMode />);
        act(() => {
            vi.runAllTimers();
        });
        fireEvent.click(screen.getByRole('button', { name: 'Toggle color scheme' }));
        expect(setColorSchemeMock).toHaveBeenCalledWith('light');
    });
});
