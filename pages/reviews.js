import { useEffect, useState } from 'react';
import Link from 'next/link';
import Layout from '../components/Layout';
import { useApp } from '../components/AppContext';
import MonthlyRecords from '../components/MonthlyRecords';
import { Empty, Spinner } from '../components/ui';
import { REVIEW_KEEP, confirmReview, loadMyReviews } from '../lib/reviews';
import { loadMyKoelog } from '../lib/koelog';

function PastReviews() {
  const app = useApp();
  const [list, setList] = useState(null);
  const [koelog, setKoelog] = useState([]);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    loadMyReviews(app.user.email).then(setList).catch((e) => { console.error(e); setList([]); });
    loadMyKoelog(app.user.email).then(setKoelog).catch((e) => { console.error(e); setKoelog([]); });
  }, [app.user.email]);

  async function confirm(r) {
    setBusy(r.id);
    try { await confirmReview(r.id); setList((l) => l.map((x) => (x.id === r.id ? { ...x, confirmed: true } : x))); }
    catch (e) { alert('保存できませんでした:' + e.message); }
    setBusy('');
  }

  if (!list) return <Spinner />;
  return (
    <>
      <Link href="/mypage" className="link inline-block mb-4">← マイページに戻る</Link>
      {!list.length && !koelog.length ? <div className="card"><Empty>まだ振り返り・調音診断は届いていません。</Empty></div> : (
        <MonthlyRecords reviews={list.slice(0, REVIEW_KEEP)} koelog={koelog} onConfirm={confirm} busyId={busy} />
      )}
      <p className="text-[11px] text-ks-sub mt-4 text-center">※振り返りは{REVIEW_KEEP}件以上で自動削除されます。調音診断の結果は消さずに残ります。</p>
    </>
  );
}

export default function Page() { return <Layout title="過去の振り返り・調音診断"><PastReviews /></Layout>; }
