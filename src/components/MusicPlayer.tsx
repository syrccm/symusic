import React, { useState, useEffect, useRef, useMemo } from 'react';
import { db, auth } from '@/lib/firebase';
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  updateDoc,
  deleteField
} from 'firebase/firestore';
import { signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { useFavorites } from '@/hooks/useFavorites';
import { useShare } from '@/hooks/useShare';
import { useSongs, type Song } from '@/hooks/useSongs';
import { useNotices } from '@/hooks/useNotices';
import { useBanner } from '@/hooks/useBanner';
import { useDownloads } from '@/hooks/useDownloads';
import { PlaylistBanner } from '@/components/PlaylistBanner';
import { AboutModal } from '@/components/AboutModal';
import { AnalyticsDialog } from '@/components/AnalyticsDialog';
import { PlaylistManagerDialog } from '@/components/PlaylistManagerDialog';
import { BannerManagerDialog } from '@/components/BannerManagerDialog';
import { DownloadManagerDialog } from '@/components/DownloadManagerDialog';
import { SermonRecorderDialog } from '@/components/SermonRecorderDialog';
import { DownloadBoard } from '@/components/DownloadBoard';
import { NoticePanel } from '@/components/NoticePanel';
import { trackSongPlay, trackShare } from '@/utils/analyticsTracker';
import { fixSermonSeparator } from '@/utils/sermonDescription';
import { SongTitle } from '@/components/SongTitle';
import { generateAndSaveTags } from '@/lib/autoTags';
import CatechismMatcher from '@/components/CatechismMatcher';
import CatechismRefs from '@/components/CatechismRefs';
import ConfessionPage from '@/pages/ConfessionPage';
import MinistersPage from '@/pages/MinistersPage';
import BibleOnPage from '@/pages/BibleOnPage';
import SarangbangPage from '@/pages/SarangbangPage';
import DaylongPage from '@/pages/DaylongPage';
import MemoryPage from '@/pages/MemoryPage';
import BibleReader from '@/components/BibleReader';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Music,
  Trash2,
  Edit,
  Loader2,
  Youtube,
  WifiOff,
  List,
  Save,
  X,
  Scroll,
  Repeat,
  Shuffle,
  Star,
  Share2,
  Menu,
  Info,
  Search,
  Bell,
  ChevronDown,
  ChevronUp,
  BookOpen,
  BookMarked,
  Users,
  MonitorPlay,
  HeartHandshake,
  Eye,
  EyeOff,
  Download
} from 'lucide-react';

// Types
interface Category {
  id: string;
  name: string;
  created_at: string;
}

// Repeat modes
type RepeatMode = 'all' | 'one' | 'off';

// Default categories only (no default songs)
const DEFAULT_CATEGORIES = [
  { name: '금철' },
  { name: '주일' },
  { name: 'QT' },
  { name: '기타' }
];

// 곡 목록 검색 탭 정의
const SEARCH_TABS = [
  { key: 'category', label: '예배' },
  { key: 'tags', label: '태그' },
  { key: 'mood', label: '상황' },
  { key: 'lyrics', label: '가사' },
] as const;

type SearchTabKey = (typeof SEARCH_TABS)[number]['key'];

// 하단 탭바 정의
type MainTabKey = 'songs' | 'search' | 'downloads' | 'notices';

// 상황 라벨 → moods 필드 값 1:1 매핑 (api/generate-tags.ts의 10가지 상황과 동일)
// 라벨은 "~할 때 / ~닥칠 때 / ~필요할 때" 처럼 사용자가 처한 실제 상황으로 묘사한다.
const MOOD_PRESETS: { label: string; mood: string }[] = [
  { label: '위로가 필요할 때', mood: '위로' },
  { label: '감사할 때', mood: '감사' },
  { label: '예배드릴 때', mood: '예배' },
  { label: '새 힘이 필요할 때', mood: '새힘' },
  { label: '기도하고 싶을 때', mood: '기도' },
  { label: '회개할 때', mood: '회개' },
  { label: '두려울 때', mood: '두려움' },
  { label: '결단이 필요할 때', mood: '결단' },
  { label: '고난이 닥칠 때', mood: '고난' },
  { label: '영적 전쟁 중일 때', mood: '영적전쟁' },
];


// R2 Storage Configuration
const R2_CONFIG = {
  accountId: 'f61bf2487b0c96cbd444478cb70eb9f0',
  s3ApiUrl: 'https://f61bf2487b0c96cbd444478cb70eb9f0.r2.cloudflarestorage.com',
  publicUrl: 'https://pub-0e706e4324b149e9a79e2be1ad1de135.r2.dev'
};

// 스트리밍 음원 형식(R2 music-files 에 올린 파일의 확장자). 새 곡 기본 m4a.
// 기존 곡은 저장된 audioUrl 끝의 확장자를 읽고, 없거나 알 수 없으면 mp3(기존 곡 보호).
type AudioExt = 'mp3' | 'm4a';
const AUDIO_EXTS: AudioExt[] = ['m4a', 'mp3'];
const audioExtFromUrl = (url?: string): AudioExt => (url && /\.m4a$/i.test(url) ? 'm4a' : 'mp3');

