#!/usr/bin/env node
/**
 * [Optional Fallback for Web-Only Console Forms] Zero-dependency Chrome DevTools Protocol (CDP) + Node.js WebSocket Store Draft Injector.
 * For standard release metadata, prefer platform-specific official API scripts; use this fallback only for
 * web forms lacking official APIs (MCP-driven sessions for low-frequency forms, local scripts for recurring drafts).
 * Attaches to an already-authenticated Chrome session (--remote-debugging-port=9222),
 * validates store-metadata.json limits, fills React/Angular controlled store inputs,
 * saves as DRAFT (strictly enforcing the R4 human final-submit boundary), and captures PNG receipts.
 */
import * as fs from 'fs';
import * as path from 'path';

export interface LocaleStoreMetadata {
  locale: string;
  title: string;
  subtitle?: string;
  keywords?: string;
  shortDescription?: string;
  whatsNew: string;
  description?: string;
}

// Also blocks localized Chinese submit button labels (\u63d0\u4ea4\u4ee5\u4f9b\u5ba1\u6838 / \u63d0\u4ea4\u5ba1\u6838)
const BANNED_SUBMIT_PATTERNS = [
  /submit[\s_-]*for[\s_-]*review/i,
  /send[\s_-]*for[\s_-]*review/i,
  /\u63d0\u4ea4\u4ee5\u4f9b\u5ba1\u6838/,
  /\u63d0\u4ea4\u5ba1\u6838/,
];

export function validateStoreMetadata(
  entries: LocaleStoreMetadata[],
  store: 'apple' | 'google' = 'apple'
): void {
  for (const item of entries) {
    if ([...item.title].length > 30) throw new Error(`[STORE-LIMIT] [${item.locale}] title exceeds 30 chars`);
    if (item.description !== undefined && [...item.description].length > 4000) {
      throw new Error(`[STORE-LIMIT] [${item.locale}] description exceeds 4000 chars`);
    }
    if (store === 'apple') {
      if (item.subtitle !== undefined && [...item.subtitle].length > 30) {
        throw new Error(`[STORE-LIMIT] [${item.locale}] subtitle exceeds 30 chars`);
      }
      if (item.keywords !== undefined && [...item.keywords].length > 100) {
        throw new Error(`[STORE-LIMIT] [${item.locale}] keywords exceed 100 chars`);
      }
      if ([...item.whatsNew].length > 4000) {
        throw new Error(`[STORE-LIMIT] [${item.locale}] whatsNew exceeds 4000 chars`);
      }
    } else {
      if (item.shortDescription !== undefined && [...item.shortDescription].length > 80) {
        throw new Error(`[STORE-LIMIT] [${item.locale}] shortDescription exceeds 80 chars`);
      }
      if ([...item.whatsNew].length > 500) {
        throw new Error(`[STORE-LIMIT] [${item.locale}] whatsNew exceeds 500 chars`);
      }
    }
  }
}

export function assertDraftOnlyAction(selectorOrLabel: string): void {
  if (BANNED_SUBMIT_PATTERNS.some((rx) => rx.test(selectorOrLabel))) {
    throw new Error(`[R4-SAFETY-BLOCK] Automated final review submission is strictly forbidden ("${selectorOrLabel}"). Draft only!`);
  }
}

async function createCdpSession(wsUrl: string) {
  const ws = new WebSocket(wsUrl);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', (err) => reject(err), { once: true });
  });
  let seq = 0;
  return {
    send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}): Promise<T> {
      const id = ++seq;
      return new Promise<T>((resolve, reject) => {
        const onMessage = (evt: MessageEvent) => {
          const msg = JSON.parse(String(evt.data));
          if (msg.id !== id) return;
          ws.removeEventListener('message', onMessage);
          msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result as T);
        };
        ws.addEventListener('message', onMessage);
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    close: () => ws.close(),
  };
}

export async function stageStoreMetadataViaCdp(
  port: number,
  metadataPath: string,
  receiptDir: string,
  draftActionSelector = 'button[data-action="save-draft"]'
): Promise<void> {
  assertDraftOnlyAction(draftActionSelector);
  const entries: LocaleStoreMetadata[] = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));

  const targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as Array<{ url: string; webSocketDebuggerUrl: string }>;
  const storeTab = targets.find((t) => /appstoreconnect\.apple\.com|play\.google\.com\/console/.test(t.url));
  if (!storeTab?.webSocketDebuggerUrl) {
    throw new Error(`No authenticated App Store Connect / Google Play Console tab found on CDP port ${port}.`);
  }

  const detectedStore = /play\.google\.com/.test(storeTab.url) ? 'google' : 'apple';
  validateStoreMetadata(entries, detectedStore);
  fs.mkdirSync(receiptDir, { recursive: true });

  const cdp = await createCdpSession(storeTab.webSocketDebuggerUrl);
  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    for (const item of entries) {
      const keywordsAssignment =
        detectedStore === 'apple' && item.keywords !== undefined
          ? `setControlledValue('[name="keywords"]', ${JSON.stringify(item.keywords)});`
          : '';
      const shortDescAssignment =
        detectedStore === 'google' && item.shortDescription !== undefined
          ? `setControlledValue('[name="shortDescription"]', ${JSON.stringify(item.shortDescription)});`
          : '';
      const evalRes = await cdp.send<{
        exceptionDetails?: { text?: string; exception?: { description?: string } };
      }>('Runtime.evaluate', {
        awaitPromise: true,
        expression: `(() => {
          const setControlledValue = (sel, val) => {
            const el = document.querySelector(sel);
            if (!el) throw new Error('Missing store field: ' + sel);
            const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, val);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          };
          const localeSel = '[data-locale="' + CSS.escape(${JSON.stringify(item.locale)}) + '"]';
          document.querySelector(localeSel)?.click();
          setControlledValue('[name="whatsNew"]', ${JSON.stringify(item.whatsNew)});
          ${keywordsAssignment}
          ${shortDescAssignment}
          const saveBtn = document.querySelector(${JSON.stringify(draftActionSelector)});
          if (!saveBtn) throw new Error('Missing draft action button: ' + ${JSON.stringify(draftActionSelector)});
          saveBtn.click();
          return true;
        })()`,
      });
      if (evalRes.exceptionDetails) {
        const detail =
          evalRes.exceptionDetails.exception?.description ||
          evalRes.exceptionDetails.text ||
          'Unknown Runtime.evaluate error';
        throw new Error(`[CDP-EVAL-ERROR] [${item.locale}] ${detail}`);
      }

      const shot = await cdp.send<{ data: string }>('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      fs.writeFileSync(path.join(receiptDir, `store-draft-${item.locale}.png`), Buffer.from(shot.data, 'base64'));
    }
  } finally {
    cdp.close();
  }
}

