import { pool } from '@/logic/HandlePrismaClient';
import { Agent } from "@atproto/api";

/**
 * Syncs the 'follows' list from Bluesky to the database.
 * @param userDid The DID of the user who is following others.
 */
export async function syncFollows(userDid: string) {
    let cursor: string | undefined;
    const allFollows: string[] = [];

    // Use unauthenticated agent to fetch public graph data
    // This avoids "Missing required scope" errors for graph.getFollows
    const publicAgent = new Agent({ service: 'https://public.api.bsky.app' });

    // 1. Fetch all follows from Bluesky
    do {
        const res = await publicAgent.app.bsky.graph.getFollows({ actor: userDid, cursor, limit: 100 });
        if (!res.success) throw new Error("Failed to fetch follows");

        const follows = res.data.follows.map((f: { did: string }) => f.did);
        allFollows.push(...follows);
        cursor = res.data.cursor;
    } while (cursor);

    await replaceEdges(userDid, allFollows, true);
    return allFollows.length;
}

/**
 * Syncs the 'followers' list from Bluesky to the database.
 * @param userDid The DID of the user who is being followed.
 */
export async function syncFollowers(userDid: string) {
    let cursor: string | undefined;
    const allFollowers: string[] = [];

    // Use unauthenticated agent to fetch public graph data
    // This avoids "Missing required scope" errors for graph.getFollows
    const publicAgent = new Agent({ service: 'https://public.api.bsky.app' });

    // 1. Fetch all followers
    do {
        const res = await publicAgent.app.bsky.graph.getFollowers({ actor: userDid, cursor, limit: 100 });
        if (!res.success) throw new Error("Failed to fetch followers");

        const followers = res.data.followers.map((f: { did: string }) => f.did);
        allFollowers.push(...followers);
        cursor = res.data.cursor;
    } while (cursor);

    await replaceEdges(userDid, allFollowers, false);
    return allFollowers.length;
}

async function replaceEdges(did: string, peers: string[], outgoing: boolean) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const column = outgoing ? '"observerDid"' : '"targetDid"';
        await client.query(`DELETE FROM "SocialGraph" WHERE ${column} = $1 AND type = 'follow'`, [did]);
        await client.query(`INSERT INTO "SocialGraph" ("observerDid", "targetDid", type)
            SELECT CASE WHEN $3 THEN $1 ELSE peer END, CASE WHEN $3 THEN peer ELSE $1 END, 'follow'
            FROM unnest($2::text[]) AS peer ON CONFLICT DO NOTHING`, [did, peers, outgoing]);
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}
