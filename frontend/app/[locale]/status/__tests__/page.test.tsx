import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@/test-utils';
import StatusPage from '../page';

const current = vi.hoisted(() => vi.fn());
const aggregate = vi.hoisted(() => vi.fn());
vi.mock('@/logic/HandlePrismaClient', () => ({
    prisma: { jetstreamIndex: { current } },
    models: {
        Bookmark: { aggregate, groupBy: () => ({ aggregate: async () => ['alice'] }) },
        Tag: { aggregate },
        Like: { aggregate },
    },
}));
vi.mock('next-intl/server', () => ({ setRequestLocale: vi.fn(), getTranslations: async () => (key: string) => key }));
vi.mock('@/seo/publicPages', () => ({ getBaseUrl: () => 'https://rito.blue', getDefaultOgImage: () => ({ url: 'https://rito.blue/ogp.png' }), getPublicPageAlternates: () => ({}) }));
vi.mock('@/components/Breadcrumbs', () => ({ default: () => null }));
vi.mock('@/components/stats/Stats', () => ({ Stats: ({ data }: { data: { title: string; value: string | number; diff: number }[] }) => <div>{data.map(item => <div key={item.title}>{item.title}: {item.value} ({item.diff})</div>)}</div> }));

beforeEach(() => {
    current.mockReset();
    aggregate.mockResolvedValue({ total: 3 });
});

describe('status page', () => {
    it.each([
        [null, 'status.inform.delay'],
        [{ index: String(Date.now() * 1000) }, 'status.inform.fine'],
        [{ index: String((Date.now() - 600_000) * 1000) }, 'status.inform.delay'],
    ])('displays the shared status for %j', async (record, message) => {
        current.mockResolvedValueOnce(record);
        render(await StatusPage({ params: Promise.resolve({ locale: 'ja' }) }));
        expect(screen.getByText(`status.field.server: ${message}`, { exact: false })).toBeVisible();
    });
});
