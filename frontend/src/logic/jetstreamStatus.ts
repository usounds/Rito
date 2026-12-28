export function getJetstreamStatus(rawIndex: string | undefined, now = Date.now()) {
    if (rawIndex === undefined) return { delayed: true, diffMinutes: 0 };

    let timestamp = now;
    if (rawIndex.includes(':')) {
        const timePart = rawIndex.split(':')[1];
        if (timePart.includes('-') || timePart.includes('T')) {
            timestamp = new Date(timePart).getTime();
        } else {
            const timeUs = Number(timePart);
            timestamp = new Date(timeUs >= 1e14 ? timeUs / 1000 : timeUs).getTime();
        }
    } else {
        const indexNum = Number(rawIndex);
        if (indexNum >= 1e14) timestamp = new Date(indexNum / 1000).getTime();
    }

    if (Number.isNaN(timestamp)) timestamp = now;

    const diffMs = Math.max(0, now - timestamp);
    const delayed = diffMs > 5 * 60 * 1000;
    return { delayed, diffMinutes: delayed ? Math.floor(diffMs / 60000) : 0 };
}
