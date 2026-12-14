const API = 'https://commons.wikimedia.org/w/api.php';
const AGENT = 'CloudflareMusicPlayer/1.0 (https://github.com/ytzt/music)';
const ID = /^[1-9]\d{0,9}$/;
const FORMATS: Record<string, readonly string[]> = {
  ogg: ['audio/ogg', 'application/ogg'], oga: ['audio/ogg', 'application/ogg'],
  opus: ['audio/ogg', 'audio/opus', 'application/ogg'], mp3: ['audio/mpeg', 'audio/mp3'],
  wav: ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'],
  flac: ['audio/flac', 'audio/x-flac'], m4a: ['audio/mp4', 'audio/x-m4a'],
};

interface CommonsPage {
  ns: number;
  pageid: number;
  index?: number;
  title: string;
  imageinfo?: {
    url: string;
    mime: string;
    mediatype: string;
    extmetadata?: Record<string, { value: string }>;
  }[];
}

interface QueryResult {
  batchcomplete?: boolean;
  error?: { code: string };
  query?: { pages: CommonsPage[] };
}

function error(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

async function pages(selection: Record<string, string>): Promise<CommonsPage[] | Response> {
  const query = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo',
    iiprop: 'url|mime|mediatype|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName|Restrictions',
    ...selection,
  });
  const upstream = await fetch(`${API}?${query}`, { headers: { 'User-Agent': AGENT }, redirect: 'error' });
  if (!upstream.ok) {
    await upstream.body?.cancel();
    return error(`Wikimedia Commons HTTP ${upstream.status}`, upstream.status === 429 ? 429 : 502);
  }
  const result = await upstream.json() as QueryResult;
  if (result.error || result.batchcomplete !== true) return error('Wikimedia Commons query failed', 502);
  // The search generator omits `query` entirely for zero hits.
  return result.query?.pages ?? [];
}

function recording(page: CommonsPage) {
  const info = page.imageinfo?.[0];
  if (page.ns !== 6 || !ID.test(String(page.pageid)) || info?.mediatype !== 'AUDIO') return;
  const metadata = info.extmetadata;
  const license = metadata?.LicenseShortName?.value;
  // Enforce the rights policy at lookup time too: an arbitrary Commons page ID is not a download grant.
  if ((license !== 'Public domain' && license !== 'CC0') || metadata?.Restrictions?.value) return;
  const file = new URL(info.url);
  if (file.origin !== 'https://upload.wikimedia.org' || file.username || file.password ||
      !/^\/wikipedia\/commons\/[a-f0-9]\/[a-f0-9]{2}\/[^/]+$/.test(file.pathname)) return;
  const ext = file.pathname.split('.').pop()?.toLowerCase();
  const formats = ext && Object.hasOwn(FORMATS, ext) && FORMATS[ext];
  if (!ext || !formats || !formats.includes(info.mime)) return;
  return { file, ext, formats, license, artist: metadata?.Artist?.value, name: page.title.replace(/^File:/, '').replace(/\.[^.]+$/, '') };
}

// Artist metadata is formatted HTML; expose text, not the attribution markup, to clients.
function artistText(value: string) {
  return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();
}

function route(action: string, id: string) {
  return `/api/proxy?proxy_server=catalog&types=${action}&id=${id}`;
}

export async function catalog(params: URLSearchParams, range: string | null = null): Promise<Response> {
  const action = params.get('types');
  try {
    if (action === 'search') {
      const keyword = (params.get('name') ?? '').trim();
      if (!keyword || keyword.length > 200) return error('Expected a search term of 1–200 characters', 400);
      const count = Math.min(50, Math.max(1, Math.trunc(Number(params.get('count') ?? 30)) || 30));
      const found = await pages({ generator: 'search', gsrnamespace: '6', gsrlimit: String(count),
        gsrsearch: `intitle:"${keyword.replace(/["\\\p{Cc}]/gu, ' ')}" haslicense:unrestricted filetype:audio` });
      if (found instanceof Response) return found;
      const songs = [];
      for (const page of found.sort((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
        const track = recording(page);
        if (!track) continue;
        const id = String(page.pageid);
        const artist = track.artist && artistText(track.artist);
        songs.push({ id, name: track.name, artist: artist ? [artist] : [], album: 'Wikimedia Commons',
          source: 'catalog', pic_id: id, lyric_id: id, ext: track.ext, license: track.license,
          sourceUrl: `https://commons.wikimedia.org/?curid=${id}` });
      }
      return Response.json(songs);
    }

    if (!action || !['pic', 'lyric', 'url', 'media', 'download'].includes(action)) return error('Unknown catalog action', 400);
    const id = params.get('id') ?? '';
    if (!ID.test(id)) return error('Invalid Commons page ID', 400);
    if (action === 'pic') return Response.json({ url: null });
    if (action === 'lyric') return Response.json({ lyric: '', tlyric: '' });
    if (range !== null && (range.length > 64 || !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))) return error('Expected one byte range', 416);

    const found = await pages({ pageids: id });
    if (found instanceof Response) return found;
    const track = found[0] && String(found[0].pageid) === id && recording(found[0]);
    if (!track) return error('No eligible public-domain audio for this ID', 404);
    if (action === 'url') return Response.json({ url: route('media', id), downloadUrl: route('download', id), ext: track.ext });

    const requestHeaders = new Headers({ 'User-Agent': AGENT, 'Accept-Encoding': 'identity' });
    if (range !== null) requestHeaders.set('Range', range);
    const audio = await fetch(track.file, { headers: requestHeaders, redirect: 'error' });
    const headers = new Headers({ 'X-Content-Type-Options': 'nosniff' });
    const contentRange = audio.headers.get('Content-Range');
    if (contentRange) headers.set('Content-Range', contentRange);
    if (audio.status === 416) {
      await audio.body?.cancel();
      return new Response(null, { status: 416, headers });
    }
    const mime = audio.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if ((audio.status !== 200 && audio.status !== 206) || !mime || !track.formats.includes(mime)) {
      await audio.body?.cancel();
      return error(`Wikimedia audio unavailable (HTTP ${audio.status})`, audio.status === 404 ? 404 : 502);
    }
    headers.set('Content-Type', track.formats[0]);
    headers.set('Link', `<https://commons.wikimedia.org/?curid=${id}>; rel="describedby"`);
    for (const header of ['Accept-Ranges', 'Content-Length', 'ETag', 'Last-Modified']) {
      const value = audio.headers.get(header);
      if (value) headers.set(header, value);
    }
    if (action === 'download') {
      const filename = encodeURIComponent(`${track.name}.${track.ext}`.replace(/[/\\]/g, '_'))
        .replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16)}`);
      headers.set('Content-Disposition', `attachment; filename="commons-${id}.${track.ext}"; filename*=UTF-8''${filename}`);
    }
    return new Response(audio.body, { status: audio.status, headers });
  } catch {
    return error('Wikimedia Commons is unavailable', 502);
  }
}
