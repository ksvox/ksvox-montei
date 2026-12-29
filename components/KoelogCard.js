import { reviewDate } from '../lib/reviews';
import { koelogLabel } from '../lib/koelog';

// 調音診断1件分。診断画面で作られた結果(文章・波形・母音の地図など)をそのまま表示する。
export default function KoelogCard({ k }) {
  const s = k.snapshot || {};
  const html = (v) => ({ __html: v || '' });
  return (
    <article className="card p-4">
      <p className="text-xs text-ks-sub">{reviewDate(k.date)}</p>
      <h3 className="font-bold text-[16px] leading-snug mt-0.5">{koelogLabel(k.kind)}</h3>
      {s.meta && <p className="text-xs text-ks-sub mt-1">{s.meta}</p>}
      <style>{`
        .koelog-result{font-size:15px;line-height:1.8;color:#243b32}
        .koelog-result .summaryText{margin:8px 0}
        .koelog-result .headline{font-size:34px;font-weight:900;line-height:1.2;margin:6px 0}
        .koelog-result .headline .band{font-size:15px;font-weight:700;margin-left:10px}
        .koelog-result .reading{font-size:14px;line-height:1.75}
        .koelog-result .readingList,.koelog-result .gradeList{margin:6px 0 12px;padding-left:1.25em;line-height:1.8}
        .koelog-result .small{font-size:13px;color:#5b6b62;line-height:1.65}
        .koelog-result img{max-width:100%;height:auto;display:block;border-radius:8px}
        .koelog-result h4{font-weight:800;margin:18px 0 6px}
        .koelog-result table{width:100%;border-collapse:collapse;font-size:14px}
        .koelog-result td,.koelog-result th{padding:5px 6px;border-bottom:1px dashed #cfd6cc;text-align:left}
      `}</style>
      <div className="koelog-result mt-2">
        <div dangerouslySetInnerHTML={html(s.summary)} />
        {(s.chartImg || s.chartNote) && (
          <>
            <h4>{s.chartTitle || '波形'}</h4>
            {s.chartImg && <img alt="波形" src={s.chartImg} />}
            {s.chartNote && <p className="reading" dangerouslySetInnerHTML={html(s.chartNote)} />}
          </>
        )}
        {(s.specImg || s.specNote) && (
          <>
            <h4>スペクトログラム</h4>
            {s.specNote && <p className="reading" dangerouslySetInnerHTML={html(s.specNote)} />}
            {s.specImg && <img alt="スペクトログラム" src={s.specImg} />}
          </>
        )}
        {s.vowelVisible && s.vowelHtml && (
          <>
            <h4>{s.vowelTitle || '母音の地図'}</h4>
            <div dangerouslySetInnerHTML={html(s.vowelHtml)} />
            <div dangerouslySetInnerHTML={html(s.vowelNote)} />
          </>
        )}
        {s.profileVisible && s.profileHtml && (
          <>
            <h4>{s.profileTitle || 'プロフィール'}</h4>
            <div dangerouslySetInnerHTML={html(s.profileHtml)} />
          </>
        )}
      </div>
    </article>
  );
}
