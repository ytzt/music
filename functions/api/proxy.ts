import { catalog } from '../_lib/catalog';

// Only the open catalog serves downloads. GD音乐台 permits playback, not redistribution.
export const onRequestGet = async ({ request, env }: { request: Request; env: { API_BASE_URL?: string } }) => {
  const params = new URL(request.url).searchParams;
  const kind = params.get('types');
  const source = params.get('source');
  try {
    if (source === 'catalog' || params.get('proxy_server') === 'catalog') {
      return await catalog(params, request.headers.get('Range'));
    }
    if (kind === 'playlist' && source === 'netease') {
      const id = params.get('id') || '';
      if (!/^\d+$/.test(id)) return Response.json({ error: '无效歌单 ID' }, { status: 400 });
      const r = await fetch(`https://music.163.com/api/v6/playlist/detail?id=${id}`);
      if (!r.ok) return Response.json({ error: '歌单服务不可用' }, { status: r.status });
      return Response.json(await r.json());
    }
    if (!source || !['netease', 'joox', 'bilibili'].includes(source) || !kind || !['search', 'url', 'pic', 'lyric'].includes(kind)) {
      return Response.json({ error: '此音源或操作当前不支持' }, { status: 400 });
    }
    const upstream = new URL(env.API_BASE_URL || 'https://music-api.gdstudio.xyz/api.php');
    for (const key of ['types', 'source', 'id', 'br', 'name', 'count', 'size']) {
      const value = params.get(key);
      if (value !== null) upstream.searchParams.set(key, value);
    }
    const response = await fetch(upstream);
    if (!response.ok) return Response.json({ error: `音源返回 HTTP ${response.status}` }, { status: response.status });
    const data: unknown = await response.json();
    if (kind === 'search' && !Array.isArray(data)) return Response.json({ error: '音源未返回搜索列表' }, { status: 502 });
    if (kind === 'url') {
      if (!data || typeof data !== 'object' || !('url' in data) || typeof data.url !== 'string' || !data.url) {
        return Response.json({ error: '此录音暂无可用播放地址' }, { status: 404 });
      }
      const media = new URL(data.url);
      if (media.protocol === 'http:') media.protocol = 'https:';
      if (media.protocol !== 'https:') return Response.json({ error: '无效媒体地址' }, { status: 502 });
      return Response.json({ url: media.href, br: 'br' in data ? data.br : undefined, downloadUrl: null });
    }
    return Response.json(data);
  } catch {
    return Response.json({ error: '上游音乐服务不可用' }, { status: 502 });
  }
};
