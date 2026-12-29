import { describe, expect, it } from 'vitest';
import { render, screen } from '@/test-utils';
import { Stats } from '../stats/Stats';

describe('Stats', () => {
    it('renders stats with positive diff, negative diff, and without diff', () => {
        render(
            <Stats
                data={[
                    { title: 'Bookmarks', icon: 'bookmark', value: 120, diff: 12 },
                    { title: 'Tags', icon: 'tag', value: 45, diff: -3 },
                    { title: 'Server', icon: 'server', value: 'OK' },
                    { title: 'Likes', icon: 'like', value: 88 },
                ]}
            />
        );

        expect(screen.getByText('Bookmarks')).toBeInTheDocument();
        expect(screen.getByText('120')).toBeInTheDocument();
        expect(screen.getByText('12')).toBeInTheDocument();
        expect(screen.getByText('-3')).toBeInTheDocument();
        expect(screen.getByText('OK')).toBeInTheDocument();
        expect(screen.getByText('88')).toBeInTheDocument();
    });
});
