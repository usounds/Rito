'use client';

import { useEffect } from 'react';
import { usePrivateBookmark } from '@/state/PrivateBookmark';

export function useSpaceCapability(activeDid: string | null) {
    const capabilityStatus = usePrivateBookmark(state => state.capabilityStatus);
    const setCapabilityStatus = usePrivateBookmark(state => state.setCapabilityStatus);

    useEffect(() => {
        if (!activeDid || capabilityStatus !== 'idle') return;

        let cancelled = false;
        import('./pdsClient')
            .then(({ checkSpaceCapability }) => checkSpaceCapability(activeDid))
            .then(result => {
                if (!cancelled) setCapabilityStatus(result.status, result.message);
            })
            .catch(() => {
                if (!cancelled) setCapabilityStatus('unsupported');
            });

        return () => { cancelled = true; };
    }, [activeDid, capabilityStatus, setCapabilityStatus]);

    return capabilityStatus;
}
