import type { Timestamp } from 'firebase/firestore';

export type NavTab =
  | 'home'
  | 'explore'
  | 'create'
  | 'shorts'
  | 'videos'
  | 'live'
  | 'messages'
  | 'profile'
  | 'settings';

export type FeedTab = 'following' | 'forYou';

export type ThemeMode = 'light' | 'dark';

export type CreateMode = 'post' | 'story' | 'short' | 'video';

export interface MediaItem {
  url: string;
  type: 'image' | 'video';
  alt?: string;
  aspectRatio?: '4:3' | '1:1' | '4:5' | '16:9';
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  links: string[];
  isPrivate: boolean;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  createdAt: Timestamp | number;
  updatedAt: Timestamp | number;
  isSample?: boolean;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  updatedAt: Timestamp | number;
}

export interface CloseFriend {
  ownerId: string;
  friendId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  createdAt: Timestamp | number;
}

export interface Highlight {
  id: string;
  ownerId: string;
  title: string;
  coverUrl: string;
  storyIds: string[];
  createdAt: Timestamp | number;
  updatedAt: Timestamp | number;
  isSample?: boolean;
}

export interface FollowRecord {
  id: string;
  followerId: string;
  followingId: string;
  status: 'pending' | 'accepted';
  createdAt: Timestamp | number;
  updatedAt: Timestamp | number;
}

export interface Post {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  caption: string;
  media: MediaItem[];
  hashtags: string[];
  mentions: string[];
  location: string;
  visibility: 'public' | 'followers';
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  savesCount: number;
  createdAt: Timestamp | number;
  updatedAt: Timestamp | number;
  isSample?: boolean;
}

export interface PostComment {
  id: string;
  targetId: string;
  targetType: 'post' | 'short' | 'video';
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  text: string;
  parentCommentId: string;
  replyToUsername: string;
  createdAt: Timestamp | number;
  isSample?: boolean;
}

export interface Story {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  audience: 'public' | 'followers' | 'close_friends';
  textOverlay: string;
  sticker: string;
  pollQuestion: string;
  pollOptionA: string;
  pollOptionB: string;
  pollVotesA: number;
  pollVotesB: number;
  viewsCount: number;
  expiresAt: Timestamp | number;
  createdAt: Timestamp | number;
  isSample?: boolean;
}

export interface StoryView {
  viewerId: string;
  viewerUsername: string;
  viewerDisplayName: string;
  viewerAvatarUrl: string;
  viewedAt: Timestamp | number;
}

export interface VideoItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  format: 'short' | 'long';
  title: string;
  caption: string;
  videoUrl: string;
  thumbnailUrl: string;
  durationSec: number;
  hashtags: string[];
  visibility: 'public' | 'followers';
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  createdAt: Timestamp | number;
  updatedAt: Timestamp | number;
  isSample?: boolean;
  /** Optional fallback photo for self-contained sample reels */
  samplePosterUrl?: string;
}

export interface Playlist {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  videoIds: string[];
  coverUrl: string;
  isPublic: boolean;
  createdAt: Timestamp | number;
  updatedAt: Timestamp | number;
  isSample?: boolean;
}

export interface WatchLaterItem {
  videoId: string;
  userId: string;
  createdAt: Timestamp | number;
}

export interface Chat {
  id: string;
  createdBy: string;
  isGroup: boolean;
  title: string;
  participantIds: string[];
  lastMessageText: string;
  lastSenderId: string;
  updatedAt: Timestamp | number;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarUrl: string;
  text: string;
  mediaUrl: string;
  mediaType: 'none' | 'image' | 'video';
  readBy: string[];
  createdAt: Timestamp | number;
}

export type NotificationType =
  | 'like'
  | 'comment'
  | 'follow'
  | 'follow_request'
  | 'mention'
  | 'message';

export interface AppNotification {
  id: string;
  recipientId: string;
  actorId: string;
  actorUsername: string;
  actorDisplayName: string;
  actorAvatarUrl: string;
  type: NotificationType;
  targetId: string;
  message: string;
  read: boolean;
  createdAt: Timestamp | number;
}

export interface SafetyRelation {
  ownerId: string;
  targetId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  createdAt: Timestamp | number;
}

export interface SafetySettings {
  ownerId: string;
  filteredKeywords: string[];
  hideFilteredComments: boolean;
  updatedAt: Timestamp | number;
}

export interface SafetyReport {
  id: string;
  reporterId: string;
  targetType: 'post' | 'comment' | 'user' | 'video' | 'story';
  targetId: string;
  targetLabel: string;
  reason: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt: Timestamp | number;
}

export type LiveSessionCategory =
  | 'All'
  | 'Art & Design'
  | 'Music & Synth'
  | 'Film & Photo'
  | 'Q&A';

export interface LiveChatMessage {
  id: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  text: string;
  isHost?: boolean;
  isQuestion?: boolean;
  createdAt: number;
}

export interface LivePoll {
  id: string;
  question: string;
  optionA: string;
  optionB: string;
  votesA: number;
  votesB: number;
  userVote?: 'A' | 'B';
}

export interface LiveSession {
  id: string;
  hostId: string;
  hostUsername: string;
  hostDisplayName: string;
  hostAvatarUrl: string;
  title: string;
  category: Exclude<LiveSessionCategory, 'All'>;
  thumbnailUrl: string;
  viewersCount: number;
  peakViewers?: number;
  durationSec?: number;
  startedAt: number;
  isLive: boolean;
  isSample?: boolean;
  tags: string[];
  initialPoll?: LivePoll;
}
