import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

/** 社内や自分自身を指す住所。利用者が入れたURLでここへ行かせない */
const blocked = new net.BlockList();
for (const [addr, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(addr, bits, 'ipv4');

/** 公開されている普通の住所だけを通す */
export function isPublicAddress(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) return !blocked.check(ip, 'ipv4');
  if (kind !== 6) return false;
  // IPv6 は公開用の 2000::/3 だけ許可し、IPv4 を包んだ形式（6to4・Teredo）と文書用は断る
  const v6 = new net.BlockList();
  v6.addSubnet('2000::', 3, 'ipv6');
  const bad = new net.BlockList();
  bad.addSubnet('2002::', 16, 'ipv6');
  bad.addSubnet('2001::', 32, 'ipv6');
  bad.addSubnet('2001:db8::', 32, 'ipv6');
  return v6.check(ip, 'ipv6') && !bad.check(ip, 'ipv6');
}

export class FetchError extends Error {}

export function checkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchError('URLの形が正しくありません');
  }
  if (url.protocol !== 'https:') throw new FetchError('https:// で始まるURLだけ使えます');
  if (url.username || url.password) throw new FetchError('ユーザー名入りのURLは使えません');
  if (url.port && url.port !== '443') throw new FetchError('このURLは使えません');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !isPublicAddress(host)) throw new FetchError('このURLは使えません');
  return url;
}

/** 名前を調べた結果を検査し、その住所へそのまま接続する（調べた後のすり替えを防ぐ） */
const guardedLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const ok = addresses.filter((a) => isPublicAddress(a.address));
    if (ok.length === 0 || ok.length !== addresses.length) {
      return callback(new FetchError('このURLは使えません'), '', 0);
    }
    if (options.all) {
      (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, ok);
    } else {
      callback(null, ok[0].address, ok[0].family);
    }
  });
};

export interface Fetched {
  body: Buffer;
  contentType: string;
}

function once(url: URL): Promise<Fetched | { redirect: string }> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        lookup: guardedLookup,
        headers: {
          accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.5',
          'accept-encoding': 'gzip, br',
          'user-agent': 'NewsSokuhoKun/7.0 (RSS reader)',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ redirect: new URL(res.headers.location, url).href });
        }
        if (status !== 200) {
          res.resume();
          return reject(new FetchError(`配信元が応答しませんでした（${status}）`));
        }
        const enc = res.headers['content-encoding'];
        const stream =
          enc === 'gzip' || enc === 'deflate' ? res.pipe(zlib.createUnzip())
          : enc === 'br' ? res.pipe(zlib.createBrotliDecompress())
          : res;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            req.destroy();
            reject(new FetchError('データが大きすぎます'));
            return;
          }
          chunks.push(c);
        });
        stream.on('end', () =>
          resolve({ body: Buffer.concat(chunks), contentType: res.headers['content-type'] ?? '' }),
        );
        stream.on('error', reject);
        res.on('error', reject);
      },
    );
    const timer = setTimeout(() => req.destroy(new FetchError('時間内に応答がありませんでした')), TIMEOUT_MS);
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
  });
}

export async function safeFetch(raw: string): Promise<Fetched> {
  let url = checkUrl(raw);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const res = await once(url);
    if (!('redirect' in res)) return res;
    url = checkUrl(res.redirect);
  }
  throw new FetchError('転送が多すぎます');
}
