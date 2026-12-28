import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
    test: {
        environment: 'jsdom',
        globals: true,
        include: ['src/**/__tests__/**/*.test.ts'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'json', 'html'],
            include: ['src/**/*.ts'],
            exclude: [
                'src/**/__tests__/**',
                'src/lexicons/**',
            ],
            thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
        },
    },
    resolve: {
        alias: [
            { find: '@', replacement: resolve(import.meta.dirname, './src') },
        ],
    },
});
