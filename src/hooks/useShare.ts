import { useCallback } from 'react';
import { toast } from 'sonner';
import { buildPlaylistPath } from '@/utils/playlistShortCode';

interface ShareSongInput {
  id: string;
  title: string;
}

interface SharePlaylistInput {
  id: string;
  title: string;
  /** 단축 주소 코드. 있으면 /p/{code}, 없으면(구 데이터) /playlist/{id} */
  shortCode?: string | null;
}

const SHARE_BASE_URL = 'https://www.symusic.win';
// 곡 공유 주소는 짧게: symusic.win/m/{문서 id 앞 6자}. 기존 /song/{id} 주소도 계속 열린다.
// /m/ 는 서버 함수(api/og-song)가 카톡 미리보기에 곡 제목을 넣어 준다.
const SHORT_BASE_URL = 'https://symusic.win';
export const SONG_SHORT_CODE_LENGTH = 6;

function buildShareUrl(songId: string) {
  return `${SHORT_BASE_URL}/m/${encodeURIComponent(songId.slice(0, SONG_SHORT_CODE_LENGTH))}`;
}

function buildPlaylistShareUrl(playlist: SharePlaylistInput) {
  return `${SHARE_BASE_URL}${buildPlaylistPath(playlist)}`;
}

function buildPlaylistShareText(title: string) {
  return `🎁 찬양 플레이리스트 선물이 도착했어요!\n\n"${title}"\n순서대로 이어서 함께 들어보세요 🎵`;
}

function buildShareText(title: string) {
  return `주일 설교 말씀의 은혜를 찬양으로 만들었습니다.\n"${title}" 🎵 함께 듣고 고백해요~`;
}

function isMobileUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 권한/포커스 등 실패 시 레거시 경로로 폴백
    }
  }

  if (typeof document === 'undefined') return false;

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const success = document.execCommand('copy');
    document.body.removeChild(textarea);
    return success;
  } catch {
    return false;
  }
}

export function useShare() {
  const shareSong = useCallback(async (song: ShareSongInput) => {
    const shareUrl = buildShareUrl(song.id);
    const shareText = buildShareText(song.title);
    const fullMessage = `${shareText}\n${shareUrl}`;

    // 모바일 + Web Share API: 네이티브 공유 시트가 메시지 본문을 잘 처리.
    // text 필드에 URL까지 포함시켜 일부 환경에서 본문 보존 가능성을 높임.
    if (isMobileUserAgent() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: song.title,
          text: fullMessage,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          // 사용자가 공유 시트를 닫음 — 정상 종료
          return;
        }
        // 그 외 실패는 클립보드 fallback으로 진행
      }
    }

    // 데스크톱 또는 모바일 share 실패 → 클립보드로 전체 메시지 복사
    const copied = await copyToClipboard(fullMessage);
    if (copied) {
      toast.success('📋 메시지가 복사되었습니다.\n카톡 등에 붙여넣어 공유하세요!');
    } else {
      toast.error('공유에 실패했습니다. 브라우저 설정을 확인해주세요.');
    }
  }, []);

  // 플레이리스트 공유 — shareSong 과 동일한 흐름(모바일 navigator.share → 실패/데스크톱 시 클립보드 복사 + 토스트)
  const sharePlaylist = useCallback(async (playlist: SharePlaylistInput) => {
    const shareUrl = buildPlaylistShareUrl(playlist);
    const shareText = buildPlaylistShareText(playlist.title);
    const fullMessage = `${shareText}

${shareUrl}`;

    if (isMobileUserAgent() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: playlist.title,
          text: fullMessage,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return; // 사용자가 공유 시트를 닫음
        }
        // 그 외 실패는 클립보드 fallback
      }
    }

    const copied = await copyToClipboard(fullMessage);
    if (copied) {
      toast.success('📋 플레이리스트 링크가 복사되었습니다.\n카톡 등에 붙여넣어 공유하세요!');
    } else {
      toast.error('공유에 실패했습니다. 브라우저 설정을 확인해주세요.');
    }
  }, []);

  return { shareSong, sharePlaylist };
}