const isMain = typeof require !== 'undefined' ? require.main === module : Boolean(process.argv[1]?.endsWith('cdp-store-submit.ts'));
if (isMain) {
  if (process.argv.includes('--self-test')) {
    validateStoreMetadata(
      [
        {
          locale: 'en-US',
          title: 'Wildseen Nature Explorer',
          subtitle: 'AI Wildlife ID & Field Guide',
          keywords: 'nature,plant,bird,insect,hiking',
          whatsNew: 'Improved offline specimen sync and clustered map rendering.',
        },
      ],
      'apple'
    );
    validateStoreMetadata(
      [
        {
          locale: 'en-US',
          title: 'Wildseen Field Guide',
          shortDescription: 'AI wildlife identification and offline field logbook for outdoor explorers.',
          whatsNew: 'Improved offline specimen sync and clustered map rendering.',
        },
      ],
      'google'
    );
    let googleLimitBlocked = false;
    try {
      validateStoreMetadata(
        [
          {
            locale: 'en-US',
            title: 'Wildseen Field Guide',
            shortDescription: 'AI wildlife identification and offline field logbook.',
            whatsNew: 'a'.repeat(501),
          },
        ],
        'google'
      );
    } catch (err: unknown) {
      googleLimitBlocked = err instanceof Error && err.message.includes('[STORE-LIMIT]');
    }
    if (!googleLimitBlocked) throw new Error('Google Play 500-char whatsNew limit failed to trigger [STORE-LIMIT]!');

    let googleShortDescBlocked = false;
    try {
      validateStoreMetadata(
        [
          {
            locale: 'en-US',
            title: 'Wildseen Field Guide',
            shortDescription: 'x'.repeat(81),
            whatsNew: 'Bug fixes.',
          },
        ],
        'google'
      );
    } catch (err: unknown) {
      googleShortDescBlocked = err instanceof Error && err.message.includes('[STORE-LIMIT]');
    }
    if (!googleShortDescBlocked) throw new Error('Google Play 80-char shortDescription limit failed to trigger [STORE-LIMIT]!');

    const unifiedEntry: LocaleStoreMetadata[] = [
      {
        locale: 'en-US',
        title: 'Wildseen Field Guide',
        subtitle: 'AI Wildlife & Plant ID',
        keywords: 'wildlife,plant,bird,nature,hiking',
        shortDescription: 'AI wildlife identification and offline field logbook for outdoor explorers.',
        whatsNew: 'Improved offline specimen sync and clustered map rendering.',
        description: 'd'.repeat(4000),
      },
    ];
    validateStoreMetadata(unifiedEntry, 'apple');
    validateStoreMetadata(unifiedEntry, 'google');

    for (const store of ['apple', 'google'] as const) {
      let descLimitBlocked = false;
      try {
        validateStoreMetadata(
          [
            {
              locale: 'en-US',
              title: 'Wildseen Field Guide',
              whatsNew: 'Bug fixes.',
              description: 'd'.repeat(4001),
            },
          ],
          store
        );
      } catch (err: unknown) {
        descLimitBlocked = err instanceof Error && err.message.includes('[STORE-LIMIT]');
      }
      if (!descLimitBlocked) throw new Error(`${store} 4000-char description limit failed to trigger [STORE-LIMIT]!`);
    }

    let r4Blocked = false;
    try {
      assertDraftOnlyAction('Submit for Review');
    } catch (err: unknown) {
      r4Blocked = err instanceof Error && err.message.includes('[R4-SAFETY-BLOCK]');
    }
    if (!r4Blocked) throw new Error('R4 safety block failed to trigger [R4-SAFETY-BLOCK]!');

    let r4SelectorBlocked = false;
    try {
      assertDraftOnlyAction('button[data-action="submit-for-review"]');
    } catch (err: unknown) {
      r4SelectorBlocked = err instanceof Error && err.message.includes('[R4-SAFETY-BLOCK]');
    }
    if (!r4SelectorBlocked) throw new Error('R4 kebab-case selector block failed to trigger [R4-SAFETY-BLOCK]!');
    console.log('[PASS] cdp-store-submit self-test: Apple & Google Play constraints and R4 draft-only guard verified.');
  } else {
    const metaPath = process.argv[2] ?? 'docs/store/store-metadata.json';
    stageStoreMetadataViaCdp(Number(process.env.CDP_PORT ?? 9222), metaPath, '.harness/receipts').catch((err) => {
      console.error(err);
      process.exit(1);
    });
  }
}
