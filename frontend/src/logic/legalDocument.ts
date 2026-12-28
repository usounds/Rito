import { readFileSync } from 'node:fs';
import path from 'node:path';

export function readLegalDocument(document: 'tos' | 'privacy', locale: string): string {
    const readers = {
        tos: {
            ja: () => readFileSync(path.join(process.cwd(), 'app', '[locale]', 'tos', 'ja.md'), 'utf-8'),
            en: () => readFileSync(path.join(process.cwd(), 'app', '[locale]', 'tos', 'en.md'), 'utf-8'),
        },
        privacy: {
            ja: () => readFileSync(path.join(process.cwd(), 'app', '[locale]', 'privacy', 'ja.md'), 'utf-8'),
            en: () => readFileSync(path.join(process.cwd(), 'app', '[locale]', 'privacy', 'en.md'), 'utf-8'),
        },
    }[document];

    try {
        return locale === 'ja' ? readers.ja() : readers.en();
    } catch {
        return readers.en();
    }
}
