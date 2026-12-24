import { auth } from '@/lib/firebase';

/** 관리자 전용 API 요청 헤더. 현재 로그인 사용자의 Firebase ID 토큰을 붙인다(서버 api/_lib/recAuth 가 검증). */
export async function adminJsonHeaders(): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) throw new Error('관리자 로그인이 필요합니다.');
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${await user.getIdToken()}`,
  };
}
