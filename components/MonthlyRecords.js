import { useState } from 'react';
import ReviewCard from './ReviewCard';
import KoelogCard from './KoelogCard';
import { Modal } from './ui';
import { reviewDate } from '../lib/reviews';
import { koelogLabel } from '../lib/koelog';

const shortDate = (s) => {
  const [, m, d] = String(s || '').split('-').map(Number);
  return m && d ? `${m}月${d}日` : String(s || '');
};
const monthOf = (s) => String(s || '').slice(0, 7);
const monthLabel = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return y && m ? `${y}年${m}月` : ym;
};

// 振り返りと調音診断を、月ごとに並べて縦に表示する。
// 日本語・英語を別々の日に測っても、それぞれの日の記録として並ぶ。
export default function MonthlyRecords({ reviews = [], koelog = [], onConfirm, busyId, monthsLimit }) {
  const [openKey, setOpenKey] = useState('');
  const items = [
    ...reviews.map((r) => ({ key: `r-${r.id}`, type: 'review', date: r.date || '', data: r })),
    ...koelog.map((k) => ({ key: `k-${k.id}`, type: 'koelog', date: k.date || '', data: k })),
  ].sort((a, b) => (a.date === b.date ? (a.type < b.type ? 1 : -1) : a.date < b.date ? 1 : -1));

  const months = [];
  for (const item of items) {
    const ym = monthOf(item.date);
    const last = months[months.length - 1];
    if (last && last.ym === ym) last.items.push(item);
    else months.push({ ym, items: [item] });
  }
  const shown = monthsLimit ? months.slice(0, monthsLimit) : months;
  const open = items.find((i) => i.key === openKey);

  async function confirmAndClose(r) {
    await onConfirm(r);
    setOpenKey('');
  }

  return (
    <>
      <div className="space-y-5">
        {shown.map((month) => (
          <div key={month.ym}>
            <h3 className="font-serif font-bold text-[15px] mb-2 px-1">{monthLabel(month.ym)}</h3>
            <ul className="card divide-y divide-ks-border overflow-hidden">
              {month.items.map((item) =>
                item.type === 'review' ? (
                  <li key={item.key}>
                    <button
                      onClick={() => setOpenKey(item.key)}
                      className="press w-full flex items-center gap-3 px-4 py-3.5 text-left"
                      style={item.data.confirmed ? { background: '#F5F5F4' } : undefined}
                    >
                      <span className="min-w-0 flex-1">
                        <span className={`block font-bold text-[15px] ${item.data.confirmed ? 'text-stone-500' : ''}`}>
                          {shortDate(item.date)}分の振り返り
                        </span>
                        <span className="block text-xs text-ks-sub truncate mt-0.5">
                          {item.data.songTitle || '(課題曲なし)'}
                        </span>
                      </span>
                      {item.data.confirmed ? (
                        <span className="shrink-0 text-[11px] font-bold text-stone-500 border border-stone-300 rounded-full px-2 py-0.5">
                          確認済
                        </span>
                      ) : (
                        <span className="shrink-0 text-[11px] font-bold text-white bg-ks-gold rounded-full px-2 py-0.5">
                          未確認
                        </span>
                      )}
                      <span className="shrink-0 text-ks-sub" aria-hidden="true">›</span>
                    </button>
                  </li>
                ) : (
                  <li key={item.key}>
                    <button
                      onClick={() => setOpenKey(item.key)}
                      className="press w-full flex items-center gap-3 px-4 py-3.5 text-left"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-[15px]">
                          {shortDate(item.date)} {koelogLabel(item.data.kind)}
                        </span>
                        <span className="block text-xs text-ks-sub truncate mt-0.5">
                          {item.data.comparison && item.data.comparison.headline != null
                            ? item.data.kind === 'en'
                              ? `子音率 ${item.data.comparison.headline}%`
                              : `音の輪郭度 ${item.data.comparison.headline}`
                            : '診断結果'}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] font-bold text-white rounded-full px-2 py-0.5" style={{ background: '#2e6b5e' }}>
                        診断
                      </span>
                      <span className="shrink-0 text-ks-sub" aria-hidden="true">›</span>
                    </button>
                  </li>
                )
              )}
            </ul>
          </div>
        ))}
      </div>
      <Modal
        open={!!open}
        onClose={() => setOpenKey('')}
        title={open ? reviewDate(open.date) : ''}
        wide={open && open.type === 'koelog'}
      >
        {open && open.type === 'review' && (
          <ReviewCard
            r={open.data}
            onConfirm={onConfirm ? confirmAndClose : undefined}
            busy={busyId === open.data.id}
          />
        )}
        {open && open.type === 'koelog' && <KoelogCard k={open.data} />}
      </Modal>
    </>
  );
}
