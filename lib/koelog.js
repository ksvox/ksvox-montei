// 調音診断コエログの結果(稽古帳から届く。振り返りとは別に、消さずに残る)
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebaseClient';

export async function loadMyKoelog(email) {
  const s = await getDocs(
    query(collection(db, 'koelogResults'), where('email', '==', String(email || '').toLowerCase()))
  );
  return s.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) =>
      a.date === b.date ? (b.sentAt?.seconds || 0) - (a.sentAt?.seconds || 0) : a.date < b.date ? 1 : -1
    );
}

export function koelogLabel(kind) {
  return kind === 'en' ? '調音診断（英語）' : '調音診断（日本語）';
}
