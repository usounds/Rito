import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test-utils';
import messages from '@/messages/ja.json';
import Header from '../header/Header';

vi.mock('next-intl', () => ({
    useLocale: () => 'ja',
    useMessages: () => messages,
}));
vi.mock('@/components/header/LoginButtonOrUser', () => ({
    LoginButtonOrUser: ({ closeDrawer }: { closeDrawer?: () => void }) => (
        <button onClick={closeDrawer}>LoginMock</button>
    ),
}));
vi.mock('@/components/LanguageToggle', () => ({ default: () => <button>LangMock</button> }));
vi.mock('@/components/SwitchColorMode', () => ({ SwitchColorMode: () => <button>ColorMock</button> }));

describe('Header', () => {
    it('renders desktop navigation links and opens/closes mobile drawer', async () => {
        render(<Header />);
        expect(screen.getByRole('link', { name: messages.title })).toHaveAttribute('href', '/ja');
        expect(screen.getByRole('link', { name: messages.header.bookmark })).toHaveAttribute('href', '/ja/my/bookmark');
        expect(screen.getByRole('link', { name: messages.header.myapps })).toHaveAttribute('href', '/ja/my/app');
        expect(screen.getByRole('link', { name: messages.header.browse })).toHaveAttribute('href', '/ja/bookmark/search');
        expect(screen.getByRole('link', { name: messages.header.about })).toHaveAttribute('href', '/ja/about');

        const burger = document.querySelector(`button[aria-label="${messages.header.navigation}"]`);
        expect(burger).not.toBeNull();
        fireEvent.click(burger!);
        const drawerLinks = await screen.findAllByRole('link', { name: messages.header.about, hidden: true });
        fireEvent.click(drawerLinks[drawerLinks.length - 1]);
    });
});