function AudioExtPicker({ value, onChange }: { value: AudioExt; onChange: (ext: AudioExt) => void }) {
  return (
    <div>
      <Label className="text-white">음원 형식</Label>
      <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-slate-600 bg-slate-700/60 p-1">
        {AUDIO_EXTS.map((ext) => {
          const active = value === ext;
          return (
            <button
              key={ext}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(ext)}
              className={`rounded-md py-1.5 text-sm font-medium transition-colors ${
                active ? 'bg-purple-600 text-white' : 'text-gray-300 hover:bg-white/5'
              }`}
            >
              {ext}
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-[11px] text-gray-400">R2 music-files 에 올린 파일의 확장자와 같게 선택하세요</p>
    </div>
  );
}

interface MusicPlayerProps {
  isAdminRoute?: boolean;
}

export default function MusicPlayer({ isAdminRoute = false }: MusicPlayerProps) {
  // Songs (Firestore + LS 캐시) — 훅으로 추출
  const { songs: allSongs, loading, isOfflineMode, setSongsLocal } = useSongs();
  // 메인 배너(config/banner). 켜져 있을 때만 값이 있고, 관리자 여부와 무관하게 모두에게 표시.
  const banner = useBanner();
  // 다운로드 자료(downloads 컬렉션, 전체). 하단 '다운로드' 탭 게시판과 관리자 모달이 구독을 공유한다.
  const { downloads, loading: downloadsLoading, error: downloadsError } = useDownloads();
  // 배너는 항상 새 탭으로 연다. link 를 현재 origin 기준 URL 로 조립하고(new URL — 문자열 접합 시 '/' 누락이면
  // 다른 호스트가 되는 문제 방지), origin 이 다르면(외부 주소·javascript: 등) 열지 않는다. 링크는 관리 모달에서
  // 플레이리스트 경로(/p/코드)만 고를 수 있다.
  const handleBannerClick = () => {
    if (!banner) return;
    let url: URL;
    try {
      url = new URL(banner.link, window.location.origin);
    } catch {
      return;
    }
    if (url.origin !== window.location.origin) {
      // 프로덕션 빌드는 console.warn 을 제거하므로(vite.config pure) 추적용으로 error 를 쓴다.
      console.error('[Banner] origin 이 달라 열지 않음:', banner.link);
      return;
    }
    window.open(url.href, '_blank', 'noopener,noreferrer');
  };
  // 비활성(active === false) 곡은 일반 사용자 목록(전체/즐겨찾기/검색·곡 개수)에서 제외.
  // 관리 '기존 곡 관리' 목록은 allSongs 를 사용해 비활성 곡도 표시(토글 가능).
  const songs = useMemo(() => allSongs.filter((s) => s.active !== false), [allSongs]);

  // State
  const [_categories, setCategories] = useState<Category[]>([]);
  const [currentCategory, setCurrentCategory] = useState('전체');
  const [searchTab, setSearchTab] = useState<SearchTabKey>('category');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  // 태그 탭: false = 4행 고정 + 내부 스크롤, true = 전체 펼침(스크롤 제거)
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const [selectedMood, setSelectedMood] = useState<string | null>(null);
  const [lyricsQuery, setLyricsQuery] = useState('');
  const [currentSongIndex, setCurrentSongIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isAddingSong, setIsAddingSong] = useState(false);
  const [isBatchTagging, setIsBatchTagging] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Playback modes
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [isShuffleEnabled, setIsShuffleEnabled] = useState(false);
  const [shuffledIndices, setShuffledIndices] = useState<number[]>([]);

  // Favorites
  const { favorites, isFavorite, toggleFavorite, isFavoritesMode, setIsFavoritesMode } = useFavorites();

  // Share
  const { shareSong } = useShare();
  const [isSharePressed, setIsSharePressed] = useState(false);

  // About modal
  const [isAboutOpen, setIsAboutOpen] = useState(false);

  // 하단 탭바
  const [activeTab, setActiveTab] = useState<MainTabKey>('songs');

  // 찬양 탭 내부 미니 탭 (전체 / 검색결과)
  const [songsMiniTab, setSongsMiniTab] = useState<'all' | 'search'>('all');

  // 미니탭에 [검색] 탭이 생성됐는지 여부 (한 번 true가 되면 세션 종료 전까지 유지).
  // 하단 '검색' 탭에서 곡을 선택 → 재생 버튼을 눌러 실제로 재생을 시작했을 때 true가 된다.
  // 검색 초기화/다른 탭 이동에도 false로 돌아가지 않는다.
  const [searchTabCreated, setSearchTabCreated] = useState(false);

  // 검색 탭: 체크된 곡 id 목록 + 재생 큐(선택곡/전체 재생 시 구성)
  const [selectedSearchSongs, setSelectedSearchSongs] = useState<string[]>([]);
  const [searchQueue, setSearchQueue] = useState<Song[]>([]);

  // Notice (공지 탭)
  const {
    notices,
    loading: noticesLoading,
    unreadCount: noticeUnreadCount,
    lastReadAt: noticeLastReadAt,
    markAllRead: markAllNoticesRead,
  } = useNotices();

  // Analytics dialog (관리자 모드 전용)
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [showPlaylistDialog, setShowPlaylistDialog] = useState(false); // 플레이리스트 관리 모달(관리자)
  const [showBannerDialog, setShowBannerDialog] = useState(false); // 배너 관리 모달(관리자)
  const [showDownloadDialog, setShowDownloadDialog] = useState(false); // 다운로드 관리 모달(관리자)
  const [showRecorderDialog, setShowRecorderDialog] = useState(false); // 설교녹음 모달(관리자)

  // 햄버거 메뉴 + 카포·조옮김 / 메트로놈 모달
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // 좌측 상단 음표 아이콘 드롭다운(음악 도구: 카포·조옮김 / 메트로놈)
  const [isMusicMenuOpen, setIsMusicMenuOpen] = useState(false);
  const [isGitaOpen, setIsGitaOpen] = useState(false);
  const [isMetronomeOpen, setIsMetronomeOpen] = useState(false);
  // 신앙고백문답: 라우트 이동 대신 오버레이로 띄워 MusicPlayer 언마운트(=음악 정지)를 막는다.
  const [isConfessionOpen, setIsConfessionOpen] = useState(false);
  // 교회를 섬기는분(교역자 안내): 동일하게 오버레이로 표시
  const [isMinistersOpen, setIsMinistersOpen] = useState(false);
  // 말씀:ON(3분 설교요약 VOD): 동일하게 오버레이로 표시
  const [isBibleOnOpen, setIsBibleOnOpen] = useState(false);
  // 사랑방(말씀나눔지 텍스트 3탭): 동일하게 오버레이로 표시
  const [isSarangbangOpen, setIsSarangbangOpen] = useState(false);
  // daylong 모임 회비 관리(음표 메뉴 '모임'): 동일하게 오버레이로 표시
  const [isDaylongOpen, setIsDaylongOpen] = useState(false);
  // 성경암송: 동일하게 오버레이로 표시
  const [isMemoryOpen, setIsMemoryOpen] = useState(false);
  // 성경말씀(전체 성경 뷰어): 동일하게 오버레이로 표시
  const [isBibleReaderOpen, setIsBibleReaderOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const musicMenuRef = useRef<HTMLDivElement>(null);

  // 햄버거 메뉴 외부 클릭 시 닫기
  useEffect(() => {
    if (!isMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen]);

  // 음악 도구 메뉴 외부 클릭 시 닫기
  useEffect(() => {
    if (!isMusicMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (musicMenuRef.current && !musicMenuRef.current.contains(e.target as Node)) {
        setIsMusicMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMusicMenuOpen]);

  // 카포·조옮김 / 메트로놈 iframe에서 보내는 close 메시지 수신
  useEffect(() => {
    const handleMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data === 'close-gita') {
        setIsGitaOpen(false);
      } else if (e.data === 'close-metronome') {
        setIsMetronomeOpen(false);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Admin state
  const [isAdmin, setIsAdmin] = useState(false);
  const [showAdminDialog, setShowAdminDialog] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [rememberAdmin, setRememberAdmin] = useState(false);
  const [isAdminAuthenticating, setIsAdminAuthenticating] = useState(false);

  // Admin management dialog
  const [showAdminManagementDialog, setShowAdminManagementDialog] = useState(false);
  const [activeAdminTab, setActiveAdminTab] = useState('add');

  // Song form state
  const [newSong, setNewSong] = useState({
    title: '',
    subtitle: '',
    note: '',
    category: '',
    description: '',
    youtubeUrl: '',
    lyrics: '',
    catechismRefs: [] as number[]
  });
  // '한 줄 설명 추가' 체크. 꺼져 있으면 note 입력을 숨기고 저장하지 않는다.
  const [newSongHasNote, setNewSongHasNote] = useState(false);
  // 새 곡 음원 형식. 저장 후 폼이 비워져도 마지막 선택을 유지한다.
  const [newSongExt, setNewSongExt] = useState<AudioExt>('m4a');

  // Edit song state
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [editSongExt, setEditSongExt] = useState<AudioExt>('mp3');
  const [editSongData, setEditSongData] = useState({
    title: '',
    subtitle: '',
    note: '',
    category: '',
    description: '',
    youtubeUrl: '',
    lyrics: '',
    catechismRefs: [] as number[]
  });
  const [editSongHasNote, setEditSongHasNote] = useState(false);

  // Audio ref
  const audioRef = useRef<HTMLAudioElement>(null);

  // 현재 재생 곡 행 ref - 곡 변경 시 자동 스크롤 추적용
  const currentSongRowRef = useRef<HTMLDivElement>(null);

  // Helper function to format time
  const formatTime = (time: number) => {
    if (isNaN(time)) return '0:00';
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  // Helper function to generate R2 URL from song title
  const generateR2UrlFromTitle = (title: string, ext: AudioExt) => {
    const filename = title.endsWith('.mp3') || title.endsWith('.m4a') ? title : `${title}.${ext}`;
    const encodedFilename = encodeURIComponent(filename);
    return `${R2_CONFIG.publicUrl}/${encodedFilename}`;
  };

  // Auto-generate R2 URL when title changes
  const handleTitleChange = (title: string) => {
    setNewSong(prev => ({
      ...prev,
      title: title
    }));
  };

  // Shuffle array helper
  const shuffleArray = (array: number[]) => {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  };

  // Generate shuffled indices when shuffle is enabled
  const generateShuffledIndices = () => {
    const filteredSongs = getFilteredSongs();
    const indices = Array.from({ length: filteredSongs.length }, (_, i) => i);
    return shuffleArray(indices);
  };

  // Toggle repeat mode
  const toggleRepeatMode = () => {
    const modes: RepeatMode[] = ['all', 'one', 'off'];
    const currentIndex = modes.indexOf(repeatMode);
    const nextMode = modes[(currentIndex + 1) % modes.length];
    setRepeatMode(nextMode);
  };

  // Toggle shuffle mode
  const toggleShuffle = () => {
    const newShuffleState = !isShuffleEnabled;
    setIsShuffleEnabled(newShuffleState);

    if (newShuffleState) {
      setShuffledIndices(generateShuffledIndices());
    } else {
      setShuffledIndices([]);
    }
  };

  // Initialize categories (songs는 useSongs 훅이 처리)
  const initializeCategories = async (): Promise<(() => void) | undefined> => {
    try {
      if (!db) {
        const savedCategories = localStorage.getItem('symusic-categories');
        if (savedCategories) {
          setCategories(JSON.parse(savedCategories));
        } else {
          const defaultCats = DEFAULT_CATEGORIES.map((cat, index) => ({
            id: `local-${index}`,
            name: cat.name,
            created_at: new Date().toISOString()
          }));
          setCategories(defaultCats);
          localStorage.setItem('symusic-categories', JSON.stringify(defaultCats));
        }
        return undefined;
      }

      const categoriesQuery = query(
        collection(db, 'categories'),
        orderBy('created_at', 'desc')
      );

      const unsubscribe = onSnapshot(
        categoriesQuery,
        async (snapshot) => {
          const categoriesData = snapshot.docs.map((d) => ({
            id: d.id,
            ...d.data()
          } as Category));

          if (categoriesData.length === 0) {
            for (const category of DEFAULT_CATEGORIES) {
              try {
                await addDoc(collection(db, 'categories'), {
                  name: category.name,
                  created_at: new Date().toISOString()
                });
              } catch (error) {
                console.error('❌ [Categories] 카테고리 추가 실패:', error);
              }
            }
          } else {
            setCategories(categoriesData);
          }
        },
        (error) => {
          console.error('❌ [Categories] 스냅샷 오류:', error);
          toast.error('카테고리 로드 중 오류가 발생했습니다: ' + error.message);
        }
      );

      return unsubscribe;
    } catch (error) {
      console.error('❌ [Categories] 초기화 오류:', error);
      const defaultCats = DEFAULT_CATEGORIES.map((cat, index) => ({
        id: `local-${index}`,
        name: cat.name,
        created_at: new Date().toISOString()
      }));
      setCategories(defaultCats);
      return undefined;
    }
  };

  // 곡 저장 직후 호출: 가사로 태그를 자동 생성하고 Firestore에 저장.
  // 로딩/완료/실패 토스트를 표시하며, 실패해도 곡 저장은 그대로 유지된다.
  const runAutoTagging = async (
    songId: string,
    lyrics?: string,
    title?: string
  ): Promise<void> => {
    console.log('🏷️ [AutoTag] 시작:', {
      songId,
      hasLyrics: !!(lyrics && lyrics.trim()),
      title,
    });

    if (!lyrics || !lyrics.trim()) {
      console.log('🏷️ [AutoTag] 가사 없음 — 건너뜀:', songId);
      return;
    }
    if (isOfflineMode || !db || songId.startsWith('local-')) {
      console.log('🏷️ [AutoTag] 오프라인/로컬 모드 — 건너뜀:', {
        songId,
        isOfflineMode,
        hasDb: !!db,
      });
      return;
    }

    const toastId = toast.loading('🏷️ 태그 자동 생성 중...');
    try {
      const tags = await generateAndSaveTags(songId, lyrics, title);
      console.log('🏷️ [AutoTag] 생성 성공:', { songId, tags });
      toast.success(`✅ 태그 생성 완료 (${tags.length}개)`, { id: toastId });
    } catch (error) {
      console.error('❌ [AutoTag] 태그 생성 실패:', { songId, error });
      toast.error('⚠️ 태그 생성 실패 (나중에 수동 설정 가능)', { id: toastId });
    } finally {
      console.log('🏷️ [AutoTag] 종료:', songId);
    }
  };

  // 기존 곡 일괄 태그 생성: tags 또는 moods 가 없고 가사가 있는 곡만 순차 처리.
  // (moods 도입 이전에 태그만 생성된 곡도 상황 분류를 받도록 재처리)
  // API 과부하 방지를 위해 곡 사이 500ms 대기.
  const handleBatchGenerateTags = async () => {
    if (!isAdmin) {
      toast.error('관리자 권한이 필요합니다.');
      return;
    }
    if (isOfflineMode || !db) {
      toast.error('Firebase 연결이 필요합니다.');
      return;
    }
    if (isBatchTagging) return;

    const targets = songs.filter(
      (s) =>
        !s.id.startsWith('local-') &&
        // tags 또는 moods 가 없거나(미생성) 빈 배열(이전 생성 실패/도입 이전)인 곡 모두 재처리
        (s.tags === undefined ||
          s.tags.length === 0 ||
          s.moods === undefined ||
          s.moods.length === 0) &&
        !!s.lyrics &&
        s.lyrics.trim().length > 0
    );

    if (targets.length === 0) {
      toast.info('태그를 생성할 곡이 없습니다. (이미 모두 처리됨)');
      return;
    }

    setIsBatchTagging(true);
    const toastId = toast.loading(`태그 일괄 생성 준비 중... (대상 ${targets.length}곡)`);
    let success = 0;
    let fail = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        const song = targets[i];
        toast.loading(
          `${i + 1}/${targets.length} 곡 처리 중... (${song.title})`,
          { id: toastId }
        );
        try {
          await generateAndSaveTags(song.id, song.lyrics as string, song.title);
          success++;
        } catch (error) {
          console.error('❌ [BatchTag] 실패:', song.title, error);
          fail++;
        }
        if (i < targets.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      toast.success(
        `✅ 태그 일괄 생성 완료 — 성공 ${success}곡, 실패 ${fail}곡`,
        { id: toastId }
      );
    } finally {
      setIsBatchTagging(false);
    }
  };

  // Add song handler
  const handleAddSong = async () => {
    if (!newSong.title || !newSong.category) {
      toast.error('곡 제목과 카테고리는 필수입니다.');
      return;
    }

    if (isAddingSong) {
      toast.error('이미 곡을 추가하는 중입니다. 잠시 기다려주세요.');
      return;
    }

    setIsAddingSong(true);
    console.log('🎵 [AddSong] 곡 추가 시작:', newSong.title);

    try {
      const finalAudioUrl = generateR2UrlFromTitle(newSong.title, newSongExt);

      const songData: any = {
        title: newSong.title.trim(),
        category: newSong.category,
        audioUrl: finalAudioUrl,
        created_at: new Date().toISOString()
      };

      if (newSong.description && newSong.description.trim()) {
        songData.description = fixSermonSeparator(newSong.description.trim());
      }

      // 부제·한 줄 설명(선택): 비면 필드 자체를 저장하지 않는다. 설명은 체크가 켜진 경우에만.
      if (newSong.subtitle.trim()) {
        songData.subtitle = newSong.subtitle.trim();
      }
      if (newSongHasNote && newSong.note.trim()) {
        songData.note = newSong.note.trim();
      }

      if (newSong.youtubeUrl && newSong.youtubeUrl.trim()) {
        songData.youtubeUrl = newSong.youtubeUrl.trim();
      }

      if (newSong.lyrics && newSong.lyrics.trim()) {
        songData.lyrics = newSong.lyrics.trim();
      }

      if (newSong.catechismRefs && newSong.catechismRefs.length > 0) {
        songData.catechismRefs = newSong.catechismRefs;
      }

      console.log('🎵 [AddSong] songData 준비 완료:', songData);

      if (isOfflineMode || !db) {
        console.log('🔌 [AddSong] 오프라인 모드로 저장');
        const newSongWithId = {
          ...songData,
          id: `local-${Date.now()}`
        } as Song;

        setSongsLocal((prev) => [newSongWithId, ...prev]);

        toast.success(`새 곡이 추가되었습니다: ${newSong.title} (오프라인)`);
      } else {
        if (!db) {
          throw new Error('Firebase 연결이 끊어졌습니다.');
        }

        console.log('📡 [AddSong] Firebase에 저장 시작...');
        const docRef = await addDoc(collection(db, 'songs'), songData);
        console.log('✅ [AddSong] Firebase 저장 성공! 문서 ID:', docRef.id);

        toast.success(`새 곡이 추가되었습니다: ${newSong.title}`);

        // 곡 저장 직후 태그 자동 생성 (가사가 있을 때만)
        await runAutoTagging(docRef.id, songData.lyrics, songData.title);
      }

      setNewSong({
        title: '',
        subtitle: '',
        note: '',
        category: '',
        description: '',
        youtubeUrl: '',
        lyrics: '',
        catechismRefs: []
      });
      setNewSongHasNote(false);
      console.log('✅ [AddSong] 폼 초기화 완료');

    } catch (error: any) {
      console.error('❌ [AddSong] 저장 오류:', error);

      let errorMessage = '곡 추가 중 오류가 발생했습니다.';

      if (error?.code === 'permission-denied') {
        errorMessage = 'Firebase 권한이 없습니다. 관리자에게 문의하세요.';
      } else if (error?.code === 'unavailable') {
        errorMessage = 'Firebase 서버에 연결할 수 없습니다. 네트워크를 확인하세요.';
      } else if (error?.message) {
        errorMessage += ' ' + error.message;
      }

      toast.error(errorMessage);

    } finally {
      setIsAddingSong(false);
      console.log('🎵 [AddSong] 프로세스 종료');
    }
  };

  // Update song handler
  const handleUpdateSong = async () => {
    if (!editingSong || !editSongData.title || !editSongData.category) {
      toast.error('곡 제목과 카테고리는 필수입니다.');
      return;
    }

    try {
      const finalAudioUrl = generateR2UrlFromTitle(editSongData.title, editSongExt);

      const updatedData: any = {
        title: editSongData.title.trim(),
        category: editSongData.category,
        audioUrl: finalAudioUrl,
        updated_at: new Date().toISOString()
      };

      if (editSongData.description && editSongData.description.trim()) {
        updatedData.description = fixSermonSeparator(editSongData.description.trim());
      }

      // 부제·한 줄 설명(선택): 값이 있으면 저장, 비웠거나 체크를 껐는데 기존 값이 있으면 필드를 지운다
      const subtitle = editSongData.subtitle.trim();
      const note = editSongHasNote ? editSongData.note.trim() : '';
      if (subtitle) updatedData.subtitle = subtitle;
      if (note) updatedData.note = note;
      const clearSubtitle = !subtitle && !!editingSong.subtitle;
      const clearNote = !note && !!editingSong.note;

      if (editSongData.youtubeUrl && editSongData.youtubeUrl.trim()) {
        updatedData.youtubeUrl = editSongData.youtubeUrl.trim();
      }

      if (editSongData.lyrics && editSongData.lyrics.trim()) {
        updatedData.lyrics = editSongData.lyrics.trim();
      }

      // 매핑은 빈 배열도 저장하여 관리자의 해제가 반영되도록 한다.
      updatedData.catechismRefs = editSongData.catechismRefs;

      if (isOfflineMode || !db) {
        setSongsLocal((prev) =>
          prev.map((s) =>
            s.id === editingSong.id
              ? {
                  ...s,
                  ...updatedData,
                  ...(clearSubtitle ? { subtitle: undefined } : {}),
                  ...(clearNote ? { note: undefined } : {}),
                }
              : s
          )
        );

        toast.success(`곡이 수정되었습니다: ${editSongData.title} (오프라인)`);
      } else {
        await updateDoc(doc(db, 'songs', editingSong.id), {
          ...updatedData,
          ...(clearSubtitle ? { subtitle: deleteField() } : {}),
          ...(clearNote ? { note: deleteField() } : {}),
        });
        toast.success(`곡이 수정되었습니다: ${editSongData.title}`);

        // 수정 시 가사 또는 제목이 "실제로" 바뀐 경우에만 태그 재생성(API 호출).
        // youtubeUrl·카테고리·구분 등만 변경되면 기존 tags/moods 보존 + API 미호출.
        const lyricsChanged =
          (updatedData.lyrics ?? '').trim() !== (editingSong.lyrics ?? '').trim();
        const titleChanged =
          (updatedData.title ?? '').trim() !== (editingSong.title ?? '').trim();
        console.log('🏷️ [UpdateSong] 변경 감지:', {
          songId: editingSong.id,
          lyricsChanged,
          titleChanged,
          hasLyrics: !!updatedData.lyrics,
          title: updatedData.title,
        });
        if (lyricsChanged || titleChanged) {
          await runAutoTagging(editingSong.id, updatedData.lyrics, updatedData.title);
          console.log('🏷️ [UpdateSong] runAutoTagging 호출 완료:', editingSong.id);
        } else {
          console.log(
            '🏷️ [UpdateSong] 가사·제목 변경 없음 — 태그 재생성 건너뜀:',
            editingSong.id,
          );
        }
      }

      setEditingSong(null);
      setEditSongData({ title: '', subtitle: '', note: '', category: '', description: '', youtubeUrl: '', lyrics: '', catechismRefs: [] });

    } catch (error: any) {
      console.error('❌ [UpdateSong] 수정 오류:', error);
      toast.error('곡 수정 중 오류가 발생했습니다: ' + error.message);
    }
  };

  // Delete song handler
  // 곡 비활성화/활성화 토글 — 일반 목록에서만 숨기고 관리 목록엔 남긴다
  const handleToggleSongActive = async (song: Song) => {
    if (!isAdmin) {
      toast.error('관리자 권한이 필요합니다.');
      return;
    }
    const nextActive = song.active === false; // 비활성이면 활성으로, 그 외(활성)면 비활성으로
    try {
      if (isOfflineMode || !db) {
        setSongsLocal((prev) =>
          prev.map((s) => (s.id === song.id ? { ...s, active: nextActive } : s))
        );
      } else {
        await updateDoc(doc(db, 'songs', song.id), {
          active: nextActive,
          updated_at: new Date().toISOString(),
        });
      }
      toast.success(
        nextActive
          ? `"${song.title}" 곡이 활성화되었습니다.`
          : `"${song.title}" 곡이 비활성화되었습니다.`
      );
    } catch (error) {
      console.error('❌ [ToggleActive] 실패:', error);
      toast.error('상태 변경에 실패했습니다.');
    }
  };

  const handleDeleteSong = async (songId: string) => {
    if (!isAdmin) {
      toast.error('관리자 권한이 필요합니다.');
      return;
    }

    const songToDelete = allSongs.find(song => song.id === songId);

    try {
      if (songToDelete && songs.indexOf(songToDelete) === currentSongIndex) {
        if (audioRef.current) {
          audioRef.current.pause();
          setIsPlaying(false);
        }
        setCurrentSongIndex(-1);
      }

      if (isOfflineMode || !db) {
        setSongsLocal((prev) => prev.filter((s) => s.id !== songId));

        toast.success(`"${songToDelete?.title}" 곡이 삭제되었습니다. (오프라인)`);
      } else {
        await deleteDoc(doc(db, 'songs', songId));
        toast.success(`"${songToDelete?.title}" 곡이 삭제되었습니다.`);
      }

    } catch (error: any) {
      console.error('❌ [DeleteSong] 삭제 오류:', error);
      toast.error('곡 삭제 중 오류가 발생했습니다: ' + error.message);
    }
  };

  // Admin login handler
  const handleAdminLogin = async () => {
    if (isAdminAuthenticating) return;

    if (!adminEmail || !adminPassword) {
      toast.error('이메일과 비밀번호를 모두 입력하세요.');
      return;
    }

    setIsAdminAuthenticating(true);

    console.log('🔐 [Admin] 로그인 시도 시작');
    console.log('🔐 [Admin] 입력된 이메일:', adminEmail);
    console.log('🔐 [Admin] Auth 객체 존재 여부:', !!auth);
    console.log('🔐 [Admin] Auth 객체 상세:', auth ? {
      app: auth.app?.name,
      currentUser: auth.currentUser?.email || 'null',
      config: {
        apiKey: auth.app?.options?.apiKey ? '설정됨' : '없음',
        authDomain: auth.app?.options?.authDomain || '없음',
        projectId: auth.app?.options?.projectId || '없음'
      }
    } : 'Auth 객체가 null입니다');

    try {
      if (!auth) {
        throw new Error('Firebase Auth가 초기화되지 않았습니다. Firebase 설정을 확인하세요.');
      }

      console.log('🔐 [Admin] signInWithEmailAndPassword 호출 시작...');
      const userCredential = await signInWithEmailAndPassword(auth, adminEmail, adminPassword);
      console.log('✅ [Admin] Firebase 인증 성공!');
      console.log('✅ [Admin] 사용자 정보:', {
        uid: userCredential.user.uid,
        email: userCredential.user.email,
        emailVerified: userCredential.user.emailVerified
      });

      console.log('🔐 [Admin] 관리자 상태 설정 중...');
      setIsAdmin(true);
      setShowAdminDialog(false);
      setAdminPassword('');

      if (rememberAdmin) {
        localStorage.setItem('symusic-admin-email', adminEmail);
        console.log('🔐 [Admin] 이메일을 로컬 스토리지에 저장함');
      }

      toast.success('관리자로 로그인되었습니다.');

      requestAnimationFrame(() => {
        console.log('🔐 [Admin] 관리 창 열기 실행');
        setShowAdminManagementDialog(true);
      });

    } catch (error: any) {
      console.error('❌ [Admin] Firebase 인증 실패 - 상세 오류 정보:');
      console.error('❌ [Admin] 오류 타입:', error?.constructor?.name || typeof error);
      console.error('❌ [Admin] 오류 코드:', error?.code || '코드 없음');
      console.error('❌ [Admin] 오류 메시지:', error?.message || '메시지 없음');
      console.error('❌ [Admin] 전체 오류 객체:', error);

      if (error?.code) {
        console.error('❌ [Admin] Firebase 오류 코드 분석:');
        switch (error.code) {
          case 'auth/api-key-not-valid':
            console.error('❌ [Admin] API 키가 유효하지 않습니다.');
            console.error('❌ [Admin] Firebase Console에서 API 키를 확인하세요.');
            console.error('❌ [Admin] 현재 사용 중인 API 키:', auth?.app?.options?.apiKey ? '설정됨' : '없음');
            break;
          case 'auth/invalid-email':
            console.error('❌ [Admin] 이메일 형식이 올바르지 않습니다.');
            break;
          case 'auth/user-disabled':
            console.error('❌ [Admin] 해당 사용자 계정이 비활성화되었습니다.');
            break;
          case 'auth/user-not-found':
            console.error('❌ [Admin] 해당 이메일로 등록된 사용자가 없습니다.');
            break;
          case 'auth/wrong-password':
            console.error('❌ [Admin] 비밀번호가 올바르지 않습니다.');
            break;
          case 'auth/network-request-failed':
            console.error('❌ [Admin] 네트워크 요청 실패. 인터넷 연결을 확인하세요.');
            break;
          default:
            console.error('❌ [Admin] 알 수 없는 Firebase 인증 오류:', error.code);
        }
      }

      const message = error?.message || 'Firebase 관리자 인증에 실패했습니다.';
      toast.error(message);
    } finally {
      setIsAdminAuthenticating(false);
      console.log('🔐 [Admin] 로그인 프로세스 종료');
    }
  };

  // Admin management access handler
  const handleAdminManagementAccess = () => {
    console.log('🔐 [Admin] 관리 접근 시도, isAdmin:', isAdmin);

    if (!isAdmin) {
      console.log('🔐 [Admin] 비밀번호 입력 창 표시');
      setShowAdminDialog(true);
    } else {
      console.log('🔐 [Admin] 바로 관리 창 열기');
      setShowAdminManagementDialog(true);
    }
  };

  // Admin logout handler
  const handleAdminLogout = async () => {
    try {
      await signOut(auth);
      setShowAdminManagementDialog(false);
      setShowAdminDialog(false);
      setAdminPassword('');
      // onAuthStateChanged 콜백이 setIsAdmin(false) 처리
      toast.success('로그아웃되었습니다.');
    } catch (error: any) {
      console.error('❌ [Admin] 로그아웃 오류:', error);
      toast.error('로그아웃 중 오류가 발생했습니다.');
    }
  };

  // Start editing song
  const startEditingSong = (song: Song) => {
    setEditingSong(song);
    setEditSongExt(audioExtFromUrl(song.audioUrl));
    setEditSongHasNote(!!song.note);
    setEditSongData({
      title: song.title,
      subtitle: song.subtitle || '',
      note: song.note || '',
      category: song.category,
      description: song.description || '',
      youtubeUrl: song.youtubeUrl || '',
      lyrics: song.lyrics || '',
      catechismRefs: Array.isArray(song.catechismRefs) ? song.catechismRefs : []
    });
    setActiveAdminTab('manage');
  };

  // 검색/태그/상황/가사 필터를 적용한 결과
  // (검색 탭과 찬양 탭 '검색결과' 미니 탭이 공통으로 사용)
  const getSearchResultSongs = () => {
    if (searchTab === 'tags') {
      if (selectedTags.length === 0) return songs;
      // 선택한 태그 중 하나라도 포함하면 노출 (OR)
      return songs.filter(
        (s) => Array.isArray(s.tags) && s.tags.some((t) => selectedTags.includes(t))
      );
    }

    if (searchTab === 'mood') {
      if (!selectedMood) return songs;
      const preset = MOOD_PRESETS.find((m) => m.label === selectedMood);
      if (!preset) return songs;
      return songs.filter(
        (s) => Array.isArray(s.moods) && s.moods.includes(preset.mood)
      );
    }

    if (searchTab === 'lyrics') {
      const q = lyricsQuery.trim().toLowerCase();
      if (!q) return songs;
      return songs.filter((s) => (s.lyrics || '').toLowerCase().includes(q));
    }

    // 예배별 (기본)
    return currentCategory === '전체'
      ? songs
      : songs.filter(song => song.category === currentCategory);
  };

  // 플레이어가 순회하고 찬양 탭이 표시하는 목록
  // - 즐겨찾기 모드: 즐겨찾기 곡
  // - 찬양 탭 '검색결과' 미니 탭: 필터 적용 결과
  // - 그 외(전체): 전체 곡
  const getFilteredSongs = () => {
    if (isFavoritesMode) {
      return songs.filter(song => favorites.includes(song.id));
    }
    if (songsMiniTab === 'search') {
      // 선택곡/전체 재생으로 구성된 큐가 있으면 그 큐를 우선 사용
      if (searchQueue.length > 0) return searchQueue;
      const result = getSearchResultSongs();
      // 검색 결과가 비어 있으면(필터 미적용/0건) 전체 곡으로 폴백
      return result.length > 0 ? result : songs;
    }
    return songs;
  };

  // Get next song index based on playback mode
  const getNextSongIndex = (currentIndex: number) => {
    const filteredSongs = getFilteredSongs();

    if (isShuffleEnabled && shuffledIndices.length > 0) {
      const currentShuffleIndex = shuffledIndices.indexOf(currentIndex);
      if (currentShuffleIndex < shuffledIndices.length - 1) {
        return shuffledIndices[currentShuffleIndex + 1];
      } else {
        if (repeatMode === 'all') {
          return shuffledIndices[0];
        }
        return -1;
      }
    } else {
      if (currentIndex < filteredSongs.length - 1) {
        return currentIndex + 1;
      } else {
        if (repeatMode === 'all') {
          return 0;
        }
        return -1;
      }
    }
  };

  // 특정 곡 객체를 바로 재생
  const playSongObject = (song: Song) => {
    setCurrentSongIndex(songs.indexOf(song));

    if (song.audioUrl && audioRef.current) {
      audioRef.current.src = song.audioUrl;
      audioRef.current.play().then(() => {
        setIsPlaying(true);
        trackSongPlay(song.id).catch((err) =>
          console.error('[Analytics] trackSongPlay failed:', err),
        );
      }).catch(error => {
        console.error('Playback failed:', error);
        toast.error(`오디오 재생에 실패했습니다: ${song.title}`);
      });
    } else {
      toast.error('오디오 파일이 없습니다.');
    }
  };

  // Play song
  const playSong = (index: number) => {
    const filteredSongs = getFilteredSongs();
    if (index < 0 || index >= filteredSongs.length) return;
    playSongObject(filteredSongs[index]);
  };

  const handleShareClick = (song: { id: string; title: string }) => {
    trackShare(song.id).catch((err) =>
      console.error('[Analytics] trackShare failed:', err),
    );
    shareSong(song);
  };

  // Enter favorites mode and play the first favorite
  const playFavorites = () => {
    if (favorites.length === 0) {
      toast('즐겨찾기한 곡이 없어요. 곡 옆 ⭐ 버튼으로 추가해보세요!');
      return;
    }

    const favoriteSongs = songs.filter(song => favorites.includes(song.id));
    if (favoriteSongs.length === 0) {
      toast('즐겨찾기한 곡을 찾을 수 없어요.');
      return;
    }

    setIsFavoritesMode(true);
    toast(`즐겨찾기 ${favoriteSongs.length}곡 재생을 시작합니다 ✨`);

    const firstSong = favoriteSongs[0];
    setCurrentSongIndex(songs.indexOf(firstSong));

    if (firstSong.audioUrl && audioRef.current) {
      audioRef.current.src = firstSong.audioUrl;
      audioRef.current.play().then(() => {
        setIsPlaying(true);
        trackSongPlay(firstSong.id).catch((err) =>
          console.error('[Analytics] trackSongPlay failed:', err),
        );
      }).catch(error => {
        console.error('Playback failed:', error);
        toast.error(`오디오 재생에 실패했습니다: ${firstSong.title}`);
      });
    } else {
      toast.error('오디오 파일이 없습니다.');
    }
  };

  // Exit favorites mode and return to normal browsing
  const exitFavoritesMode = () => {
    setIsFavoritesMode(false);
  };

  // 좌측 [전체] 미니탭 클릭 시: 기존 재생을 즉시 중단하고 전체 곡 첫 번째부터 자동재생
  const playAllFromStart = () => {
    if (songs.length === 0) return;
    exitFavoritesMode();
    setSongsMiniTab('all');
    playSongObject(songs[0]);
  };

  // 우측 [검색] 미니탭 클릭 시: 기존 재생을 즉시 중단하고 마지막 검색 재생 큐 첫 곡부터 자동재생
  const playSearchFromStart = () => {
    const list = searchQueue.length > 0 ? searchQueue : getSearchResultSongs();
    if (list.length === 0) return;
    exitFavoritesMode();
    setSongsMiniTab('search');
    playSongObject(list[0]);
  };

  // 검색 탭: 곡 한 줄 클릭 → 찬양 탭 이동 + 검색 미니 탭 생성/활성화
  // 큐는 클릭 시점의 검색 결과 전체로 고정(필터 해제 후에도 유지)
  const handlePickFromSearch = (index: number) => {
    const list = getSearchResultSongs();
    const song = list[index];
    if (!song) return;
    setSearchQueue(list);
    setSongsMiniTab('search');
    setIsFavoritesMode(false);
    setSearchTabCreated(true);
    setActiveTab('songs');
    playSongObject(song);
  };

  // 검색 탭 체크박스 토글
  const toggleSearchSongSelect = (id: string) => {
    setSelectedSearchSongs((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // 검색 탭: 선택곡 재생 → 체크된 곡들로 큐 구성 후 찬양 탭으로 이동
  const playSelectedSearchSongs = () => {
    const selected = getSearchResultSongs().filter((s) =>
      selectedSearchSongs.includes(s.id)
    );
    if (selected.length === 0) {
      toast.error('재생할 곡을 선택해주세요');
      return;
    }
    setSearchQueue(selected);
    setSongsMiniTab('search');
    setIsFavoritesMode(false);
    setSearchTabCreated(true);
    setActiveTab('songs');
    playSongObject(selected[0]);
  };

  // 검색 탭: 전체 재생 → 검색된 전체 곡으로 큐 구성 후 찬양 탭으로 이동
  const playAllSearchSongs = () => {
    const all = getSearchResultSongs();
    if (all.length === 0) return;
    setSearchQueue(all);
    setSongsMiniTab('search');
    setIsFavoritesMode(false);
    setSearchTabCreated(true);
    setActiveTab('songs');
    playSongObject(all[0]);
  };

  // Toggle play/pause
  const togglePlay = () => {
    if (!audioRef.current) return;

    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => {
        setIsPlaying(true);
      }).catch(error => {
        console.error('Playback failed:', error);
        toast.error('오디오 재생에 실패했습니다.');
      });
    }
  };

  // Skip to next/previous song
  const skipToNext = () => {
    const filteredSongs = getFilteredSongs();
    const currentIndex = filteredSongs.findIndex(song => songs.indexOf(song) === currentSongIndex);
    const nextIndex = getNextSongIndex(currentIndex);

    if (nextIndex >= 0) {
      playSong(nextIndex);
    }
  };

  const skipToPrevious = () => {
    const filteredSongs = getFilteredSongs();
    const currentIndex = filteredSongs.findIndex(song => songs.indexOf(song) === currentSongIndex);

    if (isShuffleEnabled && shuffledIndices.length > 0) {
      const currentShuffleIndex = shuffledIndices.indexOf(currentIndex);
      if (currentShuffleIndex > 0) {
        playSong(shuffledIndices[currentShuffleIndex - 1]);
      }
    } else {
      if (currentIndex > 0) {
        playSong(currentIndex - 1);
      }
    }
  };

  // Seek to position
  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!audioRef.current || !duration) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = x / rect.width;
    const newTime = percentage * duration;

    audioRef.current.currentTime = newTime;
    setCurrentTime(newTime);
  };

  // Initialize on mount
  useEffect(() => {
    const savedEmail = localStorage.getItem('symusic-admin-email');
    if (savedEmail) {
      setAdminEmail(savedEmail);
      setRememberAdmin(true);
    }

    let cleanup: (() => void) | undefined;

    const init = async () => {
      cleanup = await initializeCategories();
    };

    init();

    return () => {
      if (cleanup && typeof cleanup === 'function') {
        cleanup();
      }
    };
  }, []);

  // /0691 라우트일 때만 Firebase Auth 세션을 관리자 모드로 동기화.
  // 일반 라우트에서는 관리자 상태가 절대 켜지지 않도록 보장.
  useEffect(() => {
    if (!isAdminRoute) {
      setIsAdmin(false);
      setShowAdminDialog(false);
      setShowAdminManagementDialog(false);
      return;
    }
    if (!auth) return;

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        console.log('🔐 [Admin] Firebase 세션 활성화:', user.email);
        setIsAdmin(true);
        setShowAdminDialog(false);
      } else {
        console.log('🔐 [Admin] Firebase 세션 해제');
        setIsAdmin(false);
        setShowAdminDialog(true); // /0691 진입 시 로그인 모달 자동 오픈
      }
    });

    return () => unsubscribe();
  }, [isAdminRoute]);

  // Update shuffled indices when songs, category, or favorites mode changes
  useEffect(() => {
    if (isShuffleEnabled) {
      setShuffledIndices(generateShuffledIndices());
    }
  }, [songs, currentCategory, isShuffleEnabled, isFavoritesMode, favorites, searchTab, selectedTags, selectedMood, lyricsQuery, songsMiniTab]);

  // Audio event handlers
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
    };

    const handleLoadedMetadata = () => {
      setDuration(audio.duration);
    };

    const handleEnded = () => {
      setIsPlaying(false);

      if (repeatMode === 'one') {
        audio.currentTime = 0;
        audio.play().then(() => {
          setIsPlaying(true);
        });
      } else {
        const filteredSongs = getFilteredSongs();
        const currentIndex = filteredSongs.findIndex(song => songs.indexOf(song) === currentSongIndex);
        const nextIndex = getNextSongIndex(currentIndex);

        if (nextIndex >= 0) {
          playSong(nextIndex);
        }
      }
    };

    const handleError = () => {
      setIsPlaying(false);
      toast.error('오디오 로드 중 오류가 발생했습니다.');
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
    };
  }, [currentSongIndex, songs, repeatMode, isShuffleEnabled, shuffledIndices]);

  // Debug: 관리자 상태 변경 감지
  useEffect(() => {
    console.log('🔐 [Admin] 상태 변경됨:', {
      isAdmin,
      showAdminDialog,
      showAdminManagementDialog
    });
  }, [isAdmin, showAdminDialog, showAdminManagementDialog]);

  // 현재 재생 곡이 바뀔 때 곡 목록에서 해당 행이 보이도록 자동 스크롤
  // block: 'nearest' → 이미 화면 안에 보이면 스크롤하지 않음 (사용자 의도 존중)
  useEffect(() => {
    if (currentSongIndex < 0) return;
    currentSongRowRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  }, [currentSongIndex]);

  // 'NEW' 표시 대상 곡 id 집합. (전체 곡 기준 — 탭/필터와 무관)
  // - 금철/주일: 각 구분에서 created_at 이 가장 최신인 1곡이 추가 6일 이내이면 NEW.
  // - 기타: created_at 이 7일 이내인 곡은 전부 NEW (최신 1곡 제한 없음).
  // ★ 훅 규칙: 반드시 아래 early return(if (loading))보다 위에 둔다.
  const NEW_BADGE_MAX_AGE_MS = 6 * 24 * 60 * 60 * 1000;
  const OTHER_NEW_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
  const newSongIds = useMemo(() => {
    const now = Date.now();
    const result = new Set<string>();
    // 금철/주일: 각 분류 최신 1곡, 6일 이내
    for (const category of ['금철', '주일']) {
      let latest: { id: string; time: number } | null = null;
      for (const song of songs) {
        if (song.category !== category) continue;
        if (!song.created_at) continue;
        const time = new Date(song.created_at).getTime();
        if (Number.isNaN(time)) continue; // 파싱 실패 곡 제외
        if (!latest || time > latest.time) {
          latest = { id: song.id, time };
        }
      }
      if (latest && now - latest.time <= NEW_BADGE_MAX_AGE_MS) {
        result.add(latest.id);
      }
    }
    // 기타: 7일 이내면 전부 (최신 1곡 제한 없음)
    for (const song of songs) {
      if (song.category !== '기타') continue;
      if (!song.created_at) continue;
      const time = new Date(song.created_at).getTime();
      if (Number.isNaN(time)) continue; // 파싱 실패 곡 제외
      if (now - time <= OTHER_NEW_MAX_AGE_MS) {
        result.add(song.id);
      }
    }
    return result;
  }, [songs]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center px-4">
        <div className="text-center space-y-4">
          <Loader2 className="h-12 w-12 animate-spin text-purple-400 mx-auto" />
          <p className="text-white text-lg">음악 플레이어 로딩 중...</p>
          <p className="text-purple-300 text-base">기본 곡 설치 및 Firebase 연결 중...</p>
        </div>
      </div>
    );
  }

  const filteredSongs = getFilteredSongs();
  const searchResultSongs = getSearchResultSongs();

  // 찬양 탭 미니탭:
  // - 기본: [전체] [★] 2개
  // - 하단 '검색' 탭에서 곡 선택 → 재생을 한 번이라도 실행하면 [검색] 탭이 추가되어
  //   세션 종료 전까지 [전체] [★] [검색] 3개로 고정 유지.
  // [검색] 탭이 보여주는 곡 수는 마지막 검색 재생 큐(searchQueue) 길이.
  const searchCount = searchQueue.length;
  // 검색 탭 체크된(현재 결과 내) 곡 수
  const selectedSearchCount = searchResultSongs.filter((s) =>
    selectedSearchSongs.includes(s.id)
  ).length;
  const activeMiniTab: 'all' | 'search' | 'favorites' = isFavoritesMode
    ? 'favorites'
    : songsMiniTab === 'search'
    ? 'search'
    : 'all';

  // 검색 탭: 미선택 상태에서는 곡 목록 대신 안내 메시지만 노출
  const SEARCH_EMPTY_HINTS: Record<string, { icon: string; title: string; desc: string }> = {
    tags: {
      icon: '🏷️',
      title: '태그를 선택하면 해당 찬양이 표시됩니다',
      desc: '태그 버튼을 눌러 원하는 주제를 선택해보세요',
    },
    mood: {
      icon: '🎯',
      title: '상황을 선택하면 해당 찬양이 표시됩니다',
      desc: '원하는 상황 버튼을 눌러보세요',
    },
    lyrics: {
      icon: '🔍',
      title: '가사 키워드를 입력하면 해당 찬양이 표시됩니다',
      desc: '검색창에 단어를 입력해보세요',
    },
  };
  const searchHasSelection =
    searchTab === 'category' ||
    (searchTab === 'tags' && selectedTags.length > 0) ||
    (searchTab === 'mood' && !!selectedMood) ||
    (searchTab === 'lyrics' && lyricsQuery.trim().length > 0);
  const searchEmptyHint = SEARCH_EMPTY_HINTS[searchTab];

  const currentSong = currentSongIndex >= 0 ? songs[currentSongIndex] : null;
  const favoriteSongs = songs.filter((song) => favorites.includes(song.id));
  // songs 전체에서 사용된 태그 수집 (태그 탭 버튼 목록)
  const allTags = Array.from(
    new Set(songs.flatMap((s) => (Array.isArray(s.tags) ? s.tags : [])))
  ).sort((a, b) => a.localeCompare(b, 'ko'));

  // 곡 설명("제목|본문|설교자|구분|날짜") 파싱
  const parseSermon = (description?: string) =>
    description
      ?.split('|')
      .map((s) => s.trim())
      .filter((s) => s.length > 0) ?? [];

  // 곡 목록 한 줄 렌더러 (찬양/검색/즐겨찾기 공통)
  const renderSongList = (
    list: Song[],
    onPick: (index: number) => void,
    emptyText: string,
    selection?: { selectedIds: string[]; onToggle: (id: string) => void },
  ) => {
    if (list.length === 0) {
      return (
        <div className="text-center py-12">
          <Music className="h-8 w-8 text-gray-600 mx-auto mb-2" />
          <p className="text-gray-400 text-base">{emptyText}</p>
        </div>
      );
    }
    return (
      <div className="space-y-1.5">
        {list.map((song, index) => {
          const isCurrentSong = songs.indexOf(song) === currentSongIndex;
          return (
            <div
              key={song.id}
              ref={isCurrentSong ? currentSongRowRef : null}
              onClick={() => onPick(index)}
              className={`px-3 py-2.5 rounded-lg cursor-pointer transition-all ${
                isCurrentSong
                  ? 'bg-gradient-to-r from-purple-500/25 to-pink-500/25 border border-purple-500/40'
                  : 'bg-slate-800/40 border border-slate-700/60 hover:bg-slate-700/50 active:bg-slate-700/70'
              }`}
            >
              <div className="flex items-center gap-2">
                {selection && (
                  <input
                    type="checkbox"
                    checked={selection.selectedIds.includes(song.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      e.stopPropagation();
                      selection.onToggle(song.id);
                    }}
                    className="flex-shrink-0 w-5 h-5 accent-purple-600 cursor-pointer"
                    aria-label={`${song.title} 선택`}
                  />
                )}
                <span className="text-gray-500 font-mono w-5 flex-shrink-0 text-base text-center">
                  {index + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    <SongTitle
                      title={song.title}
                      className="text-white text-base break-words"
                      tagClassName="text-xs text-purple-300/80 leading-tight"
                      restClassName="line-clamp-1"
                    />
                    {newSongIds.has(song.id) && (
                      <span className="new-badge flex-shrink-0 text-[10px] font-bold text-teal-400">
                        NEW
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleShareClick({ id: song.id, title: song.title });
                  }}
                  className="flex-shrink-0 p-1.5 rounded hover:bg-slate-600/40 transition-colors"
                  aria-label={`${song.title} 공유하기`}
                  title="공유하기"
                >
                  <Share2 className="h-4 w-4 text-gray-500 hover:text-purple-300" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(song.id);
                  }}
                  className="flex-shrink-0 p-1.5 rounded hover:bg-slate-600/40 transition-colors"
                  aria-label={isFavorite(song.id) ? '즐겨찾기에서 제거' : '즐겨찾기에 추가'}
                  title={isFavorite(song.id) ? '즐겨찾기에서 제거' : '즐겨찾기에 추가'}
                >
                  <Star
                    className={`h-4 w-4 ${
                      isFavorite(song.id)
                        ? 'fill-pink-400 text-pink-400'
                        : 'text-gray-500 hover:fill-pink-400 hover:text-pink-400'
                    }`}
                  />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const TABS: { key: MainTabKey; label: string; icon: React.ReactNode }[] = [
    { key: 'songs', label: '찬양', icon: <Music className="h-6 w-6" /> },
    { key: 'search', label: '검색', icon: <Search className="h-6 w-6" /> },
    { key: 'downloads', label: '다운로드', icon: <Download className="h-6 w-6" /> },
    { key: 'notices', label: '공지', icon: <Bell className="h-6 w-6" /> },
  ];

  return (
    <div className="min-h-screen-dvh bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 text-white">
      <div className="relative flex flex-col h-screen-dvh max-w-md mx-auto">

        {/* ===== 헤더 ===== */}
        <header className="sticky top-0 z-50 bg-slate-900/85 backdrop-blur border-b border-purple-500/20">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <div ref={musicMenuRef} className="relative flex-shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsMusicMenuOpen((v) => !v);
                    setIsMenuOpen(false);
                  }}
                  aria-label="음악 도구"
                  aria-expanded={isMusicMenuOpen}
                  title="음악 도구"
                  className="relative w-9 h-9 bg-gradient-to-r from-purple-500 to-pink-500 rounded-xl flex items-center justify-center"
                >
                  <Music className="h-5 w-5 text-white" />
                </button>

                {isMusicMenuOpen && (
                  <div className="absolute left-0 top-full mt-1 w-52 bg-slate-800 border border-purple-500/30 rounded-lg shadow-lg z-50 py-1 pb-2">
                    <p className="px-3 pt-1 pb-0.5 text-[11px] font-medium tracking-wide text-gray-500">음악</p>
                    <button
                      type="button"
                      onClick={() => {
                        setIsGitaOpen(true);
                        setIsMusicMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                    >
                      🎸 카포·조옮김
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMetronomeOpen(true);
                        setIsMusicMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                    >
                      🎹 메트로놈
                    </button>

                    {/* 모임 — 모든 사용자에게 표시. daylong 회비 관리(PIN 게이트는 페이지 안에서 처리) */}
                    <div className="my-1 h-px bg-white/20" />
                    <p className="px-3 pt-0.5 pb-0.5 text-[11px] font-medium tracking-wide text-gray-500">모임</p>
                    <button
                      type="button"
                      onClick={() => {
                        setIsDaylongOpen(true);
                        setIsMusicMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                    >
                      🗓️ daylong
                    </button>

                    {/* 관리(관리자 전용) — /0691(isAdminRoute)일 때만. 일반 사용자는 음악 도구만. */}
                    {isAdminRoute && (
                      <>
                        <div className="my-1 h-px bg-white/20" />
                        <p className="px-3 pt-0.5 pb-0.5 text-[11px] font-medium tracking-wide text-gray-500">관리</p>

                        {isAdmin ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                handleAdminManagementAccess();
                                setIsMusicMenuOpen(false);
                              }}
                              className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                            >
                              ⚙️ 곡 관리
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsAnalyticsOpen(true);
                                setIsMusicMenuOpen(false);
                              }}
                              className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                            >
                              📊 통계
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowPlaylistDialog(true);
                                setIsMusicMenuOpen(false);
                              }}
                              className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                            >
                              🎵 플레이리스트 공유
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowBannerDialog(true);
                                setIsMusicMenuOpen(false);
                              }}
                              className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                            >
                              📣 배너 관리
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowDownloadDialog(true);
                                setIsMusicMenuOpen(false);
                              }}
                              className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                            >
                              📥 다운로드 관리
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowRecorderDialog(true);
                                setIsMusicMenuOpen(false);
                              }}
                              className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                            >
                              🎙️ 설교녹음
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                handleAdminLogout();
                                setIsMusicMenuOpen(false);
                              }}
                              className="w-full text-left px-3 py-2.5 text-sm text-red-300 hover:bg-red-500/10 transition-colors"
                            >
                              🚪 로그아웃
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              handleAdminManagementAccess();
                              setIsMusicMenuOpen(false);
                            }}
                            className="w-full text-left px-3 py-2.5 text-sm text-gray-100 hover:bg-purple-500/20 transition-colors"
                          >
                            🔐 관리자 로그인
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <h1 className="text-lg font-bold leading-tight">SY Music</h1>
                <p className="text-base text-purple-300 truncate">수영로말씀적용찬양</p>
              </div>
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
            {/* 개발자 정보 — 누구나 접근(게이트 없음). 햄버거와 별개 아이콘. */}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsAboutOpen(true)}
              aria-label="개발자 정보"
              title="개발자 정보"
              className="text-white hover:text-white hover:bg-transparent"
              style={{ padding: '8px', lineHeight: 0, height: 'auto' }}
            >
              <Info style={{ width: '24px', height: '24px' }} strokeWidth={1.5} color="white" />
            </Button>

            <div ref={menuRef} className="relative flex-shrink-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setIsMenuOpen((v) => !v);
                  setIsMusicMenuOpen(false);
                }}
                aria-label="메뉴 열기"
                title="메뉴"
                className="text-white hover:text-white hover:bg-transparent"
                style={{ padding: '8px', lineHeight: 0, height: 'auto' }}
              >
                <Menu style={{ width: '26px', height: '26px' }} strokeWidth={1.5} color="white" />
              </Button>

              {isMenuOpen && (
                <div className="absolute right-0 top-full mt-1 w-52 bg-slate-800 border border-purple-500/30 rounded-lg shadow-lg max-h-[70vh] overflow-y-auto z-50 py-1 pb-2">
                  {/* ── 1단: 신앙 (메인, 강조) ── */}
                  <p className="px-3 pt-1 pb-0.5 text-[11px] font-medium tracking-wide text-gray-500">신앙</p>
                  <button
                    type="button"
                    onClick={() => {
                      setIsBibleOnOpen(true);
                      setIsMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 text-left px-3 py-3.5 text-base font-semibold text-teal-300 bg-teal-500/10 hover:bg-teal-500/20 transition-colors"
                  >
                    <MonitorPlay className="h-5 w-5 shrink-0 text-teal-400" />
                    말씀:ON
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSarangbangOpen(true);
                      setIsMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 text-left px-3 py-3.5 text-base font-semibold text-rose-200 bg-[rgba(244,114,182,0.14)] hover:bg-[rgba(244,114,182,0.22)] transition-colors"
                  >
                    <HeartHandshake className="h-5 w-5 shrink-0 text-rose-300" />
                    사랑방
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsBibleReaderOpen(true);
                      setIsMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 text-left px-3 py-3.5 text-base font-semibold text-[#e8c24a] bg-teal-500/10 hover:bg-teal-500/20 transition-colors"
                  >
                    <BookMarked className="h-5 w-5 shrink-0 text-[#e8c24a]" />
                    성경말씀
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMemoryOpen(true);
                      setIsMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 text-left px-3 py-3.5 text-base font-semibold text-teal-300 bg-teal-500/10 hover:bg-teal-500/20 transition-colors"
                  >
                    <Scroll className="h-5 w-5 shrink-0 text-teal-400" />
                    성경암송
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsConfessionOpen(true);
                      setIsMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 text-left px-3 py-3.5 text-base font-semibold text-teal-300 bg-teal-500/10 hover:bg-teal-500/20 transition-colors"
                  >
                    <BookOpen className="h-5 w-5 shrink-0 text-teal-400" />
                    신앙고백문답
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMinistersOpen(true);
                      setIsMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 text-left px-3 py-3.5 text-base font-semibold text-teal-300 bg-teal-500/10 hover:bg-teal-500/20 transition-colors"
                  >
                    <Users className="h-5 w-5 shrink-0 text-teal-400" />
                    교회를 섬기는분
                  </button>
                  {/* 관리 섹션(곡관리·통계·로그아웃·관리자로그인)은 음표 로고 메뉴로 이동됨 */}
                </div>
              )}
            </div>
            </div>
          </div>

          {isOfflineMode && (
            <div className="flex items-center gap-1 px-4 pb-2 -mt-1 text-base text-orange-400">
              <WifiOff className="h-3 w-3" />
              <span>오프라인 모드</span>
            </div>
          )}
        </header>

        {/* ===== 본문 (탭별 화면) ===== */}
        <main
          className="flex-1 min-h-0 overflow-y-auto scrollbar-hide"
          style={{ paddingBottom: 88 }}
        >
          {/* --- 🎵 찬양 탭 (기존 3단 레이아웃 복원) --- */}
          {activeTab === 'songs' && (
            <div className="px-3 py-1.5 space-y-1.5">
              {/* 0. 미니 탭 바 — [전체] [즐겨찾기] [검색] 3개 상시 노출 (높이 h-10 = 40px, 터치 최소 영역 유지)
                  - [검색]은 첫 검색 재생 전까지 흐리게(비활성), 클릭 불가
                  - 활성 배경색은 violet-800 (#5B21B6) */}
              <div className="flex items-stretch gap-2">
                {/* [전체] (좌측 고정) */}
                <button
                  type="button"
                  onClick={() => {
                    // 같은 활성 탭 재클릭은 무시, 다른 탭에서 넘어오면 첫 곡부터 재시작
                    if (activeMiniTab === 'all') return;
                    playAllFromStart();
                  }}
                  className={`flex-1 h-10 rounded-lg text-base font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    activeMiniTab === 'all'
                      ? 'bg-violet-800 text-white shadow-sm shadow-violet-900/40'
                      : 'bg-slate-700/50 text-gray-400 hover:bg-slate-700/70'
                  }`}
                >
                  <span>전체 ({songs.length})</span>
                </button>

                {/* [즐겨찾기] — 곡 없으면 흐리게(클릭 불가) */}
                <button
                  type="button"
                  disabled={favoriteSongs.length === 0}
                  onClick={() => {
                    if (activeMiniTab === 'favorites') return;
                    if (favoriteSongs.length === 0) return;
                    playFavorites();
                  }}
                  className={`flex-1 h-10 rounded-lg text-base font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    activeMiniTab === 'favorites'
                      ? 'bg-violet-800 text-white shadow-sm shadow-violet-900/40'
                      : favoriteSongs.length > 0
                      ? 'bg-slate-700/50 text-gray-400 hover:bg-slate-700/70'
                      : 'bg-slate-800/40 text-gray-600 opacity-40 cursor-not-allowed'
                  }`}
                  aria-label="즐겨찾기"
                >
                  <span>즐겨찾기</span>
                </button>

                {/* [검색] — 항상 노출. 검색 탭에서 곡 선택 후 재생을 한 번 실행해야 활성화됨.
                    한 번 활성화되면 세션 종료 전까지 활성 상태 유지 */}
                <button
                  type="button"
                  disabled={!searchTabCreated}
                  onClick={() => {
                    if (!searchTabCreated) return;
                    if (activeMiniTab === 'search') return;
                    playSearchFromStart();
                  }}
                  className={`flex-1 h-10 rounded-lg text-base font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    activeMiniTab === 'search'
                      ? 'bg-violet-800 text-white shadow-sm shadow-violet-900/40'
                      : searchTabCreated
                      ? 'bg-slate-700/50 text-gray-400 hover:bg-slate-700/70'
                      : 'bg-slate-800/40 text-gray-600 opacity-40 cursor-not-allowed'
                  }`}
                >
                  <span>검색 ({searchCount})</span>
                </button>
              </div>

              {/* 0-1. 배너 — config/banner 가 enabled 일 때만 (관리자 무관, 모든 사용자) */}
              {banner && <PlaylistBanner text={banner.text} onClick={handleBannerClick} />}

              {/* 1. 곡 목록 박스 — 고정 높이(5곡), 내부 스크롤 */}
              <Card className="bg-slate-800/50 border-slate-700">
                <CardHeader className="px-2 pt-0 pb-1.5 sm:px-2 sm:pt-0 sm:pb-1.5">
                  <CardTitle className="text-base text-white flex items-center space-x-1.5">
                    <List className="h-3.5 w-3.5" />
                    <span>곡 목록 ({filteredSongs.length})</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-2 pt-0 pb-2 sm:px-2 sm:pt-0 sm:pb-2">
                  {/* 미니탭(전체/즐겨찾기/검색) 공용 곡 목록 — 스크롤바 항상 표시 */}
                  <div className="max-h-40 overflow-y-scroll scrollbar-visible">
                    {filteredSongs.length === 0 ? (
                      <div className="text-center py-3">
                        <Music className="h-6 w-6 text-gray-600 mx-auto mb-1" />
                        <p className="text-gray-400 text-base">
                          {isFavoritesMode
                            ? '즐겨찾기한 곡이 없어요'
                            : '검색 결과가 없습니다'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {filteredSongs.map((song, index) => {
                          const isCurrentSong =
                            songs.indexOf(song) === currentSongIndex;
                          return (
                            <div
                              key={song.id}
                              ref={isCurrentSong ? currentSongRowRef : null}
                              onClick={() => playSong(index)}
                              className={`px-2 py-1 rounded cursor-pointer transition-all text-base ${
                                isCurrentSong
                                  ? 'bg-gradient-to-r from-purple-500/20 to-pink-500/20 border border-purple-500/30'
                                  : 'bg-slate-700/30 hover:bg-slate-700/50 active:bg-slate-700/70'
                              }`}
                            >
                              <div className="flex items-center space-x-2">
                                <span className="text-gray-400 font-mono w-5 flex-shrink-0 text-base">
                                  {index + 1}
                                </span>
                                <div className="flex-1 min-w-0 flex items-center space-x-1">
                                  <SongTitle
                                    title={song.title}
                                    className="text-white text-base break-words"
                                    tagClassName="text-xs text-purple-300/80 leading-tight"
                                    restClassName="line-clamp-1"
                                  />
                                  {newSongIds.has(song.id) && (
                                    <span className="new-badge flex-shrink-0 text-[10px] font-bold text-teal-400">
                                      NEW
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleShareClick({ id: song.id, title: song.title });
                                  }}
                                  className="flex-shrink-0 p-1 -m-1 rounded hover:bg-slate-600/40 transition-colors"
                                  aria-label={`${song.title} 공유하기`}
                                  title="공유하기"
                                >
                                  <Share2 className="h-5 w-5 text-gray-500 hover:text-purple-300" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleFavorite(song.id);
                                  }}
                                  className="flex-shrink-0 p-1 -m-1 rounded hover:bg-slate-600/40 transition-colors"
                                  aria-label={isFavorite(song.id) ? '즐겨찾기에서 제거' : '즐겨찾기에 추가'}
                                  title={isFavorite(song.id) ? '즐겨찾기에서 제거' : '즐겨찾기에 추가'}
                                >
                                  <Star
                                    className={`h-5 w-5 ${
                                      isFavorite(song.id)
                                        ? 'fill-pink-400 text-pink-400'
                                        : 'text-gray-500 hover:fill-pink-400 hover:text-pink-400'
                                    }`}
                                  />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* 2. 플레이어 — 진행바 + 컨트롤 */}
              <Card className="bg-slate-800/50 border-slate-700">
                <CardContent className="px-2 py-2 sm:px-2 sm:py-2">
                  {currentSong ? (
                    <div className="space-y-3 py-0.5">
                      <div className="space-y-1.5">
                        <div
                          className="w-full h-1.5 bg-slate-600 rounded-full cursor-pointer"
                          onClick={handleSeek}
                        >
                          <div
                            className="h-full bg-gradient-to-r from-purple-500 to-pink-500 rounded-full transition-all duration-100"
                            style={{ width: duration ? `${(currentTime / duration) * 100}%` : '0%' }}
                          />
                        </div>
                        <div className="flex justify-between text-base text-gray-400">
                          <span>{formatTime(currentTime)}</span>
                          <span>{formatTime(duration)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-center space-x-3">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={toggleRepeatMode}
                          className={`p-2 relative hover:bg-purple-500/20 ${
                            repeatMode === 'off'
                              ? 'text-gray-500 hover:text-gray-400'
                              : 'text-purple-400 hover:text-purple-300'
                          }`}
                        >
                          {repeatMode === 'one' ? (
                            <div className="relative">
                              <Repeat className="h-4 w-4" />
                              <span className="absolute -top-1 -right-1 text-xs font-bold bg-purple-500 text-white rounded-full w-3 h-3 flex items-center justify-center leading-none">
                                1
                              </span>
                            </div>
                          ) : (
                            <Repeat className="h-4 w-4" />
                          )}
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={skipToPrevious}
                          className="text-white hover:text-purple-300 hover:bg-purple-500/20 p-2"
                        >
                          <SkipBack className="h-4 w-4" />
                        </Button>

                        <Button
                          onClick={togglePlay}
                          size="sm"
                          className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 w-12 h-12 rounded-full"
                          disabled={!currentSong.audioUrl}
                        >
                          {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 ml-0.5" />}
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={skipToNext}
                          className="text-white hover:text-purple-300 hover:bg-purple-500/20 p-2"
                        >
                          <SkipForward className="h-4 w-4" />
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={toggleShuffle}
                          className={`p-2 hover:bg-purple-500/20 ${
                            isShuffleEnabled
                              ? 'text-purple-400 hover:text-purple-300'
                              : 'text-gray-500 hover:text-gray-400'
                          }`}
                        >
                          <Shuffle className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-2 py-2">
                      <Music className="h-5 w-5 text-gray-600 flex-shrink-0" />
                      <span className="text-base text-gray-400">곡을 선택해주세요</span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* 3. 가사 영역 — 본문(main) 스크롤 영역 안에서 함께 스크롤 */}
              <Card className="bg-slate-800/50 border-slate-700">
                <CardHeader className="px-2 pt-2 pb-0 sm:px-2 sm:pt-2 sm:pb-0">
                  <CardTitle className="text-base text-white flex items-center space-x-2">
                    <Scroll className="h-4 w-4" />
                    <span>가사</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-2 pt-0 pb-2 sm:px-2 sm:pt-0 sm:pb-2">
                  <div className="bg-slate-700/30 rounded-lg p-2">
                    {currentSong && currentSong.lyrics ? (
                      <div className="space-y-2">
                        <div className="text-left border-b border-slate-600 pb-2 text-base space-y-1 break-keep">
                          {(() => {
                            const parts = parseSermon(currentSong.description);
                            return (
                              <>
                                {parts[0] && (
                                  <p>
                                    <span className="text-gray-500">· </span>
                                    <span className="text-gray-400">설교제목: </span>
                                    <span className="text-gray-200">{parts[0]}</span>
                                  </p>
                                )}
                                {parts[1] && (
                                  <p>
                                    <span className="text-gray-500">· </span>
                                    <span className="text-gray-400">설교본문: </span>
                                    <span className="text-gray-200">{parts[1]}</span>
                                  </p>
                                )}
                                {parts[2] && (
                                  <p>
                                    <span className="text-gray-500">· </span>
                                    <span className="text-gray-400">설교자: </span>
                                    <span className="text-gray-200">{parts[2]}</span>
                                  </p>
                                )}
                                {(parts[3] || parts[4]) && (
                                  <p>
                                    {parts[3] && (
                                      <>
                                        <span className="text-gray-500">· </span>
                                        <span className="text-gray-400">구분: </span>
                                        <span className="text-gray-200">{parts[3]}</span>
                                      </>
                                    )}
                                    {parts[3] && parts[4] && (
                                      <span className="mx-1 text-gray-500">|</span>
                                    )}
                                    {parts[4] && (
                                      <>
                                        <span className="text-gray-500">· </span>
                                        <span className="text-gray-400">날짜: </span>
                                        <span className="text-gray-200">{parts[4]}</span>
                                      </>
                                    )}
                                  </p>
                                )}
                              </>
                            );
                          })()}
                        </div>
                        {currentSong.title && (
                          <SongTitle
                            as="h3"
                            title={currentSong.title}
                            subtitle={currentSong.subtitle}
                            note={currentSong.note}
                            auxClassName="mb-14"
                            className="text-2xl font-bold text-white text-center break-keep"
                            tagClassName="text-sm font-semibold text-purple-300 tracking-wide mb-0.5"
                          />
                        )}
                        <div className="whitespace-pre-line text-white leading-relaxed text-center text-base break-keep">
                          {currentSong.lyrics}
                        </div>
                        {currentSong.catechismRefs && currentSong.catechismRefs.length > 0 && (
                          <>
                            {/* 가사 ↔ 신앙고백 카드 여백 (구분선 없이 약 2줄 높이 56px)
                                인라인 스타일 spacer로 확실히 반영 */}
                            <div style={{ height: '3.5rem' }} />
                            <CatechismRefs refs={currentSong.catechismRefs} />
                          </>
                        )}
                        <div className="text-center pt-3 border-t border-slate-600 flex items-center justify-center gap-2 flex-wrap">
                          {currentSong.youtubeUrl && (
                            <Button
                              size="sm"
                              onClick={() => window.open(currentSong.youtubeUrl, '_blank', 'noopener,noreferrer')}
                              className="bg-purple-900/50 hover:bg-purple-800/60 text-white hover:text-pink-400 border border-purple-500/30 text-base transition-colors duration-200"
                            >
                              <Youtube className="h-3 w-3 mr-1 text-red-500" />
                              설교YouTube
                            </Button>
                          )}
                          <button
                            onClick={() => handleShareClick({ id: currentSong.id, title: currentSong.title })}
                            onPointerDown={() => setIsSharePressed(true)}
                            onPointerUp={() => setIsSharePressed(false)}
                            onPointerLeave={() => setIsSharePressed(false)}
                            onPointerCancel={() => setIsSharePressed(false)}
                            className={`h-9 px-3 rounded-md font-semibold text-base inline-flex items-center justify-center gap-1 border border-purple-500/30 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
                              isSharePressed
                                ? 'bg-purple-950 text-pink-400 scale-[0.98]'
                                : 'bg-purple-900/50 hover:bg-purple-800/60 text-white hover:text-pink-400'
                            }`}
                          >
                            <Share2 className="h-3 w-3" />
                            이 찬양 공유 하기
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className={`text-center ${currentSong ? 'py-6 space-y-2' : 'py-3 space-y-1'}`}>
                        <Scroll className={`text-gray-600 mx-auto ${currentSong ? 'h-8 w-8' : 'h-6 w-6'}`} />
                        <div>
                          <p className="text-gray-400 text-base">
                            {currentSong ? '이 곡에는 가사가 없습니다' : '곡을 선택하면 가사가 표시됩니다'}
                          </p>
                          {currentSong && (
                            <>
                              <p className="text-base text-gray-500 mt-1">
                                관리자가 가사를 추가할 수 있습니다
                              </p>
                              <div className="pt-3">
                                <button
                                  onClick={() => handleShareClick({ id: currentSong.id, title: currentSong.title })}
                                  onPointerDown={() => setIsSharePressed(true)}
                                  onPointerUp={() => setIsSharePressed(false)}
                                  onPointerLeave={() => setIsSharePressed(false)}
                                  onPointerCancel={() => setIsSharePressed(false)}
                                  className={`h-9 px-3 rounded-md border font-semibold text-base inline-flex items-center justify-center gap-1 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
                                    isSharePressed
                                      ? 'bg-purple-950 text-pink-300 border-pink-400/70 scale-[0.98]'
                                      : 'bg-purple-800 text-white border-purple-400/60 hover:text-pink-300 hover:border-pink-400/70'
                                  }`}
                                >
                                  <Share2 className="h-3 w-3" />
                                  곡 공유하기
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* --- 🔍 검색 탭 --- */}
          {activeTab === 'search' && (
            <div className="px-4 py-4 space-y-3">
              <div className="grid grid-cols-4 gap-1">
                {SEARCH_TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      setSearchTab(t.key);
                      setSelectedSearchSongs([]);
                    }}
                    className={`h-10 rounded-md text-base font-medium transition-colors ${
                      searchTab === t.key
                        ? 'bg-purple-600 text-white shadow-sm shadow-purple-900/40'
                        : 'bg-slate-800/50 text-gray-300 border border-purple-400/30 hover:bg-purple-900/40'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div>
                {searchTab === 'category' && (
                  <Select value={currentCategory} onValueChange={setCurrentCategory}>
                    <SelectTrigger className="w-full bg-slate-800/50 border-purple-400 text-white h-12">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      <SelectItem value="전체" className="text-white hover:bg-purple-600/20">🎵 전체</SelectItem>
                      <SelectItem value="금철" className="text-white hover:bg-purple-600/20">🌙 금철</SelectItem>
                      <SelectItem value="주일" className="text-white hover:bg-purple-600/20">⛪ 주일</SelectItem>
                      <SelectItem value="QT" className="text-white hover:bg-purple-600/20">📖 QT</SelectItem>
                      <SelectItem value="기타" className="text-white hover:bg-purple-600/20">🎼 기타</SelectItem>
                    </SelectContent>
                  </Select>
                )}

                {searchTab === 'tags' && (
                  allTags.length === 0 ? (
                    <p className="text-base text-gray-400 py-2 px-1">아직 생성된 태그가 없습니다.</p>
                  ) : (
                    <>
                      {/* 태그 목록 — 기본은 4행 고정 높이 + 내부 스크롤(스크롤바 항상 표시).
                          칩 버튼: text-base + py-1.5 ≈ 36px, gap-1.5 = 6px → 4행 = 4*36 + 3*6 = 162px.
                          168px(10.5rem)로 두어 5행째 일부 노출 → 스크롤 가능 힌트.
                          '전체 보기' 시(tagsExpanded) 높이 고정/스크롤 제거하고 전부 펼친다. */}
                      <div
                        className={tagsExpanded ? 'pr-1' : 'overflow-y-scroll scrollbar-visible pr-1'}
                        style={tagsExpanded ? undefined : { height: '10.5rem' }}
                      >
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            ...allTags.filter((t) => selectedTags.includes(t)),
                            ...allTags.filter((t) => !selectedTags.includes(t)),
                          ].map((tag) => {
                            const active = selectedTags.includes(tag);
                            return (
                              <button
                                key={tag}
                                type="button"
                                onClick={() =>
                                  setSelectedTags((prev) =>
                                    prev.includes(tag)
                                      ? prev.filter((x) => x !== tag)
                                      : [...prev, tag]
                                  )
                                }
                                className={`px-2.5 py-1.5 rounded-full text-base transition-colors ${
                                  active
                                    ? 'bg-purple-600 text-white'
                                    : 'bg-slate-700/40 text-gray-300 hover:bg-purple-900/40'
                                }`}
                              >
                                #{tag}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setTagsExpanded((v) => !v)}
                        aria-expanded={tagsExpanded}
                        className="mt-2 w-full inline-flex items-center justify-center gap-1 rounded-md border border-purple-400/30 bg-purple-900/30 py-2 text-base text-purple-200 transition-colors hover:bg-purple-900/50 active:bg-purple-900/60"
                      >
                        {tagsExpanded ? (
                          <>
                            접기 <ChevronUp className="h-4 w-4" />
                          </>
                        ) : (
                          <>
                            태그 전체 보기 <ChevronDown className="h-4 w-4" />
                          </>
                        )}
                      </button>
                    </>
                  )
                )}

                {searchTab === 'mood' && (
                  // 상황 태그 — 10개 버튼을 스크롤 없이 한 화면에 모두 표시. 높이 auto.
                  <div className="grid grid-cols-2 gap-2">
                    {MOOD_PRESETS.map((m) => {
                      const active = selectedMood === m.label;
                      return (
                        <button
                          key={m.label}
                          type="button"
                          onClick={() => setSelectedMood(active ? null : m.label)}
                          className={`px-2 py-3 rounded-md text-sm leading-snug break-keep transition-colors sm:text-base ${
                            active
                              ? 'bg-purple-600 text-white'
                              : 'bg-slate-700/40 text-gray-300 hover:bg-purple-900/40'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchTab === 'lyrics' && (
                  <Input
                    value={lyricsQuery}
                    onChange={(e) => setLyricsQuery(e.target.value)}
                    placeholder="가사 키워드를 입력하세요"
                    className="w-full bg-slate-800/50 border-purple-400/40 text-white h-12 text-base"
                  />
                )}
              </div>

              {searchHasSelection ? (
                <>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      onClick={playSelectedSearchSongs}
                      className="h-11 bg-teal-500 hover:bg-teal-600 text-white justify-center text-base font-semibold"
                    >
                      <Play className="h-4 w-4 mr-1.5" />
                      선택곡 재생 ({selectedSearchCount})
                    </Button>
                    <Button
                      onClick={playAllSearchSongs}
                      disabled={searchResultSongs.length === 0}
                      className="h-11 bg-gradient-to-r from-pink-600 to-orange-500 hover:from-pink-700 hover:to-orange-600 text-white justify-center text-base font-semibold disabled:opacity-50"
                    >
                      <SkipForward className="h-4 w-4 mr-1.5" />
                      전체 재생 ({searchResultSongs.length})
                    </Button>
                  </div>

                  <div className="flex items-center gap-2 text-base text-purple-200 pt-1">
                    <Search className="h-4 w-4" />
                    <span>검색 결과 ({searchResultSongs.length}곡)</span>
                  </div>

                  {renderSongList(
                    searchResultSongs,
                    handlePickFromSearch,
                    '검색 결과가 없습니다',
                    {
                      selectedIds: selectedSearchSongs,
                      onToggle: toggleSearchSongSelect,
                    },
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center justify-center text-center py-16 px-4">
                  <div className="text-5xl mb-3">{searchEmptyHint?.icon}</div>
                  <p className="text-base text-gray-200">{searchEmptyHint?.title}</p>
                  <p className="text-sm text-gray-400 mt-1">
                    ({searchEmptyHint?.desc})
                  </p>
                </div>
              )}
            </div>
          )}

          {/* --- 📥 다운로드 탭 --- */}
          {activeTab === 'downloads' && (
            <DownloadBoard downloads={downloads} loading={downloadsLoading} error={downloadsError} />
          )}

          {/* --- 📰 공지 탭 --- */}
          {activeTab === 'notices' && (
            <NoticePanel
              notices={notices}
              loading={noticesLoading}
              lastReadAt={noticeLastReadAt}
              onMarkAllRead={markAllNoticesRead}
              isAdmin={isAdminRoute && isAdmin}
            />
          )}
        </main>

        {/* ===== 미니 플레이어 + 하단 탭바 ===== */}
        <div className="fixed bottom-0 inset-x-0 z-40">
          <div className="max-w-md mx-auto">
            <nav className="relative grid grid-cols-4 bg-slate-900/95 backdrop-blur border-t border-purple-500/20 overflow-visible">
              {TABS.map((tab) => {
                const active = activeTab === tab.key;

                // 검색 탭: 중앙 돌출(FAB) 스타일
                // - 다른 탭과 동일한 flex/justify-center 구조를 사용해 라벨 위치를 자동 정렬한다.
                // - 원형 버튼은 아이콘 자리(h-6 w-6 placeholder)에 absolute로 띄우고
                //   bottom-0 기준으로 정렬해 라벨 위에는 침범하지 않고 위쪽으로만 살짝 돌출시킨다.
                if (tab.key === 'search') {
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 transition-colors ${
                        active ? 'text-teal-400' : 'text-gray-400 hover:text-gray-200'
                      }`}
                      aria-label={tab.label}
                      aria-current={active ? 'page' : undefined}
                    >
                      <span className="relative h-6 w-6 flex items-center justify-center">
                        <span
                          className={`absolute bottom-0 left-1/2 -translate-x-1/2 flex items-center justify-center w-12 h-12 rounded-full shadow-lg border-4 border-slate-900 transition-colors ${
                            active
                              ? 'bg-teal-400 text-white'
                              : 'bg-teal-500 text-white hover:bg-teal-400'
                          }`}
                        >
                          <Search className="h-7 w-7" strokeWidth={2.25} />
                        </span>
                      </span>
                      <span className="text-base font-medium">{tab.label}</span>
                    </button>
                  );
                }

                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      // 하단 탭은 화면 이동만. 현재 재생은 절대 중단/변경하지 않는다.
                      setActiveTab(tab.key);
                    }}
                    className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 transition-colors ${
                      active ? 'text-purple-400' : 'text-gray-400 hover:text-gray-200'
                    }`}
                    aria-label={tab.label}
                    aria-current={active ? 'page' : undefined}
                  >
                    {/* 다운로드 탭: 아이콘·라벨만 회색↔호박색 깜빡임(.animate-tab-glow). 보고 있는 중(활성)엔 끄고 활성색 유지. */}
                    <span className={`relative${tab.key === 'downloads' && !active ? ' animate-tab-glow' : ''}`}>
                      {tab.icon}
                      {tab.key === 'notices' && noticeUnreadCount > 0 && (
                        <span className="absolute -top-1 -right-1.5 min-w-[14px] h-[14px] px-1 rounded-full bg-red-500 text-[9px] font-bold text-white flex items-center justify-center border border-slate-900">
                          {noticeUnreadCount > 9 ? '9+' : noticeUnreadCount}
                        </span>
                      )}
                    </span>
                    <span className={`text-base font-medium${tab.key === 'downloads' && !active ? ' animate-tab-glow' : ''}`}>
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {isAdminRoute && (
        <Dialog open={showAdminDialog} onOpenChange={setShowAdminDialog}>
          <DialogContent className="bg-slate-800 border-slate-700 mx-4">
            <DialogHeader>
              <DialogTitle className="text-white">관리자 인증</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label htmlFor="admin-email" className="text-white">관리자 이메일</Label>
                <Input
                  id="admin-email"
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleAdminLogin()}
                  className="bg-slate-700 border-slate-600 text-white"
                  placeholder="이메일을 입력하세요"
                  disabled={isAdminAuthenticating}
                />
              </div>
              <div>
                <Label htmlFor="admin-password" className="text-white">비밀번호</Label>
                <Input
                  id="admin-password"
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleAdminLogin()}
                  className="bg-slate-700 border-slate-600 text-white"
                  placeholder="비밀번호를 입력하세요"
                  disabled={isAdminAuthenticating}
                />
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="remember-admin"
                  checked={rememberAdmin}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRememberAdmin(checked);
                    if (!checked) {
                      localStorage.removeItem('symusic-admin-email');
                    }
                  }}
                  className="rounded"
                  disabled={isAdminAuthenticating}
                />
                <Label htmlFor="remember-admin" className="text-sm text-gray-300">
                  이 기기에 이메일 저장
                </Label>
              </div>
              <div className="flex space-x-2">
                <Button
                  onClick={handleAdminLogin}
                  className="flex-1"
                  disabled={isAdminAuthenticating}
                >
                  {isAdminAuthenticating ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      확인 중...
                    </>
                  ) : (
                    '확인'
                  )}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setShowAdminDialog(false)}
                  className="flex-1"
                  disabled={isAdminAuthenticating}
                >
                  취소
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
        )}

        {isAdminRoute && (
        <Dialog open={showAdminManagementDialog} onOpenChange={setShowAdminManagementDialog}>
          <DialogContent className="bg-slate-800 border-slate-700 max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-white">곡 관리</DialogTitle>
            </DialogHeader>

            <Tabs value={activeAdminTab} onValueChange={setActiveAdminTab} className="w-full">
              <TabsList className="grid w-full grid-cols-2 bg-slate-700">
                <TabsTrigger value="add" className="text-white data-[state=active]:bg-purple-600">새 곡 추가</TabsTrigger>
                <TabsTrigger value="manage" className="text-white data-[state=active]:bg-purple-600">기존 곡 관리</TabsTrigger>
              </TabsList>

              <TabsContent value="add" className="space-y-4">
                <div>
                  <Label htmlFor="new-song-category" className="text-white">카테고리 *</Label>
                  <Select value={newSong.category} onValueChange={(value) => setNewSong({...newSong, category: value})}>
                    <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                      <SelectValue placeholder="카테고리 선택" />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-700 border-slate-600">
                      <SelectItem value="금철" className="text-white">금철</SelectItem>
                      <SelectItem value="주일" className="text-white">주일</SelectItem>
                      <SelectItem value="QT" className="text-white">QT</SelectItem>
                      <SelectItem value="기타" className="text-white">기타</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="new-song-title" className="text-white">곡 제목 *</Label>
                  <Input
                    id="new-song-title"
                    value={newSong.title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    className="bg-slate-700 border-slate-600 text-white"
                    placeholder="예: 그 손이 일하시네"
                  />
                </div>

                <div>
                  <Label htmlFor="new-song-subtitle" className="text-white">부제 (선택)</Label>
                  <Input
                    id="new-song-subtitle"
                    value={newSong.subtitle}
                    onChange={(e) => setNewSong({...newSong, subtitle: e.target.value})}
                    className="bg-slate-700 border-slate-600 text-white"
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newSongHasNote}
                      onChange={(e) => setNewSongHasNote(e.target.checked)}
                      className="w-4 h-4 accent-purple-600 cursor-pointer"
                    />
                    <span className="text-sm text-white">한 줄 설명 추가</span>
                  </label>
                  {newSongHasNote && (
                    <div>
                      <Label htmlFor="new-song-note" className="text-white">설명</Label>
                      <Input
                        id="new-song-note"
                        value={newSong.note}
                        onChange={(e) => setNewSong({...newSong, note: e.target.value})}
                        className="bg-slate-700 border-slate-600 text-white"
                      />
                    </div>
                  )}
                </div>

                <AudioExtPicker value={newSongExt} onChange={setNewSongExt} />

                <div>
                  <Label htmlFor="new-song-description" className="text-white">곡 설명</Label>
                  <Input
                    id="new-song-description"
                    value={newSong.description}
                    onChange={(e) => setNewSong({...newSong, description: e.target.value})}
                    className="bg-slate-700 border-slate-600 text-white"
                    placeholder="예: 역대하24:17-27"
                  />
                </div>

                <div>
                  <Label htmlFor="new-song-youtube" className="text-white">말씀 유튜브 링크</Label>
                  <Input
                    id="new-song-youtube"
                    value={newSong.youtubeUrl}
                    onChange={(e) => setNewSong({...newSong, youtubeUrl: e.target.value})}
                    className="bg-slate-700 border-slate-600 text-white"
                    placeholder="https://youtube.com/watch?v=..."
                  />
                </div>

                <div>
                  <Label htmlFor="new-song-lyrics" className="text-white">가사</Label>
                  <Textarea
                    id="new-song-lyrics"
                    value={newSong.lyrics}
                    onChange={(e) => setNewSong({...newSong, lyrics: e.target.value})}
                    className="bg-slate-700 border-slate-600 text-white"
                    placeholder="가사를 입력하세요"
                    rows={6}
                  />
                </div>

                <CatechismMatcher
                  title={newSong.title}
                  lyrics={newSong.lyrics}
                  value={newSong.catechismRefs}
                  onChange={(next) => setNewSong({ ...newSong, catechismRefs: next })}
                />

                <div className="flex space-x-2">
                  <Button
                    onClick={handleAddSong}
                    className="flex-1 bg-gradient-to-r from-purple-500 to-pink-500"
                    disabled={isAddingSong || !newSong.title || !newSong.category}
                  >
                    {isAddingSong ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        저장 중...
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4 mr-2" />
                        저장
                      </>
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setNewSong({ title: '', subtitle: '', note: '', category: '', description: '', youtubeUrl: '', lyrics: '', catechismRefs: [] });
                      setNewSongHasNote(false);
                    }}
                    className="flex-1"
                    disabled={isAddingSong}
                  >
                    <X className="h-4 w-4 mr-2" />
                    초기화
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="manage" className="space-y-4">
                {editingSong ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-semibold text-white">곡 수정</h3>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingSong(null);
                          setEditSongData({ title: '', subtitle: '', note: '', category: '', description: '', youtubeUrl: '', lyrics: '', catechismRefs: [] });
                        }}
                        className="text-gray-400 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>

                    <div>
                      <Label htmlFor="edit-song-category" className="text-white">카테고리 *</Label>
                      <Select value={editSongData.category} onValueChange={(value) => setEditSongData({...editSongData, category: value})}>
                        <SelectTrigger className="bg-slate-700 border-slate-600 text-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-slate-700 border-slate-600">
                          <SelectItem value="금철" className="text-white">금철</SelectItem>
                          <SelectItem value="주일" className="text-white">주일</SelectItem>
                          <SelectItem value="QT" className="text-white">QT</SelectItem>
                          <SelectItem value="기타" className="text-white">기타</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="edit-song-title" className="text-white">곡 제목 *</Label>
                      <Input
                        id="edit-song-title"
                        value={editSongData.title}
                        onChange={(e) => setEditSongData({...editSongData, title: e.target.value})}
                        className="bg-slate-700 border-slate-600 text-white"
                      />
                    </div>

                    <div>
                      <Label htmlFor="edit-song-subtitle" className="text-white">부제 (선택)</Label>
                      <Input
                        id="edit-song-subtitle"
                        value={editSongData.subtitle}
                        onChange={(e) => setEditSongData({...editSongData, subtitle: e.target.value})}
                        className="bg-slate-700 border-slate-600 text-white"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editSongHasNote}
                          onChange={(e) => setEditSongHasNote(e.target.checked)}
                          className="w-4 h-4 accent-purple-600 cursor-pointer"
                        />
                        <span className="text-sm text-white">한 줄 설명 추가</span>
                      </label>
                      {editSongHasNote && (
                        <div>
                          <Label htmlFor="edit-song-note" className="text-white">설명</Label>
                          <Input
                            id="edit-song-note"
                            value={editSongData.note}
                            onChange={(e) => setEditSongData({...editSongData, note: e.target.value})}
                            className="bg-slate-700 border-slate-600 text-white"
                          />
                        </div>
                      )}
                    </div>

                    <AudioExtPicker value={editSongExt} onChange={setEditSongExt} />

                    <div>
                      <Label htmlFor="edit-song-description" className="text-white">곡 설명</Label>
                      <Input
                        id="edit-song-description"
                        value={editSongData.description}
                        onChange={(e) => setEditSongData({...editSongData, description: e.target.value})}
                        className="bg-slate-700 border-slate-600 text-white"
                      />
                    </div>

                    <div>
                      <Label htmlFor="edit-song-youtube" className="text-white">말씀 유튜브 링크</Label>
                      <Input
                        id="edit-song-youtube"
                        value={editSongData.youtubeUrl}
                        onChange={(e) => setEditSongData({...editSongData, youtubeUrl: e.target.value})}
                        className="bg-slate-700 border-slate-600 text-white"
                      />
                    </div>

                    <div>
                      <Label htmlFor="edit-song-lyrics" className="text-white">가사</Label>
                      <Textarea
                        id="edit-song-lyrics"
                        value={editSongData.lyrics}
                        onChange={(e) => setEditSongData({...editSongData, lyrics: e.target.value})}
                        className="bg-slate-700 border-slate-600 text-white"
                        rows={6}
                      />
                    </div>

                    <CatechismMatcher
                      title={editSongData.title}
                      lyrics={editSongData.lyrics}
                      value={editSongData.catechismRefs}
                      onChange={(next) => setEditSongData({ ...editSongData, catechismRefs: next })}
                    />

                    <div className="flex space-x-2">
                      <Button
                        onClick={handleUpdateSong}
                        className="flex-1 bg-gradient-to-r from-green-500 to-green-600"
                      >
                        <Save className="h-4 w-4 mr-2" />
                        수정 완료
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setEditingSong(null);
                          setEditSongData({ title: '', subtitle: '', note: '', category: '', description: '', youtubeUrl: '', lyrics: '', catechismRefs: [] });
                        }}
                        className="flex-1"
                      >
                        취소
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="rounded-lg border border-slate-600 bg-slate-700/40 p-3 space-y-2">
                      <Button
                        onClick={handleBatchGenerateTags}
                        disabled={isBatchTagging}
                        className="w-full bg-gradient-to-r from-amber-500 to-orange-500"
                      >
                        {isBatchTagging ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            태그 생성 중...
                          </>
                        ) : (
                          '🏷️ 전체 곡 태그 일괄 생성'
                        )}
                      </Button>
                      <p className="text-xs text-gray-400">
                        tags가 없고 가사가 있는 곡만 순차 처리합니다 (곡 사이 0.5초 대기).
                      </p>
                    </div>
                    <h3 className="text-lg font-semibold text-white mb-4 pt-2">기존 곡 목록</h3>
                    {allSongs.length === 0 ? (
                      <p className="text-gray-400 text-center py-4">곡이 없습니다.</p>
                    ) : (
                      <div className="max-h-96 overflow-y-auto space-y-2">
                        {allSongs.map((song) => {
                          const isInactive = song.active === false;
                          return (
                            <div
                              key={song.id}
                              className={`p-3 bg-slate-700/50 rounded-lg flex items-center justify-between ${
                                isInactive ? 'opacity-60' : ''
                              }`}
                            >
                              <div className="flex-1 min-w-0">
                                <h4 className="font-medium text-white truncate">
                                  {song.title}
                                  {isInactive && (
                                    <span className="ml-2 align-middle text-[10px] px-1.5 py-0.5 rounded bg-gray-600 text-gray-200">
                                      비활성
                                    </span>
                                  )}
                                </h4>
                                <p className="text-xs text-gray-400">{song.category}</p>
                              </div>

                              <div className="flex items-center space-x-1 flex-shrink-0 ml-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => void handleToggleSongActive(song)}
                                  aria-label={isInactive ? '활성화' : '비활성화'}
                                  title={isInactive ? '활성화' : '비활성화'}
                                  className={`p-1 ${
                                    isInactive
                                      ? 'text-green-400 hover:text-green-300'
                                      : 'text-gray-400 hover:text-gray-200'
                                  }`}
                                >
                                  {isInactive ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => startEditingSong(song)}
                                  className="text-blue-400 hover:text-blue-300 p-1"
                                >
                                  <Edit className="h-3 w-3" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    if (confirm(`정말로 "${song.title}" 곡을 삭제하시겠습니까?`)) {
                                      handleDeleteSong(song.id);
                                    }
                                  }}
                                  className="text-red-400 hover:text-red-300 p-1"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </DialogContent>
        </Dialog>
        )}

        <audio
          ref={audioRef}
          crossOrigin="anonymous"
          preload="metadata"
        />
      </div>

      <AboutModal open={isAboutOpen} onOpenChange={setIsAboutOpen} songs={songs} />

      {isAdminRoute && (
        <AnalyticsDialog
          open={isAnalyticsOpen}
          onOpenChange={setIsAnalyticsOpen}
          songs={allSongs}
        />
      )}

      {isAdminRoute && (
        <PlaylistManagerDialog
          open={showPlaylistDialog}
          onOpenChange={setShowPlaylistDialog}
          isAdmin={isAdmin}
          songs={allSongs}
        />
      )}

      {isAdminRoute && (
        <BannerManagerDialog open={showBannerDialog} onOpenChange={setShowBannerDialog} isAdmin={isAdmin} />
      )}

      {isAdminRoute && (
        <DownloadManagerDialog
          open={showDownloadDialog}
          onOpenChange={setShowDownloadDialog}
          isAdmin={isAdmin}
          downloads={downloads}
        />
      )}

      {isAdminRoute && (
        <SermonRecorderDialog open={showRecorderDialog} onOpenChange={setShowRecorderDialog} isAdmin={isAdmin} />
      )}

      {isGitaOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900">
          <button
            type="button"
            onClick={() => setIsGitaOpen(false)}
            aria-label="카포·조옮김 닫기"
            title="닫기"
            className="absolute top-3 right-3 z-10 w-10 h-10 rounded-full bg-slate-800/90 hover:bg-slate-700 text-white flex items-center justify-center shadow-lg border border-purple-500/30"
          >
            <X className="w-5 h-5" />
          </button>
          <iframe
            src="/gita.html"
            title="카포·조옮김"
            className="w-full h-full border-0"
          />
        </div>
      )}

      {isMetronomeOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900">
          <button
            type="button"
            onClick={() => setIsMetronomeOpen(false)}
            aria-label="메트로놈 닫기"
            title="닫기"
            className="absolute top-3 right-3 z-10 w-10 h-10 rounded-full bg-slate-800/90 hover:bg-slate-700 text-white flex items-center justify-center shadow-lg border border-purple-500/30"
          >
            <X className="w-5 h-5" />
          </button>
          <iframe
            src="/metronome.html"
            title="메트로놈"
            className="w-full h-full border-0"
          />
        </div>
      )}

      {/* 신앙고백문답: 오버레이로 표시 (음악 계속 재생 — MusicPlayer 언마운트 안 됨) */}
      {isConfessionOpen && (
        <div className="fixed inset-0 z-[100] overflow-y-auto">
          <ConfessionPage onClose={() => setIsConfessionOpen(false)} />
        </div>
      )}

      {/* 교회를 섬기는분: 동일하게 오버레이로 표시 */}
      {isMinistersOpen && (
        <div className="fixed inset-0 z-[100] overflow-y-auto">
          <MinistersPage onClose={() => setIsMinistersOpen(false)} />
        </div>
      )}

      {/* 말씀:ON: 동일하게 오버레이로 표시 */}
      {isBibleOnOpen && (
        <div className="fixed inset-0 z-[100] w-full max-w-full overflow-x-hidden overflow-y-auto overscroll-y-contain" style={{ touchAction: 'pan-y' }}>
          <BibleOnPage onClose={() => setIsBibleOnOpen(false)} />
        </div>
      )}

      {/* 사랑방(말씀나눔지 텍스트 3탭): 동일하게 오버레이로 표시 */}
      {isSarangbangOpen && (
        <div className="fixed inset-0 z-[100] w-full max-w-full overflow-x-hidden overflow-y-auto overscroll-y-contain" style={{ touchAction: 'pan-y' }}>
          <SarangbangPage onClose={() => setIsSarangbangOpen(false)} isAdmin={isAdminRoute && isAdmin} />
        </div>
      )}

      {/* daylong 모임 회비 관리: 동일하게 오버레이로 표시. 관리자 여부는 사랑방과 같이 /0691 + 로그인일 때만 전달 */}
      {isDaylongOpen && (
        <div className="fixed inset-0 z-[100] w-full max-w-full overflow-x-hidden overflow-y-auto overscroll-y-contain" style={{ touchAction: 'pan-y' }}>
          <DaylongPage onClose={() => setIsDaylongOpen(false)} isAdmin={isAdminRoute && isAdmin} />
        </div>
      )}

      {/* 성경암송: 동일하게 오버레이로 표시 */}
      {isMemoryOpen && (
        <div className="fixed inset-0 z-[100] overflow-y-auto">
          <MemoryPage onClose={() => setIsMemoryOpen(false)} />
        </div>
      )}

      {/* 성경말씀(전체 성경 뷰어): 동일하게 오버레이로 표시 */}
      {isBibleReaderOpen && (
        <div className="fixed inset-0 z-[100] overflow-y-auto">
          <BibleReader onClose={() => setIsBibleReaderOpen(false)} />
        </div>
      )}

    </div>
  );
}
