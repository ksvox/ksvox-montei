// 稽古帳(先生専用アプリ)からの連絡口。
// 稽古帳のログイン情報を確かめ、門弟アプリの管理者と同じメールアドレスの時だけ受け付ける。
import crypto from 'crypto';
import admin from 'firebase-admin';
import { adminAuth, adminDb, FieldValue } from '../../lib/firebaseAdmin';
import { REVIEW_KEEP } from '../../lib/reviewKeep';

// 診断結果(波形・スペクトログラム画像入り)を受け取るため上限を広げる
export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

const KEIKOCHO_PROJECT_ID = process.env.KEIKOCHO_PROJECT_ID || 'ksvox-keikocho';

function keikochoAuth() {
  const name = 'keikocho';
  const app = admin.apps.find((a) => a && a.name === name) || admin.initializeApp({ projectId: KEIKOCHO_PROJECT_ID }, name);
  return admin.auth(app);
}

const fail = (status, message) => Object.assign(new Error(message), { status });

async function verifyTeacher(idToken) {
  if (!idToken) throw fail(401, '稽古帳にログインしてください。');
  let decoded;
  try { decoded = await keikochoAuth().verifyIdToken(idToken); } catch (e) { throw fail(401, '稽古帳のログイン情報を確認できませんでした。ログインし直してください。'); }
  const email = (decoded.email || '').toLowerCase();
  const db = adminDb();
  const admins = await db.collection('admins').get();
  for (const a of admins.docs) {
    try {
      const u = await adminAuth().getUser(a.id);
      if ((u.email || '').toLowerCase() === email) return email;
    } catch (e) { /* noop */ }
  }
  throw fail(403, `稽古帳のログイン(${email})が、門弟アプリの管理者のメールアドレスと一致しません。`);
}

const clean = (arr) => (Array.isArray(arr) ? arr : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 30).map((x) => x.slice(0, 300));


// ---- 調音診断コエログ ----
// 診断結果は振り返り(reviews)とは別の koelogResults コレクションに保存し、消さずに残す。
// 日本語・英語は別々のドキュメント(別々の日に測っても並べられる)。
const stripDangerous = (v, max) => String(v || '')
  .replace(/<script[\s\S]*?<\/script>/gi, '')
  .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
  .replace(/\son\w+\s*=/gi, ' data-removed=')
  .slice(0, max);

function cleanSnapshot(snap) {
  const s = snap || {};
  const img = (v) => (typeof v === 'string' && v.startsWith('data:image/') ? v.slice(0, 400000) : '');
  return {
    kind: s.kind === 'en' ? 'en' : 'jp',
    date: String(s.date || '').slice(0, 30),
    meta: stripDangerous(s.meta, 300),
    title: stripDangerous(s.title, 50),
    summary: stripDangerous(s.summary, 20000),
    chartTitle: stripDangerous(s.chartTitle, 100),
    chartImg: img(s.chartImg),
    chartNote: stripDangerous(s.chartNote, 5000),
    specImg: img(s.specImg),
    specNote: stripDangerous(s.specNote, 5000),
    vowelTitle: stripDangerous(s.vowelTitle, 100),
    vowelHtml: stripDangerous(s.vowelHtml, 60000),
    vowelNote: stripDangerous(s.vowelNote, 20000),
    vowelVisible: !!s.vowelVisible,
    profileTitle: stripDangerous(s.profileTitle, 100),
    profileHtml: stripDangerous(s.profileHtml, 60000),
    profileVisible: !!s.profileVisible,
  };
}

