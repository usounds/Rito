import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { JsonLd } from '../JsonLd';

describe('JSON-LD', () => {
    it('escapes script-breaking text and preserves the original structured data', () => {
        const data = { name: '</script><script>alert(1)</script>', text: '"quotes" & <tags>' };
        const markup = renderToStaticMarkup(<JsonLd data={data} />);
        const doc = new DOMParser().parseFromString(markup, 'text/html');
        expect(doc.querySelectorAll('script')).toHaveLength(1);
        expect(JSON.parse(doc.querySelector('script')!.textContent!)).toEqual(data);
        expect(markup).not.toContain('<script>alert(1)');
    });

    it('renders structured data arrays without escaping JSON punctuation', () => {
        const data = [{ '@type': 'WebSite', name: 'Rito' }, { '@type': 'Organization' }];
        const markup = renderToStaticMarkup(<JsonLd data={data} />);
        const doc = new DOMParser().parseFromString(markup, 'text/html');
        expect(JSON.parse(doc.querySelector('script')!.textContent!)).toEqual(data);
    });
});
