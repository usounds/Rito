// frontend/app/[locale]/status/page.tsx
import { getJetstreamStatus } from '@/logic/jetstreamStatus';
import Breadcrumbs from "@/components/Breadcrumbs";
import { Stats } from '@/components/stats/Stats';
import { prisma, models } from '@/logic/HandlePrismaClient';
import { Alert, Container } from '@mantine/core';
import { Info } from 'lucide-react';
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { getBaseUrl, getDefaultOgImage, getPublicPageAlternates } from "@/seo/publicPages";

export const dynamic = 'force-dynamic';

type StatusProps = {
    params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: StatusProps): Promise<Metadata> {
    const { locale } = await params;
    const t = await getTranslations({ locale });
    const baseUrl = getBaseUrl();
    const ogImage = getDefaultOgImage(baseUrl);
    const title = `${t('status.title')} | ${t('title')}`;
    const description = t("description");

    return {
        title,
        description,
        alternates: getPublicPageAlternates(locale, '/status'),
        openGraph: {
            title,
            description,
            url: `${baseUrl}/${locale}/status`,
            images: [{ ...ogImage, alt: title }],
            type: 'website',
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            images: [ogImage.url],
        },
    };
}

export default async function StatusPage({ params }: StatusProps) {
    const { locale } = await params;
    // 静的生成のために locale を設定
    setRequestLocale(locale);
    const t = await getTranslations({ locale });

    const baseUrl = getBaseUrl();
    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        "name": t('status.title'),
        "description": t("description"),
        "url": `${baseUrl}/${locale}/status`,
        "inLanguage": locale,
    };

    const { total: bookmarks } = await models.Bookmark.aggregate(a => ({ total: a.count() }));
    const { total: tags } = await models.Tag.aggregate(a => ({ total: a.count() }));
    const uniqueDids = await models.Bookmark.groupBy('did').aggregate(a => ({ total: a.count() }));
    const { total: like } = await models.Like.aggregate(a => ({ total: a.count() }));

    const record = await prisma.jetstreamIndex.current();

    const { delayed, diffMinutes } = getJetstreamStatus(record?.index);
    const comment = t(delayed ? 'status.inform.delay' : 'status.inform.fine');

    return (
        <Container size="md" mx="auto" >
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            <Breadcrumbs items={[{ label: t('status.title') }]} />
            <Stats
                data={[
                    { title: t('status.field.bookmark'), icon: 'bookmark', value: bookmarks, diff: 0 },
                    { title: t('status.field.tag'), icon: 'tag', value: tags, diff: 0 },
                    { title: t('status.field.user'), icon: 'user', value: uniqueDids.length, diff: 0 },
                    { title: t('status.field.like'), icon: 'like', value: like, diff: 0 },
                    { title: t('status.field.server'), icon: 'server', value: comment, diff: diffMinutes * -1 || 0 },
                ]}
            />
            <Alert my="sm" variant="light" color="blue" title={t('inform.1minutes')} icon={<Info size={18} />} />
        </Container>
    );
}