function cleanComparison(c) {
  if (!c || typeof c !== 'object') return null;
  const profile = {};
  if (c.profile && typeof c.profile === 'object') {
    for (const [k, v] of Object.entries(c.profile).slice(0, 30)) {
      profile[String(k).slice(0, 50)] = typeof v === 'number' ? v : null;
    }
  }
  return {
    date: String(c.date || '').slice(0, 30),
    mode: c.mode === 'en' ? 'en' : 'jp',
    headline: typeof c.headline === 'number' ? c.headline : null,
    profile,
    grades: c.grades && typeof c.grades === 'object'
      ? { good: Number(c.grades.good) || 0, warn: Number(c.grades.warn) || 0, bad: Number(c.grades.bad) || 0 }
      : null,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POSTのみ対応しています。' });
  try {
    const body = req.body || {};
    await verifyTeacher(body.idToken);
    const db = adminDb();

    // 門弟アプリの会員一覧(稽古帳での結びつけ用)
    if (body.action === 'members') {
      const [roster, users] = await Promise.all([db.collection('roster').get(), db.collection('users').get()]);
      const byEmail = {};
      users.forEach((d) => { const u = d.data(); if (u.email) byEmail[String(u.email).toLowerCase()] = u; });
      const members = roster.docs.map((d) => {
        const r = d.data(); const u = byEmail[d.id] || {};
        return { email: d.id, className: r.className || '', realName: u.realName || '', nickname: u.nickname || '', memo: r.memo || '', registered: !!r.uid || !!u.email };
      }).sort((a, b) => (a.realName || a.nickname || a.email).localeCompare(b.realName || b.nickname || b.email, 'ja'));
      return res.status(200).json({ members });
    }

    // 振り返りを届ける(同じお稽古を送り直した時は上書き)
    if (body.action === 'send') {
      const email = String(body.email || '').toLowerCase().trim();
      if (!email) throw fail(400, '送り先が指定されていません。');
      const r = await db.collection('roster').doc(email).get();
      if (!r.exists) throw fail(404, 'この会員は門弟アプリの名簿に見つかりません。');
      const date = String(body.date || '').slice(0, 10);
      const key = String(body.lessonKey || date);
      const id = crypto.createHash('sha1').update(`${email}|${key}`).digest('hex').slice(0, 24);
      await db.collection('reviews').doc(id).set({
        email, date, lessonKey: key,
        songTitle: String(body.songTitle || '').slice(0, 200),
        done: clean(body.done), good: clean(body.good), issues: clean(body.issues), next: clean(body.next),
        confirmed: false, confirmedAt: null, sentAt: FieldValue.serverTimestamp(),
      });
      // 13件目以降(古いもの)を削除
      const all = await db.collection('reviews').where('email', '==', email).get();
      const sorted = all.docs.map((d) => ({ ref: d.ref, ...d.data() }))
        .sort((a, b) => (a.date === b.date ? (b.sentAt?.seconds || 0) - (a.sentAt?.seconds || 0) : a.date < b.date ? 1 : -1));
      const extra = sorted.slice(REVIEW_KEEP);
      if (extra.length) { const b = db.batch(); extra.forEach((x) => b.delete(x.ref)); await b.commit(); }
      return res.status(200).json({ ok: true });
    }


    // 調音診断の前回結果(同じ生徒の直近1件。日本語・英語それぞれ)
    if (body.action === 'koelogLatest') {
      const email = String(body.email || '').toLowerCase().trim();
      if (!email) throw fail(400, '送り先が指定されていません。');
      const all = await db.collection('koelogResults').where('email', '==', email).get();
      const sorted = all.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.date === b.date ? (b.sentAt?.seconds || 0) - (a.sentAt?.seconds || 0) : a.date < b.date ? 1 : -1));
      const previous = {};
      for (const kind of ['jp', 'en']) {
        const hit = sorted.find((x) => x.kind === kind);
        if (hit) previous[kind] = { date: hit.date, comparison: hit.comparison || null, snapshot: hit.snapshot || null };
      }
      return res.status(200).json({ previous });
    }

    // 調音診断の結果を届ける(同じ日の同じ言語を送り直した時は上書き。消さずに残す)
    if (body.action === 'koelog') {
      const email = String(body.email || '').toLowerCase().trim();
      if (!email) throw fail(400, '送り先が指定されていません。');
      const r = await db.collection('roster').doc(email).get();
      if (!r.exists) throw fail(404, 'この会員は門弟アプリの名簿に見つかりません。');
      const result = body.result || {};
      const kind = result.kind === 'en' ? 'en' : 'jp';
      const date = String(result.date || new Date().toISOString()).slice(0, 10);
      const snapshot = cleanSnapshot({ ...(result.snapshot || {}), kind });
      if (!snapshot.summary) throw fail(400, '診断結果が空です。');
      const id = crypto.createHash('sha1').update(`${email}|koelog|${date}|${kind}`).digest('hex').slice(0, 24);
      await db.collection('koelogResults').doc(id).set({
        email, kind, date,
        comparison: cleanComparison(result.comparison),
        snapshot,
        sentAt: FieldValue.serverTimestamp(),
      });
      return res.status(200).json({ ok: true });
    }

    throw fail(400, '操作の種類が正しくありません。');
  } catch (e) {
    if (!e.status) console.error(e);
    return res.status(e.status || 500).json({ error: e.message || 'エラーが発生しました。' });
  }
}
