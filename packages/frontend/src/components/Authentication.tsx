"use client";
import { resolveHandleViaDoH, resolveHandleViaHttp } from '@/logic/HandleDidredolver';
import { useXrpcAgentStore } from "@/state/XrpcAgent";
import {
  Anchor,
  Button,
  Group,
  Stack,
  Autocomplete,
  Title,
  Checkbox,
  Text,
  Divider,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { X, Bookmark } from 'lucide-react';
import { useMessages } from 'next-intl';
import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import Link from 'next/link';
import { FaBluesky } from "react-icons/fa6";
import { useTopLoader } from 'nextjs-toploader';
import { AtPassportIcon } from '@atpassport/client/ui';
import { setAtpstateCookie, AtPassportUI } from '@atpassport/client';
import { getAtPassport } from '@/logic/HandleAtPassport';

const AGREE_TERMS_KEY = 'rito_agree_terms';
const AGREE_TERMS_EVENT = 'rito_agree_terms_changed';

function subscribeAgreeTerms(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(AGREE_TERMS_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(AGREE_TERMS_EVENT, callback);
  };
}

function getAgreeTermsSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(AGREE_TERMS_KEY) === 'true';
}

function redirectTo(url: string) {
  const parsed = new URL(url, window.location.origin);
  const isLocalDevHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (
    (parsed.protocol !== 'https:' && !isLocalDevHttp) ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error('Unsafe redirect URL');
  }
  window.location.assign(parsed.href);
}

function isInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function Authentication({ lang = 'ja' }: Readonly<{ lang?: string }>) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isBlueskyLoading, setIsBlueskyLoading] = useState<boolean>(false);
  const [isAtPassportLoading, setIsAtPassportLoading] = useState<boolean>(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const publicAgent = useXrpcAgentStore(state => state.publicAgent);
  const setIsLoginProcess = useXrpcAgentStore(state => state.setIsLoginProcess);
  const checked = useSyncExternalStore(subscribeAgreeTerms, getAgreeTermsSnapshot, () => false);

  const handleCheckedChange = (val: boolean) => {
    localStorage.setItem(AGREE_TERMS_KEY, val.toString());
    window.dispatchEvent(new Event(AGREE_TERMS_EVENT));
  };
  const handle = useXrpcAgentStore(state => state.handle);
  const setHandle = useXrpcAgentStore(state => state.setHandle);
  const messages = useMessages();
  const loader = useTopLoader();
  const didResetRef = useRef(false);

  // ブラウザバック対策: マウント時に通知をクリアし、ロード状態をリセット
  useEffect(() => {
    if (didResetRef.current) return;
    didResetRef.current = true;
    notifications.clean();
    if (loader) {
      loader.done();
    }
    setIsBlueskyLoading(false);
    setIsAtPassportLoading(false);
    setIsLoginProcess(false);
  }, [loader, setIsLoginProcess]); // 初回表示時のみ実行

  const form = useForm({
    initialValues: {
      handle: handle || '',
    },

    validate: {
      handle: (val) => {
        if (/\s/.test(val)) {
          return messages.login.error.whitespace;
        }
        if (!val.includes('.')) {
          return messages.login.error.notdomain;
        }
        if (!/^[\x00-\x7F]+$/.test(val)) {
          return messages.login.error.multibyte;
        }
        return null;
      },
    },
  });

  async function performLogin(values: { handle: string }, prompt?: "none" | "login" | "consent" | "select_account" | "create") {
    setIsBlueskyLoading(true);

    notifications.show({
      id: 'login-process',
      title: messages.login.title,
      message: messages.login.didresolve,
      loading: true,
      autoClose: false
    });


    try {
      if (prompt !== 'create') {
        try {
          //　HTTP 解決
          await resolveHandleViaHttp(values.handle);
        } catch (e) {
          console.warn('HTTP resolve failed, trying DoH:', e);
          try {
            // DoH 解決
            await resolveHandleViaDoH(values.handle);
          } catch (error_) {
            console.error('DoH resolve failed:', error_);
            // 両方ダメなら通知出して終了
            notifications.update({
              id: 'login-process',
              title: 'Error',
              message: messages.login.error.invalidhandle,
              color: 'red',
              loading: false,
              autoClose: true,
              icon: <X />
            });
            setIsBlueskyLoading(false);
            return;
          }
        }
        setHandle(values.handle)
      }

    } catch (e) {
      // 想定外の例外キャッチ
      console.error('resolveFromIdentity unexpected error:', e);
      notifications.update({
        id: 'login-process',
        title: 'Error',
        message: 'Unexpected Error:' + e,
        color: 'red',
        loading: false,
        autoClose: true,
        icon: <X />
      });
      setIsBlueskyLoading(false);
      return;
    }

    const message = messages.login.redirect

    notifications.update({
      id: 'login-process',
      title: messages.login.title,
      message: message,
      color: 'blue',
      loading: true,
      autoClose: false
    });

    try {
      const returnTo = window.location.href;

      loader.start()
      setIsLoginProcess(true)
      const cleanHandle = values.handle.replace(/^@/, ''); // 先頭の@を除去
      if (prompt !== 'create') {
        setHandle(cleanHandle);
      }

      const csrf = await fetch("/api/csrf").then(r => r.json());
      loader.start()
      const res = await fetch("/api/oauth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          handle: cleanHandle,
          returnTo,
          csrf: csrf.csrfToken,
          prompt,
        }),
      });

      if (!res.ok) {
        throw new Error("OAuth login failed");
      }

      const { url } = await res.json();
      redirectTo(url);

    } catch (e) {
      notifications.update({
        id: 'login-process',
        title: 'Error',
        message: 'Unexpected Error:' + e,
        color: 'red',
        loading: false,
        autoClose: true,
        icon: <X />
      });
      loader.done()
      setIsBlueskyLoading(false);
    } finally {
      //なにもしない
    }

  }

  async function performAtPassportLogin() {
    if (isInIframe()) {
      return;
    }

    setIsAtPassportLoading(true);

    try {
      const atp = getAtPassport({ lang: lang as 'ja' | 'en' });

      const fallback = async () => {
        notifications.show({
          id: 'atpassport-login-process',
          title: AtPassportUI[lang === 'ja' ? 'ja' : 'en'].title,
          message: messages.login.redirect,
          loading: true,
          autoClose: false
        });

        // AtPassport へのリダイレクト URL を生成
        // ここでは mode: 'bypass' を使用せず、ハンドル取得・解決を AtPassport に委ねる
        // また、戻り先の URL をカスタムパラメータとして渡す
        const { url, atpstate } = atp.generateAuthUrl({ returnTo: window.location.href });

        setAtpstateCookie(atpstate, window.location.protocol === 'http:' && window.location.hostname === 'localhost'
          ? { name: 'atpstate', secure: false }
          : undefined);

        redirectTo(url);
        // リダイレクトまで待機
        await new Promise(() => {});
        return null;
      };

      const assistResult = await atp.requestHandleAssist({
        targetInput: inputRef.current ?? undefined,
        fallback,
      });

      const targetHandle = assistResult?.username || (assistResult as { handle?: string } | null | undefined)?.handle;
      if (targetHandle) {
        const cleanHandle = targetHandle.replace(/^@/, '');
        form.setFieldValue("handle", cleanHandle);
        form.clearFieldError("handle");
        setHandle(cleanHandle);
        setSuggestions([]);
        await performLogin({ handle: cleanHandle });
      }
    } catch (e) {
      notifications.update({
        id: 'atpassport-login-process',
        title: 'Error',
        message: 'Unexpected Error:' + e,
        color: 'red',
        loading: false,
        autoClose: true,
        icon: <X />
      });
      loader.done();
    } finally {
      setIsAtPassportLoading(false);
    }
  }

  async function handleSubmit(values: typeof form.values) {
    await performLogin(values);
  }

  const tosLink = (
    <Link
      href={`/${lang}/tos`}
      target="_blank"
      rel="noopener noreferrer"
      style={{ color: 'var(--mantine-color-blue-filled)', textDecoration: 'none', fontWeight: 500 }}
    >
      {messages.header.termofuse}
    </Link>
  );

  const privacyLink = (
    <Link
      href={`/${lang}/privacy`}
      target="_blank"
      rel="noopener noreferrer"
      style={{ color: 'var(--mantine-color-blue-filled)', textDecoration: 'none', fontWeight: 500 }}
    >
      {messages.header.privacypolicy}
    </Link>
  );


  const handleInput = async (event: React.InputEvent<HTMLInputElement>) => {
    const val = event.currentTarget.value;
    if (!val) {
      setSuggestions([]);
      return;
    }

    try {
      const res = await publicAgent.get("app.bsky.actor.searchActorsTypeahead", {
        params: {
          q: val,
          limit: 5,
        },
      });

      if (res.ok) {
        // actor.handle を候補として表示
        setSuggestions(res.data.actors.map((a) => a.handle));
      }
    } catch (err) {
      console.error("searchActorsTypeahead error", err);
    }
  };

  return (
    <form onSubmit={form.onSubmit(handleSubmit)}>
      <Stack gap="xl" py="sm">
        <Stack gap={0} align="center">
          <Group gap="xs">
            <Bookmark size={28} color="var(--mantine-color-blue-filled)" />
            <Title order={2} style={{ letterSpacing: '-0.5px', fontWeight: 700 }}>{messages.title}</Title>
          </Group>
          <Text size="xs" style={{ color: 'light-dark(rgba(0, 0, 0, 0.7), rgba(255, 255, 255, 0.7))', textTransform: 'uppercase', letterSpacing: '1px' }} fw={500}>
            {messages.login.titleDescription}
          </Text>
        </Stack>

        <Stack gap="md">
          <Checkbox
            checked={checked}
            onChange={(event) => handleCheckedChange(event.currentTarget.checked)}
            size="xs"
            label={
              <Text size="xs" style={{ color: 'light-dark(#000000, #ffffff)' }}>
                {messages.login.field.agree.title} {tosLink} {privacyLink}
              </Text>
            }
          />

          <Stack gap="md">
            <Autocomplete
              ref={inputRef}
              label={messages.login.field.handle.title}
              placeholder={messages.login.field.handle.placeholder}
              value={form.values.handle}
              disabled={isBlueskyLoading || isAtPassportLoading}
              leftSection="@"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              onChange={(value) => {
                form.setFieldValue("handle", value);
                setSuggestions([]);
              }}
              error={form.errors.handle}
              onInput={handleInput}
              data={suggestions}
              size="sm"
            />
            <Button
              type="submit"
              radius="md"
              color="blue.7"
              loading={isBlueskyLoading}
              disabled={!checked || isAtPassportLoading}
              leftSection={<FaBluesky size={22} />}
              fullWidth
            >
              {messages.login.button.login}
            </Button>
          </Stack>

          <Divider label={lang === 'ja' ? 'または' : 'OR'} labelPosition="center" my="xs" />

          <Stack gap="sm">
            <Button
              variant="outline"
              color="blue.7"
              radius="md"
              loading={isAtPassportLoading}
              disabled={!checked || isBlueskyLoading}
              leftSection={<AtPassportIcon size={24} />}
              onClick={() => performAtPassportLogin()}
              fullWidth
            >
              {AtPassportUI[lang === 'ja' ? 'ja' : 'en'].title}
            </Button>
            <Text size="xs" style={{ color: 'light-dark(rgba(0, 0, 0, 0.7), rgba(255, 255, 255, 0.7))', textAlign: 'left' }}>
              {AtPassportUI[lang === 'ja' ? 'ja' : 'en'].description}
            </Text>
          </Stack>
        </Stack>

        <Group justify="center">
          <Anchor
            component="button"
            type="button"
            onClick={() => performLogin({ handle: 'https://bsky.social' }, 'create')}
            size="xs"
            disabled={!checked}
            style={{
              color: 'light-dark(rgba(0, 0, 0, 0.7), rgba(255, 255, 255, 0.7))',
              opacity: checked ? 1 : 0.5,
              cursor: checked ? 'pointer' : 'not-allowed',
              textDecoration: 'none'
            }}
          >
            {messages.login.create}
          </Anchor>
        </Group>
      </Stack>
    </form>
  );
}
