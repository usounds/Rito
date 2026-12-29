type JsonLdProps = {
    data: Record<string, unknown> | readonly Record<string, unknown>[];
};

export function JsonLd({ data }: JsonLdProps) {
    // Escape HTML opening characters so JSON values cannot terminate the script element.
    const json = JSON.stringify(data).replaceAll('<', '\\u003c');
    return <script type="application/ld+json">{json}</script>;
}
