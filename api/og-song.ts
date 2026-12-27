// Vercel 서버리스 함수 — 곡 짧은 주소(/m/{코드}) 전용.
// 카카오톡 등 미리보기 수집기는 자바스크립트를 실행하지 않으므로, 앱의 index.html 을 받아
// og:title 을 곡 제목으로 바꿔 돌려준다. 화면은 그대로 SPA 가 /m/{코드} 를 받아 곡을 연다.
// 코드는 곡 문서 id 의 앞부분(기본 6자). songs 는 공개 읽기 규칙이라 키 없이 조회한다.

const FIREBASE_PROJECT_ID = 'symusic-7f651';
const DOCS = `projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const CARD_DESCRIPTION = 'SY Music 말씀적용찬양';

interface Req {
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, string | string[] | undefined>;
}
interface Res {
  status(code: number): Res;
  setHeader(name: string, value: string): void;
  send(body: string): void;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

async function findSongTitle(code: string): Promise<string | null> {
  const ref = (id: string) => ({ referenceValue: `${DOCS}/songs/${id}` });
  const body = {
    structuredQuery: {
      from: [{ collectionId: 'songs' }],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            { fieldFilter: { field: { fieldPath: '__name__' }, op: 'GREATER_THAN_OR_EQUAL', value: ref(code) } },
            { fieldFilter: { field: { fieldPath: '__name__' }, op: 'LESS_THAN', value: ref(`${code}~`) } },
          ],
        },
      },
      limit: 1,
    },
  };
  const r = await fetch(`https://firestore.googleapis.com/v1/${DOCS}:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) return null;
  const rows = (await r.json()) as Array<{ document?: { fields?: { title?: { stringValue?: string } } } }>;
  return rows.find((row) => row.document)?.document?.fields?.title?.stringValue?.trim() || null;
}

export default async function handler(req: Req, res: Res) {
  const raw = req.query.code;
  const code = (Array.isArray(raw) ? raw[0] : raw) ?? '';
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'www.symusic.win');

  const page = await fetch(`https://${host}/index.html`);
  let html = await page.text();

  const title = /^[A-Za-z0-9]{4,20}$/.test(code) ? await findSongTitle(code).catch(() => null) : null;
  if (title) {
    const t = escapeHtml(title);
    const d = escapeHtml(CARD_DESCRIPTION);
    html = html
      .replace(/<title>[^<]*<\/title>/, `<title>${t} - SY Music</title>`)
      .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${t}$2`)
      .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${d}$2`)
      .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${d}$2`);
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400');
  res.status(200).send(html);
}
