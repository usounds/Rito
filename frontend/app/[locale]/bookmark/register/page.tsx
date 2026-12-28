"use client";

import { BlueRitoFeedBookmark } from '@/lexicons';
import { nsidSchema } from "@/nsid/mapping";
import { useXrpcAgentStore } from "@/state/XrpcAgent";
import { usePreferenceStore } from "@/state/PreferenceStore";
import { isResourceUri, parseCanonicalResourceUri, ParsedCanonicalResourceUri } from '@atcute/lexicons/syntax';
import * as TID from '@atcute/tid';
import { Button, Flex, Group, Input, Stack, Tabs, TagsInput, Textarea, TextInput, Container, Modal, Text, LoadingOverlay, Box } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { BadgeCheck, BookmarkPlus, Check, Lock, RefreshCw, Sparkles, Tag, X } from 'lucide-react';
import { useLocale, useMessages } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { useMyBookmark } from "@/state/MyBookmark";
import { usePrivateBookmark } from "@/state/PrivateBookmark";
import { Comment, Bookmark } from "@/type/ApiTypes";
import { useSearchParams, useRouter } from 'next/navigation';
import Breadcrumbs from "@/components/Breadcrumbs";
import { AppBskyFeedPost, AppBskyEmbedExternal } from '@atcute/bluesky';
import { Switch } from '@mantine/core';
import { ActorIdentifier, ResourceUri } from '@atcute/lexicons/syntax';
import { Authentication } from "@/components/Authentication";
import { TagSuggestion } from "@/components/TagSuggest";
import { buildPost } from "@/logic/HandleBluesky";
import { stripTrackingParams } from "@/logic/stripTrackingParams";
import { createPrivateBookmarkRecord, getPrivateBookmarkRecord } from "@/logic/privateBookmark/pdsClient";

function decodeTargetUrl(rawUrl: string): string {
    try {
        return stripTrackingParams(decodeURIComponent(rawUrl));
    } catch (err) {
        console.error("Invalid URL:", rawUrl, err);
        return decodeURIComponent(rawUrl);
    }
}

function decodeTargetTitle(rawTitle: string): string | null {
    try {
        return decodeURIComponent(rawTitle);
    } catch (err) {
        console.error("Invalid Title:", rawTitle, err);
        return null;
    }
}

