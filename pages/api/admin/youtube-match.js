// 「K's VOX - Topic」チャンネルから、曲名に合うYouTube動画の候補を探す(管理者専用)
import { handle, verifyRequest } from '../../../lib/firebaseAdmin';
import { KSVOX_TOPIC_CHANNEL } from '../../../lib/constants';

const API = 'https://www.googleapis.com/youtube/v3';
const SEARCH_LIMIT = 30; // 1回の照合で検索を使う曲数の上限(検索は1回100ポイント、1日10,000ポイントまで無料)

const norm = (s) => String(s || '').toLowerCase()
  .replace(/\(official.*?\)|\[official.*?\]|official audio|official video/g, '')
  .replace(/[^a-z0-9]/g, '');
const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function yt(path, params, key) {
  const qs = new URLSearchParams({ ...params, key });
  const r = await fetch(`${API}/${path}?${qs}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const reason = j?.error?.errors?.[0]?.reason || '';
    if (reason === 'quotaExceeded') throw Object.assign(new Error('今日のYouTube検索の上限に達しました。明日もう一度お試しください。'), { status: 429 });
    throw new Error('YouTubeへの問い合わせに失敗しました:' + (j?.error?.message || r.status));
  }
  return j;
}

// チャンネルの「アップロード動画」一覧をまとめて取得(安く済む方法)
async function channelVideos(key) {
  const list = [];
  let pageToken = '';
  const playlistId = 'UU' + KSVOX_TOPIC_CHANNEL.slice(2);
  for (let n = 0; n < 20; n++) {
    let j;
    try { j = await yt('playlistItems', { part: 'snippet', playlistId, maxResults: '50', ...(pageToken ? { pageToken } : {}) }, key); }
    catch (e) { if (e.status === 429) throw e; break; } // 一覧が取れないチャンネルの場合は検索だけで探す
    for (const it of j.items || []) {
      const id = it.snippet?.resourceId?.videoId;
      if (id) list.push({ videoId: id, title: decode(it.snippet.title) });
    }
    pageToken = j.nextPageToken;
    if (!pageToken) break;
  }
  return list;
}

function score(songTitle, videoTitle) {
  const a = norm(songTitle); const b = norm(videoTitle);
  if (!a || !b) return 0;
  if (a === b) return 100;
  // 副題の有無の違い(例:「Title-(Sub)」と「Title」)
  const base = norm(String(songTitle).split(/[-(]/)[0]);
  if (base.length >= 5 && (b === base || b.startsWith(base) || base.startsWith(b))) return 80;
  if (a.length >= 6 && (b.startsWith(a) || a.startsWith(b))) return 70;
  if (base.length >= 5 && b.includes(base)) return 60;
  return 0;
}


// ---- URLを貼って取り込む(チャンネルの一覧に新曲が載らない時用)----
// 貼られたアドレスを「再生リスト」と「動画」に分ける(改行・スペース・カンマ区切りでOK)
function parseUrls(text) {
  const playlistIds = new Set(); const videoIds = new Set(); const bad = [];
  for (const t of String(text || '').split(/[\s,、]+/).filter(Boolean)) {
    const pl = /[?&]list=([A-Za-z0-9_-]{10,})/.exec(t);
    const vd = /(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/.exec(t);
    if (pl && !/^RD/.test(pl[1])) playlistIds.add(pl[1]); // RD…は自動で作られるミックス(関係ない曲が混ざる)なので動画のほうを使う
    else if (vd) videoIds.add(vd[1]);
    else if (/^(PL|OLAK5uy_|UU|FL)[A-Za-z0-9_-]{8,}$/.test(t)) playlistIds.add(t);
    else if (/^[A-Za-z0-9_-]{11}$/.test(t)) videoIds.add(t);
    else bad.push(t.length > 60 ? t.slice(0, 60) + '…' : t);
  }
  return { playlistIds: [...playlistIds].slice(0, 30), videoIds: [...videoIds].slice(0, 200), bad };
}

// 再生リストの曲を、曲順どおりに取得
async function playlistVideos(playlistId, key) {
  const items = []; let skipped = 0; let pageToken = '';
  for (let n = 0; n < 6; n++) {
    const j = await yt('playlistItems', { part: 'snippet', playlistId, maxResults: '50', ...(pageToken ? { pageToken } : {}) }, key);
    for (const it of j.items || []) {
      const id = it.snippet?.resourceId?.videoId; const title = decode(it.snippet?.title);
      if (!id || /^(private|deleted) video$/i.test(title)) { skipped++; continue; }
      items.push({ videoId: id, title });
    }
    pageToken = j.nextPageToken;
    if (!pageToken) break;
  }
  return { items, skipped };
}

// 取得した動画から、すでに登録済みのものを除く
function splitFound(found, all) {
  const linked = new Set((all || []).map((s) => s.youtubeId).filter(Boolean));
  const seen = new Set(); const videos = []; const skipped = [];
  for (const v of found) {
    if (seen.has(v.videoId)) continue;
    seen.add(v.videoId);
    if (linked.has(v.videoId)) { skipped.push({ title: v.title, reason: '登録済み(同じ動画)' }); continue; }
    const same = (all || []).find((s) => norm(s.title) && norm(s.title) === norm(v.title));
    if (same) { skipped.push({ title: v.title, reason: `同じ曲名が登録済み(${same.title})` }); continue; }
    videos.push(v);
  }
  return { videos, skipped };
}

export default handle(async (req) => {
  await verifyRequest(req, { requireAdmin: true });
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new Error('サーバーの設定(YOUTUBE_API_KEY)が未登録です。');

  // URLを貼って取り込む
  if (req.body?.mode === 'urls') {
    const { playlistIds, videoIds, bad } = parseUrls(req.body?.urls);
    const notes = bad.map((t) => `アドレスとして読み取れませんでした:${t}`);
    if (!playlistIds.length && !videoIds.length) return { videos: [], skipped: [], notes: notes.length ? notes : ['アドレスが入っていません。'] };
    const found = [];
    for (const pid of playlistIds) {
      try {
        const got = await playlistVideos(pid, key);
        if (!got.items.length) notes.push(`再生リストに曲がありませんでした(非公開の可能性):${pid}`);
        if (got.skipped) notes.push(`非公開・削除済みの動画を${got.skipped}件とばしました(${pid})`);
        found.push(...got.items);
      } catch (e) { if (e.status === 429) throw e; notes.push(`再生リストを読み込めませんでした(${pid}):${e.message}`); }
    }
    for (let i = 0; i < videoIds.length; i += 50) {
      const chunk = videoIds.slice(i, i + 50);
      try {
        const j = await yt('videos', { part: 'snippet', id: chunk.join(',') }, key);
        const got = new Map((j.items || []).map((it) => [it.id, decode(it.snippet?.title)]));
        for (const id of chunk) {
          if (got.has(id)) found.push({ videoId: id, title: got.get(id) });
          else notes.push(`動画が見つかりませんでした(非公開・削除済み?):${id}`);
        }
      } catch (e) { if (e.status === 429) throw e; notes.push('動画を読み込めませんでした:' + e.message); }
    }
    const { videos, skipped } = splitFound(found, req.body?.allSongs);
    return { videos, skipped, notes, total: found.length };
  }

  const songs = (req.body?.songs || []).filter((s) => s && s.id && s.title);

  // 門弟アプリに未登録の曲(YouTubeにはあるが、どの曲とも結びつかないもの)
  if (req.body?.mode === 'unregistered') {
    const all = req.body?.allSongs || [];
    const linked = new Set(all.map((s) => s.youtubeId).filter(Boolean));
    const videos = await channelVideos(key);
    const seen = new Set();
    const list = videos.filter((v) => {
      if (linked.has(v.videoId) || seen.has(v.videoId)) return false;
      seen.add(v.videoId);
      // 曲名がほぼ同じ曲がすでに登録されていれば「登録済み」とみなす
      return !all.some((s) => score(s.title, v.title) >= 70);
    });
    return { videos: list, listed: videos.length };
  }

  if (!songs.length) return { results: [], searched: 0, remaining: 0 };

  const videos = await channelVideos(key);
  const results = [];
  const needSearch = [];
  for (const s of songs) {
    const cands = videos.map((v) => ({ ...v, score: score(s.title, v.title) })).filter((v) => v.score > 0)
      .sort((x, y) => y.score - x.score).slice(0, 3);
    if (cands.length) results.push({ id: s.id, title: s.title, candidates: cands, via: 'list' });
    else needSearch.push(s);
  }

  // 一覧で見つからなかった曲だけ検索で探す
  const batch = needSearch.slice(0, SEARCH_LIMIT);
  for (const s of batch) {
    const q = String(s.title).split(/[-(]/)[0].trim() || s.title;
    const j = await yt('search', { part: 'snippet', channelId: KSVOX_TOPIC_CHANNEL, q, type: 'video', maxResults: '5' }, key);
    const cands = (j.items || []).map((it) => ({ videoId: it.id?.videoId, title: decode(it.snippet?.title) }))
      .filter((v) => v.videoId).map((v) => ({ ...v, score: score(s.title, v.title) }))
      .sort((x, y) => y.score - x.score).slice(0, 3);
    results.push({ id: s.id, title: s.title, candidates: cands, via: 'search' });
  }

  return { results, listed: videos.length, searched: batch.length, remaining: needSearch.length - batch.length };
});
