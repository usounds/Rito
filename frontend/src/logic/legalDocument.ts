import { readFileSync } from 'node:fs';
import path from 'node:path';

export function readLegalDocument(document: 'tos' | 'privacy', locale: string): string {
    const paths = {
        tos: {
            ja: path.join(process.cwd(), 'app', '[locale]', 'tos', 'ja.md'),
            en: path.join(process.cwd(), 'app', '[locale]', 'tos', 'en.md'),
        },
        privacy: {
            ja: path.join(process.cwd(), 'app', '[locale]', 'privacy', 'ja.md'),
            en: path.join(process.cwd(), 'app', '[locale]', 'privacy', 'en.md'),
        },
    }[document];

    try {
        return readFileSync(locale === 'ja' ? paths.ja : paths.en, 'utf-8');
    } catch {
        return readFileSync(paths.en, 'utf-8');
    }
}