export default function RegistBookmarkPage() {
    const messages = useMessages();
    const locale = useLocale();
    const searchParams = useSearchParams();
    const router = useRouter();
    const urlParam = searchParams.get("url") || undefined;
    const subjectParam = searchParams.get("subject") || undefined;
    const titleParam = searchParams.get("title") || undefined;
    const textParam = searchParams.get("text") || undefined;
    const aturi = searchParams.get("aturi") || undefined;
    const isPrivateParam = searchParams.get("isPrivate") === "true";
    // Keep existing edit links usable; XRPC targets are rebuilt in the current form.
    const isSpaceLink = !!aturi && (aturi.startsWith('at:space/') || /^at:\/\/did:[^/]+\/space\//.test(aturi));
    const isPrivateTarget = isPrivateParam || isSpaceLink;
    const extractedUrlFromText = textParam ? textParam.match(/https?:\/\/[^\s]+/)?.[0] : undefined;
    const targetUrl = urlParam || subjectParam || extractedUrlFromText;
    const targetTitle = titleParam || (textParam && textParam !== extractedUrlFromText ? textParam : undefined);

    const [isPrivate, setIsPrivate] = useState(isPrivateTarget);
    const [prevIsPrivateTarget, setPrevIsPrivateTarget] = useState(isPrivateTarget);
    if (isPrivateTarget !== prevIsPrivateTarget) {
        setPrevIsPrivateTarget(isPrivateTarget);
        if (isPrivateTarget) {
            setIsPrivate(true);
        }
    }
    const [tags, setTags] = useState<string[]>([]);
    const [comments, setComments] = useState<Comment[]>(() => {
        const decodedTitle = targetTitle ? decodeTargetTitle(targetTitle) : null;
        return [
            { lang: "ja", title: decodedTitle && locale === "ja" ? decodedTitle : "", comment: "", moderations: [] },
            { lang: "en", title: decodedTitle && locale === "en" ? decodedTitle : "", comment: "", moderations: [] },
        ];
    });
    const [url, setUrl] = useState<string>(() => (targetUrl ? decodeTargetUrl(targetUrl) : ''));
    const [isFetchOGP, setIsFetchOGP] = useState(false);
    const [pageInfoFetchStatus, setPageInfoFetchStatus] = useState<'idle' | 'success' | 'error'>('idle');
    const [isSubmit, setIsSubmit] = useState(false);
    const [isCanVerify, setIsVerify] = useState(false);
    const isPostToBluesky = usePreferenceStore(state => state.isPostToBluesky);
    const setIsPostToBluesky = usePreferenceStore(state => state.setIsPostToBluesky);
    const isUseOriginalLink = usePreferenceStore(state => state.isUseOriginalLink);
    const setIsUseOriginalLink = usePreferenceStore(state => state.setIsUseOriginalLink);
    const [urlError, setUrlError] = useState<string | null>(null);
    const [titleError, setTitleError] = useState<string | null>(null);
    const [ogpTitle, setOgpTitle] = useState<string | null>(null);
    const [ogpDescription, setOgpDescription] = useState<string | null>(null);
    // ... (skip intermediate lines) ...

    const [ogpImage, setOgpImage] = useState<string | null>(null);
    const [aturiParsed, setAturiParsed] = useState<ParsedCanonicalResourceUri | null>(null);
    const setIsNeedReload = useMyBookmark(state => state.setIsNeedReload);
    const [rkey, setRkey] = useState<string | null>(null);
    const [schema, setSchema] = useState<string | null>(null);
    const activeDid = useXrpcAgentStore(state => state.activeDid);
    const thisClient = useXrpcAgentStore(state => state.thisClient);
    const userProf = useXrpcAgentStore(state => state.userProf);
    const [activeTab, setActiveTab] = useState<string | null>(locale);
    const [loginOpened, setLoginOpened] = useState(false);
    const [isSettingUp, setIsSettingUp] = useState<boolean>(() => Boolean(!targetUrl && !targetTitle && aturi));
    const paramSyncKey = `${targetUrl ?? ''}\0${targetTitle ?? ''}\0${aturi ?? ''}`;
    const [prevParamSyncKey, setPrevParamSyncKey] = useState(paramSyncKey);
    if (paramSyncKey !== prevParamSyncKey) {
        setPrevParamSyncKey(paramSyncKey);
        if (targetUrl) {
            setUrl(decodeTargetUrl(targetUrl));
        }
        if (targetTitle) {
            const decodedTitle = decodeTargetTitle(targetTitle);
            if (decodedTitle !== null) {
                setComments(prev =>
                    prev.map(comment =>
                        comment.lang === locale
                            ? { ...comment, title: decodedTitle }
                            : comment
                    )
                );
            }
        }
        setIsSettingUp(Boolean(!targetUrl && !targetTitle && aturi));
    }
    const myBookmark = useMyBookmark(state => state.myBookmark);
    const myTag = useMemo(
        () =>
            myBookmark
                .flatMap((b) => b.tags)
                .filter((t, i, arr) => arr.indexOf(t) === i)
                .filter((t) => t !== "Verified"),
        [myBookmark]
    );
    const tagRanking = useMyBookmark(state => state.tagRanking);
    const capabilityStatus = usePrivateBookmark(state => state.capabilityStatus);
    const setCapabilityStatus = usePrivateBookmark(state => state.setCapabilityStatus);

    useEffect(() => {
        if (activeDid && capabilityStatus === 'idle') {
            import('@/logic/privateBookmark/pdsClient')
                .then(({ checkSpaceCapability }) => checkSpaceCapability(activeDid))
                .then(res => {
                    setCapabilityStatus(res.status, res.message);
                })
                .catch(() => {
                    setCapabilityStatus('unsupported');
                });
        }
    }, [activeDid, capabilityStatus, setCapabilityStatus]);

    useEffect(() => {
        if (targetUrl || targetTitle || !aturi) {
            return;
        }

        const fetchBookmark = async () => {
            if (!aturi) {
                return
            }
            try {
                // Ensure rkey is parsed safely
                const targetRkey = aturi.split('/').pop() || null;
                if (targetRkey) {
                    setRkey(targetRkey);
                }

                if (isPrivateTarget) {
                    setIsPrivate(true);
                    if (!activeDid) {
                        // Wait for activeDid to hydrate from session
                        return;
                    }
                    const privateStore = usePrivateBookmark.getState();
                    let privateItem = privateStore.loadedForDid === activeDid
                        ? privateStore.bookmarks.find((b) => b.uri === aturi || b.rkey === targetRkey)
                        : undefined;

                    if (!privateItem && targetRkey) {
                        const fetchRes = await getPrivateBookmarkRecord(activeDid, targetRkey);
                        if (useXrpcAgentStore.getState().activeDid !== activeDid) {
                            return;
                        }
                        if (fetchRes.bookmark) {
                            privateItem = fetchRes.bookmark;
                        }
                    }

                    if (privateItem) {
                        setUrl(privateItem.subject);
                        setTags(privateItem.tags?.filter((t) => t !== "Verified") ?? []);
                        const existingComments = privateItem.comments ?? [];
                        const commentLangs: Comment[] = (["ja", "en"] as ("ja" | "en")[]).map((lang) => {
                            const existing = existingComments.find((c) => c.lang === lang);
                            return existing
                                ? { lang, title: existing.title || "", comment: existing.comment || "", moderations: [] }
                                : { lang, title: "", comment: "", moderations: [] };
                        });
                        setComments(commentLangs);
                        const activeLangs = existingComments.map((c) => c.lang);
                        if (activeLangs.length === 1) {
                            setActiveTab(activeLangs[0]);
                        } else {
                            setActiveTab(locale);
                        }
                        if (privateItem.ogpTitle) setOgpTitle(privateItem.ogpTitle);
                        if (privateItem.ogpDescription) setOgpDescription(privateItem.ogpDescription);
                        if (privateItem.ogpImage) setOgpImage(privateItem.ogpImage);
                    }
                    setIsSettingUp(false);
                    return;
                }

                // ① Zustand から先に初期表示用データを探す (公開ブックマーク)
                const localBookmark = useMyBookmark.getState().myBookmark.find(
                    (b: Bookmark) => b.uri === aturi
                );

                if (localBookmark) {
                    setUrl(localBookmark.subject);
                    setTags(localBookmark.tags?.filter((t) => t !== "Verified") ?? []);

                    const existingComments: Comment[] = localBookmark.comments ?? [];

                    const commentLangs: Comment[] = (["ja", "en"] as ("ja" | "en")[]).map((lang) => {
                        const existing = existingComments.find((c) => c.lang === lang);
                        return existing
                            ? { ...existing, moderations: existing.moderations ?? [] }
                            : { lang, title: "", comment: "", moderations: [] };
                    });

                    setComments(commentLangs);

                    const activeLangs = existingComments.map((c) => c.lang);
                    if (activeLangs.length === 1) {
                        setActiveTab(activeLangs[0]);
                    } else {
                        setActiveTab(locale);
                    }
                }

                if (isSpaceLink) {
                    setIsSettingUp(false);
                    return;
                }

                // 念の為サーバーの最新値を
                const res = await fetch(
                    `/xrpc/blue.rito.feed.getBookmark?uri=${encodeURIComponent(aturi)}`
                );

                if (!res.ok) {
                    throw new Error(`API error: ${res.status}`);
                }

                const data = await res.json()

                // API の戻り値は配列 ([]) なので最初の要素を取り出す
                if (Array.isArray(data) && data.length > 0) {
                    const tagsWithoutVerified = data[0].tags.filter((t: string) => t !== 'Verified');
                    setTags(tagsWithoutVerified);
                    setUrl(data[0].subject);
                    // 取得した comments を Comment[] 型で整形
                    const loadedComments: Comment[] = (["ja", "en"] as ("ja" | "en")[]).map((lang) => {
                        const matched = data[0].comments.find((c: { lang: string }) => c.lang === lang);
                        return {
                            lang,
                            title: matched?.title || "",
                            comment: matched?.comment || "",
                            moderations: []
                        };
                    });

                    setComments(loadedComments);
                    setRkey(targetRkey);

                } else {
                    //setBookmark(null);
                }
            } catch (err) {
                console.error(err);
                //setBookmark(null);
            } finally {
                setIsSettingUp(false)

            }
        };

        void fetchBookmark();

    }, [locale, aturi, isPrivateTarget, activeDid, isSpaceLink, targetUrl, targetTitle]);


    function isValidTangledUrl(url: string, userProfHandle: string): boolean {
        try {
            const u = new URL(url);

            // ドメインが tangled.org であることを確認
            if (u.hostname !== "tangled.org") return false;

            // パスを分解
            const parts = u.pathname.split("/").filter(Boolean);

            // 最低でも2要素必要（例: ["@rito.blue", "skeet.el"]）
            if (parts.length < 2) return false;

            // 1個目が @handle であることを確認
            if (parts[0] !== `@${userProfHandle}`) return false;

            return true;
        } catch {
            return false;
        }
    }

    const handleUrlChange = (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
        const value = e.target.value;
        setUrl(value);
        setPageInfoFetchStatus('idle');
        setOgpTitle(null);
        setOgpDescription(null);
        setOgpImage(null);
        setIsVerify(false)
        setUrlError(null);
        setSchema(null);

        if (!userProf) return

        try {
            // URLが正しいかチェック
            const url = new URL(value)
            const domain = url.hostname
            const handle = userProf.handle


            if (url.pathname === '/' || url.pathname === '') {
                if ((domain == handle || domain.endsWith('.' + handle))) {
                    setIsVerify(true)
                }
            } else if (isValidTangledUrl(value, handle)) {
                setIsVerify(true)
            }

        } catch {
            if (isResourceUri(value)) {
                try {
                    const result = parseCanonicalResourceUri(value);
                    setAturiParsed(result);
                    const schemaEntry = nsidSchema.find(entry => entry.nsid === result.collection);
                    const schema = schemaEntry?.schema ?? null;
                    setSchema(schema);
                } catch {
                    setAturiParsed(null);
                    setSchema(null)
                }

            } else {
                setUrlError(messages.create.error.invalidurl); // エラーを表示

            }
        }
    };

    const handleGetOgp = async () => {
        setUrlError('')
        setTitleError('')
        setPageInfoFetchStatus('idle')

        let ogpUrl = url
        if (schema && aturiParsed) {
            ogpUrl = schema.replace('{did}', aturiParsed.repo).replace('{rkey}', aturiParsed.rkey)
        }
        if (!url) {
            setUrlError(messages.create.error.urlMandatory)
            return
        }
        setIsFetchOGP(true);

        try {
            const result = await fetch(`/api/fetchOgp?url=${encodeURIComponent(ogpUrl)}`, {
                method: 'GET',
            });
            if (result.status === 200) {
                const data = await result.json();
                setComments((prev) =>
                    prev.map((c) =>
                        c.lang === activeTab
                            ? {
                                ...c,
                                title: data.result?.ogTitle || c.title,
                                //comment: data.result?.ogDescription || c.comment,
                            }
                            : c
                    ))
                setOgpTitle(data.result?.ogTitle || '');
                setOgpDescription(data.result?.ogDescription || '');
                setOgpImage(data.result?.ogImage?.[0]?.url || '')
                setPageInfoFetchStatus('success')
            } else {
                setPageInfoFetchStatus('error')
                console.log('Failed to fetch OGP data');
                notifications.show({
                    title: 'Error',
                    message: messages.create.error.cannotgetogp,
                    color: 'red',
                    icon: <X />
                });

            }
        } catch {
            setPageInfoFetchStatus('error')
            notifications.show({
                title: 'Error',
                message: messages.create.error.cannotgetogp,
                color: 'red',
                icon: <X />
            });

        }

        setIsFetchOGP(false);
    };

    const handleSubmit = async () => {
        setUrlError('')
        setTitleError('')
        setIsSubmit(true)
        if (!url) {
            setUrlError(messages.create.error.urlMandatory)
            setIsSubmit(false)
            return
        }
        const current = comments.find((c) => c.lang === activeTab);
        if (!current?.title) {
            setTitleError(messages.create.error.titleMandatory);
            setIsSubmit(false)
            return;
        }
        if (!activeDid) {
            setTitleError("activeDid is null");
            setIsSubmit(false)
            return;
        }
        if (!isPrivate && url.startsWith('https://')) {
            const urlLocal = new URL(url)
            const domain = urlLocal.hostname
            const res = await fetch(`/api/checkDomain?domain=${encodeURIComponent(domain)}`)
            const data = await res.json() as { result: boolean }
            if (data.result) {
                setUrlError(messages.create.error.blockUrl)
                setIsSubmit(false)
                return

            }

        }


        let ogpTitleLocal = ogpTitle
        let ogpDescriptionLocal = ogpDescription
        let ogpImageLocal = ogpImage

        if (!ogpTitleLocal) {
            let ogpUrl = url
            if (schema && aturiParsed) {
                ogpUrl = schema.replace('{did}', aturiParsed.repo).replace('{rkey}', aturiParsed.rkey)
            }
            if (!ogpUrl) {
                setUrlError(messages.create.error.urlMandatory)
                return
            }
            if (ogpUrl.startsWith('https://')) {
                try {
                    const result = await fetch(`/api/fetchOgp?url=${encodeURIComponent(ogpUrl)}`, {
                        method: 'GET',
                    });
                    if (result.status === 200) {
                        const data = await result.json();
                        ogpTitleLocal = data.result?.ogTitle || '';
                        ogpDescriptionLocal = data.result?.ogDescription || '';
                        ogpImageLocal = data.result?.ogImage?.[0]?.url || ''
                    }
                } catch {
                    console.log('Failed to fetch OGP data');
                }
            }
        }

        // Title が空でないものをすべて取り込む
        const filteredComments = comments
            .filter((c) => c.title.trim() !== "")
            .map((c) => ({
                lang: c.lang,
                title: c.title,
                comment: c.comment || "",
            }));

        // 2件以上ある場合のみ activeTab に一致するコメントを取り出す
        let activeComment: string | undefined;
        if (filteredComments.length >= 2) {
            const matched = filteredComments.find((c) => c.lang === activeTab);
            activeComment = matched?.comment;
        } else {
            activeComment = filteredComments[0].comment
        }


        const obj: BlueRitoFeedBookmark.Main = {
            $type: "blue.rito.feed.bookmark",
            createdAt: new Date().toISOString(),
            subject: url as `${string}:${string}`,
            comments: filteredComments, // Titleが入力されているものは全て登録
            tags: tags.length > 0 ? tags : undefined,
            ogpTitle: ogpTitleLocal || "",
            ogpDescription: ogpDescriptionLocal || "",
            ogpImage: (ogpImageLocal || "") as `${string}:${string}`,
            // activeComment を格納したい場合は以下を追加
            // activeComment,
        };

        if (isPrivate) {
            const privateResult = await createPrivateBookmarkRecord(activeDid, {
                subject: url,
                comments: filteredComments,
                tags,
                ogpTitle: ogpTitleLocal || undefined,
                ogpDescription: ogpDescriptionLocal || undefined,
                ogpImage: ogpImageLocal || undefined,
                createdAt: new Date().toISOString(),
            }, rkey || undefined);

            if (privateResult.success && privateResult.uri && privateResult.rkey) {
                if (useXrpcAgentStore.getState().activeDid !== activeDid) {
                    setIsSubmit(false);
                    return;
                }
                const store = usePrivateBookmark.getState();
                const existing = store.bookmarks.find(b => b.rkey === privateResult.rkey);
                if (existing) {
                    store.updateBookmark(privateResult.rkey, {
                        subject: url,
                        comments: filteredComments,
                        tags,
                        ogpTitle: ogpTitleLocal || undefined,
                        ogpDescription: ogpDescriptionLocal || undefined,
                        ogpImage: ogpImageLocal || undefined,
                    });
                } else {
                    store.addBookmark({
                        uri: privateResult.uri,
                        rkey: privateResult.rkey,
                        subject: url,
                        comments: filteredComments,
                        tags,
                        ogpTitle: ogpTitleLocal || undefined,
                        ogpDescription: ogpDescriptionLocal || undefined,
                        ogpImage: ogpImageLocal || undefined,
                        createdAt: new Date().toISOString(),
                    });
                }

                if (isPostToBluesky && !rkey) {
                    try {
                        let embedThumbBlob: AppBskyEmbedExternal.Main['external']['thumb'] = undefined;
                        if (ogpImageLocal) {
                            try {
                                const blobRes = await fetch(`/api/proxyImage?url=${encodeURIComponent(ogpImageLocal)}`);
                                if (blobRes.ok) {
                                    let blobData = await blobRes.blob();
                                    if (blobData.size > 0) {
                                        try {
                                            const { compressImage } = await import('@/logic/ImageCompression');
                                            blobData = await compressImage(blobData);
                                        } catch {}

                                        const { csrfToken } = await fetch("/api/csrf").then(r => r.json());
                                        const uploadRes = await fetch(`${process.env.NEXT_PUBLIC_URL}/xrpc/com.atproto.repo.uploadBlob`, {
                                            method: 'POST',
                                            headers: {
                                                "Content-Type": blobData.type,
                                                "X-CSRF-Token": csrfToken,
                                            },
                                            body: blobData,
                                        });
                                        if (uploadRes.ok) {
                                            const uploadData = await uploadRes.json();
                                            if (uploadData && uploadData.blob) {
                                                embedThumbBlob = uploadData.blob as AppBskyEmbedExternal.Main['external']['thumb'];
                                            }
                                        }
                                    }
                                }
                            } catch (e) {
                                console.error("[DEBUG] Failed to upload blob for private bookmark share", e);
                            }
                        }

                        // プライベートブックマーク時は ritoUrl を渡さず「リトで参照」を含めない
                        const appBskyFeedPost: AppBskyFeedPost.Main = buildPost(
                            activeComment,
                            tags,
                            messages,
                            undefined
                        ) as AppBskyFeedPost.Main;

                        // 常にオリジナルのリンク先を使用
                        let embedHost = url;
                        try {
                            embedHost = new URL(url).hostname;
                        } catch {}

                        appBskyFeedPost.embed = {
                            $type: 'app.bsky.embed.external',
                            external: {
                                uri: url as unknown as ResourceUri,
                                title: ogpTitleLocal || embedHost,
                                description: ogpDescriptionLocal || '',
                                thumb: embedThumbBlob,
                            },
                        };

                        const { csrfToken } = await fetch("/api/csrf").then(r => r.json());
                        await thisClient.post('com.atproto.repo.applyWrites', {
                            input: {
                                repo: activeDid as ActorIdentifier,
                                writes: [
                                    {
                                        $type: "com.atproto.repo.applyWrites#create" as const,
                                        collection: "app.bsky.feed.post" as `${string}.${string}.${string}`,
                                        rkey: TID.now(),
                                        value: appBskyFeedPost as unknown as Record<string, unknown>,
                                    },
                                ],
                            },
                            headers: {
                                "X-CSRF-Token": csrfToken,
                            },
                        });
                    } catch (postErr) {
                        console.error("Failed to post private bookmark to Bluesky:", postErr);
                    }
                }

                notifications.show({
                    title: messages.create?.inform?.privateSuccessTitle || '保存完了',
                    message: messages.create?.inform?.privateSuccess || '自分のみにブックマークを保存しました。',
                    color: 'indigo',
                    icon: <Check />,
                });

                const returnTo = searchParams.get("returnTo");
                if (returnTo) {
                    const hasQuery = returnTo.includes('?');
                    const targetUrl = hasQuery
                        ? `${returnTo}&isPrivate=true`
                        : `${returnTo}?isPrivate=true`;
                    router.push(targetUrl);
                } else {
                    router.push(`/${locale}/my/bookmark?isPrivate=true`);
                }
                return;
            } else {
                notifications.show({
                    title: messages.create?.error?.title || 'エラー',
                    message: privateResult.error || messages.create?.error?.privateFailed || 'プライベートブックマークの保存に失敗しました。',
                    color: 'red',
                    icon: <X />,
                });
                setIsSubmit(false);
                return;
            }
        }

        let rkeyLocal
        const writes = []

        if (rkey) {
            rkeyLocal = rkey
            writes.push({
                $type: "com.atproto.repo.applyWrites#update" as const,
                collection: "blue.rito.feed.bookmark" as `${string}.${string}.${string}`,
                rkey: rkeyLocal,
                value: obj as Record<string, unknown>,
            });
        } else {

            try {
                const result = await fetch(`/xrpc/blue.rito.feed.getBookmarkBySubject?subject=${encodeURIComponent(url)}&did=${encodeURIComponent(activeDid)}`, {
                    method: 'GET',
                });
                if (result.status === 200) {
                    const data = await result.json();
                    if (data.length != 0) {
                        notifications.show({
                            title: 'Error',
                            message: messages.create.error.duplicate,
                            color: 'red',
                            icon: <X />
                        });
                        setIsSubmit(false)
                        return

                    }
                }
            } catch {
                console.log('Failed to fetch OGP data');
            }
            rkeyLocal = TID.now();
            writes.push({
                $type: "com.atproto.repo.applyWrites#create" as const,
                collection: "blue.rito.feed.bookmark" as `${string}.${string}.${string}`,
                rkey: rkeyLocal,
                value: obj as Record<string, unknown>,
            });

            if (isPostToBluesky) {
                // Rito URL
                const ritoUrl = `${process.env.NEXT_PUBLIC_URL}/${locale}/bookmark/details?uri=${encodeURIComponent(url)}`;
                // Determine if we should pass ritoUrl to buildPost (to add reference link)
                const postRitoUrl = isUseOriginalLink ? ritoUrl : undefined;

                const appBskyFeedPost: AppBskyFeedPost.Main = buildPost(
                    activeComment,
                    tags,
                    messages,
                    postRitoUrl
                ) as AppBskyFeedPost.Main;

                let ogpMessage = messages.create.inform.ogp
                ogpMessage = ogpMessage.replace("{0}", userProf?.handle ?? "");

                let embedUri = ritoUrl as unknown as ResourceUri;
                let embedTitle = ogpTitleLocal ? `${messages.title} - ${ogpTitleLocal}` : messages.title;
                let embedDesc = ogpMessage || '';
                let embedThumbBlob: AppBskyEmbedExternal.Main['external']['thumb'] = undefined;

                // Handle Image Blob Upload (Common)
                if (ogpImageLocal) {
                    try {
                        console.log('[DEBUG] Fetching proxy image:', ogpImageLocal);
                        const blobRes = await fetch(`/api/proxyImage?url=${encodeURIComponent(ogpImageLocal)}`);

                        if (blobRes.ok) {
                            let blobData = await blobRes.blob();
                            console.log('[DEBUG] Original blob size:', blobData.size, blobData.type);

                            if (blobData.size > 0) {
                                // Compress if necessary
                                try {
                                    const { compressImage } = await import('@/logic/ImageCompression');
                                    blobData = await compressImage(blobData);
                                    console.log('[DEBUG] Compressed blob size:', blobData.size, blobData.type);
                                } catch (compressErr) {
                                    console.error('[DEBUG] Compression failed, trying original:', compressErr);
                                }

                                const { csrfToken } = await fetch("/api/csrf").then(r => r.json());
                                const uploadRes = await fetch(`${process.env.NEXT_PUBLIC_URL}/xrpc/com.atproto.repo.uploadBlob`, {
                                    method: 'POST',
                                    headers: {
                                        "Content-Type": blobData.type,
                                        "X-CSRF-Token": csrfToken,
                                    },
                                    body: blobData
                                });

                                console.log('[DEBUG] Upload response status:', uploadRes.status);

                                if (uploadRes.ok) {
                                    const uploadData = await uploadRes.json();
                                    console.log('[DEBUG] Upload data:', uploadData);
                                    if (uploadData && uploadData.blob) {
                                        embedThumbBlob = uploadData.blob as AppBskyEmbedExternal.Main['external']['thumb'];
                                    }
                                }
 else {
                                    console.error('[DEBUG] Upload failed:', await uploadRes.text());
                                }
                            }
                        } else {
                            console.error('[DEBUG] Proxy fetch failed:', blobRes.status);
                        }
                    } catch (e) {
                        console.error("[DEBUG] Failed to upload blob", e);
                    }
                }

                if (isUseOriginalLink) {
                    embedUri = url as unknown as ResourceUri;
                    const host = new URL(url).hostname;
                    // Original description
                    embedTitle = ogpTitleLocal || host;
                    embedDesc = ogpDescriptionLocal || '';
                } else {
                    // Rito Link (Default) but with Source Citation
                    // embedUri is already ritoUrl (default)
                    const host = new URL(url).hostname;
                    embedTitle = ogpTitleLocal
                        ? `${messages.create.inform.originalSource} : ${host} - ${ogpTitleLocal}`
                        : `${messages.create.inform.originalSource} : ${host}`;
                    // embedDesc uses default ogpMessage (Rito description)
                }

                // Ensure embedThumbBlob is used
                console.log('[DEBUG] Final embedThumbBlob:', embedThumbBlob);

                appBskyFeedPost.embed = {
                    $type: 'app.bsky.embed.external',
                    external: {
                        uri: embedUri,
                        title: embedTitle,
                        description: embedDesc,
                        thumb: embedThumbBlob
                    },
                };

                writes.push({
                    $type: "com.atproto.repo.applyWrites#create" as const,
                    collection: "app.bsky.feed.post" as `${string}.${string}.${string}`,
                    rkey: rkeyLocal,
                    value: appBskyFeedPost as unknown as Record<string, unknown>,
                });
            }

        }

        if (!activeDid) {
            return
        }

        try {
            const { csrfToken } = await fetch("/api/csrf").then(r => r.json());
            const ret = await thisClient.post('com.atproto.repo.applyWrites', {
                input: {
                    repo: activeDid as ActorIdentifier,
                    writes: writes
                },
                headers: {
                    "X-CSRF-Token": csrfToken,
                },
            });

            if (ret.ok) {
                setRkey(rkeyLocal)
                notifications.show({
                    title: 'Success',
                    message: messages.create.inform.success,
                    color: 'teal',
                    icon: <Check />
                });

                setIsNeedReload(true)
                const referrer = document.referrer;
                const origin = window.location.origin;

                console.log('debug', { referrer, origin })

                const returnTo = searchParams.get("returnTo");
                const registerPath = `${origin}/${locale}/bookmark/register`;

                if (returnTo) {
                    // returnTo が指定されている場合は優先的に戻る
                    router.push(returnTo);
                } else if (referrer.startsWith(origin) && !referrer.startsWith(registerPath)) {
                    // 同じサイトかつ直前ページが /bookmark/register でなければ履歴戻り
                    router.back();
                } else {
                    // 違うサイト、または直前ページが /bookmark/register ならマイブックマークへ
                    router.push(`/${locale}/my/bookmark`);
                }
            } else {
                notifications.show({
                    title: 'Error',
                    message: messages.create.error.unknownError,
                    color: 'red',
                    icon: <X />
                });

            }
        } catch (e) {
            notifications.show({
                title: 'Error',
                message: messages.create.error.unknownError,
                color: 'red',
                icon: <X />
            });

            console.error(e)

        }

        setIsSubmit(false)
    }

    const handleChange = (lang: string, field: keyof Comment, value: string) => {
        setComments((prev) =>
            prev.map((c) =>
                c.lang === lang ? { ...c, [field]: value } : c
            )
        );
    };

    const canFetchPageInfo = (() => {
        if (!activeDid || isSubmit || !url) return false;
        if (schema && aturiParsed) return true;
        try {
            const parsed = new URL(url);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
            return false;
        }
    })();

    // --- UI ---
    return (
        <Container size="md" mx="auto" >
            <Breadcrumbs
                items={[
                    { label: messages.header.bookmarkMenu, href: `/bookmark/search` },

                    { label: messages.create.button.regist }
                ]}
            />
            <Stack >
                <Box pos="relative">
                    <LoadingOverlay
                        visible={isSettingUp}
                        zIndex={1000}
                        overlayProps={{ radius: "sm", blur: 2 }}
                    />

                    {/* Box 内の要素を Stack で縦並び */}
                    <Stack gap="sm">
                        <Input.Wrapper
                            label={messages.create.field.url.title}
                            description={isCanVerify ? messages.create.field.url.descriptionForOwner : messages.create.field.url.description}
                            error={urlError}
                            withAsterisk
                        >
                            <Flex
                                mt={6}
                                gap="xs"
                                direction={{ base: 'column', sm: 'row' }}
                                align={{ base: 'stretch', sm: 'center' }}
                            >
                                <TextInput
                                    aria-label={messages.create.field.url.title}
                                    placeholder={messages.create.field.url.placeholder}
                                    value={url}
                                    onChange={handleUrlChange}
                                    leftSection={isCanVerify && <BadgeCheck size={16} />}
                                    autoFocus={aturi == null}
                                    disabled={!activeDid || isSubmit}
                                    styles={{ root: { flex: 1 }, input: { fontSize: 16 } }}
                                />
                                <Button
                                    leftSection={pageInfoFetchStatus === 'success' ? <RefreshCw size={16} /> : <Sparkles size={16} />}
                                    variant="default"
                                    onClick={handleGetOgp}
                                    loading={isFetchOGP}
                                    disabled={!canFetchPageInfo}
                                >
                                    {isFetchOGP
                                        ? messages.create.button.ogpFetching
                                        : pageInfoFetchStatus === 'success'
                                            ? messages.create.button.ogpAgain
                                            : messages.create.button.ogp}
                                </Button>
                            </Flex>

                            <Group gap={5} mt={5} c={pageInfoFetchStatus === 'error' ? 'red' : pageInfoFetchStatus === 'success' ? 'teal' : 'dimmed'}>
                                {pageInfoFetchStatus === 'success' && <Check size={14} />}
                                {pageInfoFetchStatus === 'error' && <X size={14} />}
                                <Text size="xs">
                                    {pageInfoFetchStatus === 'success'
                                        ? messages.create.inform.pageInfoFetched
                                        : pageInfoFetchStatus === 'error'
                                            ? messages.create.error.cannotgetogp
                                            : messages.create.inform.pageInfoDescription}
                                </Text>
                            </Group>

                        </Input.Wrapper>

                        <TagsInput
                            data={[]}
                            value={tags}
                            onChange={(newTags) => {
                                const filtered = newTags.map(tag => tag.replace(/#/g, ""));
                                setTags(filtered);
                            }}
                            label={messages.create.field.tag.title}
                            description={messages.create.field.tag.description}
                            placeholder={messages.create.field.tag.placeholder}
                            maxTags={10}
                            maxLength={25}
                            disabled={!activeDid || isSubmit}
                            leftSection={<Tag size={16} />}
                            clearable
                            styles={{ input: { fontSize: 16 } }}
                        />

                        <TagSuggestion
                            tags={myTag && myTag.length > 0 ? myTag : tagRanking.map(t => t.tag)}
                            selectedTags={tags}
                            setTags={setTags}
                        />

                        <Tabs value={activeTab} onChange={setActiveTab}>
                            <Tabs.List>
                                <Tabs.Tab value="ja">{messages.create.tab.ja}</Tabs.Tab>
                                <Tabs.Tab value="en">{messages.create.tab.en}</Tabs.Tab>
                            </Tabs.List>

                            <Tabs.Panel value="ja">
                                <TextInput
                                    label={messages.create.field.title.title}
                                    placeholder={messages.create.field.title.placeholder}
                                    description={messages.create.field.title.description}
                                    error={titleError}
                                    value={comments.find((c) => c.lang === "ja")?.title || ""}
                                    maxLength={50}
                                    onChange={(e) => handleChange("ja", "title", e.currentTarget.value)}
                                    withAsterisk
                                    disabled={!activeDid || isSubmit}
                                    styles={{ input: { fontSize: 16 } }}
                                />
                                <Textarea
                                    label={messages.create.field.comment.title}
                                    description={messages.create.field.comment.description}
                                    placeholder={messages.create.field.comment.placeholder}
                                    value={comments.find((c) => c.lang === "ja")?.comment || ""}
                                    maxLength={2000}
                                    autosize
                                    disabled={!activeDid || isSubmit}
                                    onChange={(e) => handleChange("ja", "comment", e.currentTarget.value)}
                                    styles={{ input: { fontSize: 16 } }}
                                />
                            </Tabs.Panel>

                            <Tabs.Panel value="en">
                                <TextInput
                                    label={messages.create.field.title.title}
                                    placeholder={messages.create.field.title.placeholder}
                                    description={messages.create.field.title.description}
                                    error={titleError}
                                    value={comments.find((c) => c.lang === "en")?.title || ""}
                                    maxLength={50}
                                    onChange={(e) => handleChange("en", "title", e.currentTarget.value)}
                                    withAsterisk
                                    disabled={!activeDid || isSubmit}
                                    styles={{ input: { fontSize: 16 } }}
                                />
                                <Textarea
                                    label={messages.create.field.comment.title}
                                    description={messages.create.field.comment.description}
                                    placeholder={messages.create.field.comment.placeholder}
                                    value={comments.find((c) => c.lang === "en")?.comment || ""}
                                    maxLength={2000}
                                    autosize
                                    disabled={!activeDid || isSubmit}
                                    onChange={(e) => handleChange("en", "comment", e.currentTarget.value)}
                                    styles={{ input: { fontSize: 16 } }}
                                />
                            </Tabs.Panel>
                        </Tabs>

                        <Group justify={activeDid && aturi ? "right" : "space-between"}>
                            {activeDid ? (
                                <>
                                    {!aturi && (
                                        <Stack gap="xs" mb="sm">
                                            {capabilityStatus === 'ready' && (
                                                <Switch
                                                    label={
                                                        <Group gap={6} align="center">
                                                            <Lock size={15} />
                                                            <Text size="sm" fw={500}>{messages.create?.field?.saveToPrivate?.title || '自分のみに保存'}</Text>
                                                        </Group>
                                                    }
                                                    description={messages.create?.field?.saveToPrivate?.description || '全体や検索には公開せず、ご自身のPDS内にのみ保存します'}
                                                    checked={isPrivate}
                                                    color="indigo"
                                                    onChange={(e) => {
                                                        const checked = e.currentTarget.checked;
                                                        setIsPrivate(checked);
                                                        if (checked && urlError === messages.create?.error?.blockUrl) {
                                                            setUrlError(null);
                                                        }
                                                    }}
                                                />
                                            )}
                                            <Group gap="md">
                                                <Switch
                                                    label={messages.create.field.posttobluesky.title}
                                                    description={messages.create.field.posttobluesky.description}
                                                    checked={isPostToBluesky}
                                                    onChange={(e) => setIsPostToBluesky(e.currentTarget.checked)}
                                                />
                                                <Switch
                                                    label={messages.create.field.useOriginalLink.title}
                                                    description={
                                                        isPrivate
                                                            ? (messages.create?.field?.useOriginalLink?.privateDescription || "プライベートブックマークでは常にオリジナルのリンク先が使用されます")
                                                            : messages.create.field.useOriginalLink.description
                                                    }
                                                    checked={isPrivate || isUseOriginalLink}
                                                    disabled={!isPostToBluesky || isPrivate}
                                                    onChange={(e) => setIsUseOriginalLink(e.currentTarget.checked)}
                                                />
                                            </Group>
                                        </Stack>
                                    )}
                                    <Button
                                        ml="auto"
                                        leftSection={<BookmarkPlus size={16} />}
                                        onClick={handleSubmit}
                                        loading={isSubmit}
                                        disabled={!activeDid || isSubmit}
                                    >
                                        {messages.create.button.regist}
                                    </Button>
                                </>
                            ) : (
                                <>
                                    <Text>{messages.create.inform.needlogin}</Text>
                                    <Button onClick={() => setLoginOpened(true)} variant="default">
                                        {messages.login.title}
                                    </Button>

                                    <Modal
                                        opened={loginOpened}
                                        onClose={() => setLoginOpened(false)}
                                        size="md"
                                        title={messages.login.titleDescription}
                                        closeOnClickOutside={false}
                                        centered
                                    >
                                        <Authentication lang={locale} />
                                    </Modal>
                                </>
                            )}
                        </Group>
                    </Stack>
                </Box>
            </Stack>


        </Container>
    );
}
