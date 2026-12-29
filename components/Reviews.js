import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useApp } from './AppContext';
import MonthlyRecords from './MonthlyRecords';
import { Section, Empty } from './ui';
import { confirmReview, loadMyReviews } from '../lib/reviews';
import { loadMyKoelog } from '../lib/koelog';

// マイページ: レッスンの振り返りと調音診断を月ごとに並べて縦表示
export default function Reviews() {
  const app = useApp();
  const [list, setList] = useState(null);
  const [koelog, setKoelog] = useState([]);
  const [busy, setBusy] = useState('');

  const load = () => {
    loadMyReviews(app.user.email).then(setList).catch((e) => { console.error(e); setList([]); });
    loadMyKoelog(app.user.email).then(setKoelog).catch((e) => { console.error(e); setKoelog([]); });
  };
  useEffect(() => { load(); }, [app.user.email]);
  useEffect(() => {
    if (list && typeof window !== 'undefined' && window.location.hash === '#reviews') {
      setTimeout(() => document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }, [list]);

  async function confirm(r) {
    setBusy(r.id);
    try { await confirmReview(r.id); setList((l) => l.map((x) => (x.id === r.id ? { ...x, confirmed: true } : x))); }
    catch (e) { alert('保存できませんでした:' + e.message); }
    setBusy('');
  }

  return (
    <div id="reviews" style={{ scrollMarginTop: 80 }}>
    <Section title="レッスンの振り返り・調音診断">
      {list === null ? <p className="text-sm text-ks-sub">読み込み中…</p>
        : !list.length && !koelog.length ? <div className="card"><Empty>まだ振り返り・調音診断は届いていません。</Empty></div>
          : (
            <div className="space-y-3">
              <MonthlyRecords reviews={list.filter((r, i) => i === 0 || !r.confirmed)} koelog={koelog} onConfirm={confirm} busyId={busy} monthsLimit={3} />
              <Link href="/reviews" className="btn btn-ghost btn-sm w-full">→過去の振り返り・調音診断</Link>
              <p className="text-[11px] text-ks-sub text-center">※振り返りは12件以上で自動削除されます。調音診断の結果は残ります。</p>
            </div>
          )}
    </Section>
    </div>
  );
}
