import type { IconType } from '@astryxdesign/core/Icon';
import { BugAntIcon, ChatBubbleLeftRightIcon, ClipboardDocumentCheckIcon, ShareIcon } from '@heroicons/react/24/outline';
import {
  BugAntIcon as BugAntSolidIcon,
  ChatBubbleLeftRightIcon as ChatBubbleLeftRightSolidIcon,
  ClipboardDocumentCheckIcon as ClipboardDocumentCheckSolidIcon,
  ShareIcon as ShareSolidIcon,
} from '@heroicons/react/24/solid';

export const ROUTES = {
  chat: '/chat',
  debug: '/debug',
  eval: '/eval',
  graph: '/graph',
} as const;

export type RoutePath = (typeof ROUTES)[keyof typeof ROUTES];

export type NavItem = {
  path: RoutePath;
  label: string;
  description: string;
  icon: IconType;
  selectedIcon: IconType;
  isReady: boolean;
};

export const NAV_ITEMS: readonly NavItem[] = [
  {
    path: ROUTES.chat,
    label: '상담 화면',
    description: '고객에게 보이는 질문과 답변',
    icon: ChatBubbleLeftRightIcon,
    selectedIcon: ChatBubbleLeftRightSolidIcon,
    isReady: true,
  },
  {
    path: ROUTES.debug,
    label: '디버깅 화면',
    description: '요청 조립 기록과 인용 검사',
    icon: BugAntIcon,
    selectedIcon: BugAntSolidIcon,
    isReady: true,
  },
  {
    path: ROUTES.eval,
    label: '평가 화면',
    description: '평가셋으로 검색 설정별 결과 비교',
    icon: ClipboardDocumentCheckIcon,
    selectedIcon: ClipboardDocumentCheckSolidIcon,
    isReady: true,
  },
  {
    path: ROUTES.graph,
    label: '그래프 화면',
    description: '개념·링크·출처 그래프',
    icon: ShareIcon,
    selectedIcon: ShareSolidIcon,
    isReady: true,
  },
];
