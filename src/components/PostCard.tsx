import React, { useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  Lock,
  MapPin,
  MessageCircle,
  Play,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { Post, UserProfile } from '../types';
import { formatCount, formatRelativeTime } from '../utils/format';
import { Avatar } from './Avatar';
import { RichCaption } from './RichCaption';

interface PostCardProps {
  post: Post;
  authorProfile?: UserProfile;
  onOpenComments: (post: Post) => void;
  onOpenProfile: (uid: string, username: string) => void;
  onHashtagClick: (tag: string) => void;
  onDeletePost?: (post: Post) => void;
  onSharePost?: (post: Post) => void;
  onReportPost?: (post: Post) => void;
}

export function PostCard({
  post,
  authorProfile,
  onOpenComments,
  onOpenProfile,
  onHashtagClick,
  onDeletePost,
  onSharePost,
  onReportPost,
}: PostCardProps) {
  const {
    firebaseUser,
    followingIds,
    pendingFollowIds,
    likedPostIds,
    savedPostIds,
    toggleFollow,
    toggleLikePost,
    toggleSavePost,
  } = useAuth();

  const [slideIndex, setSlideIndex] = useState(0);
  const [imgErrors, setImgErrors] = useState<Record<number, boolean>>({});
  const [muted, setMuted] = useState(true);
  const [copiedShare, setCopiedShare] = useState(false);

  const isOwnPost = firebaseUser?.uid === post.authorId;
  const isLiked = likedPostIds.has(post.id);
  const isSaved = savedPostIds.has(post.id);
  const isFollowing = followingIds.has(post.authorId);
  const isPending = pendingFollowIds.has(post.authorId);

  const totalSlides = post.media.length;
  const currentMedia = post.media[Math.min(slideIndex, Math.max(0, totalSlides - 1))];

  const targetAuthor: UserProfile = authorProfile || {
    uid: post.authorId,
    username: post.authorUsername,
    displayName: post.authorDisplayName,
    bio: '',
    avatarUrl: post.authorAvatarUrl,
    links: [],
    isPrivate: post.visibility === 'followers',
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    isSample: post.isSample,
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#post=${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${post.authorDisplayName} on Loop`,
          text: post.caption.slice(0, 120),
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
      onSharePost?.(post);
    } catch {
      // user cancelled native share
    }
  };

  const handleTouchKeySlide = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' && slideIndex < totalSlides - 1) {
      setSlideIndex((i) => i + 1);
    } else if (e.key === 'ArrowLeft' && slideIndex > 0) {
      setSlideIndex((i) => i - 1);
    }
  };

  return (
    <article className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden transition-colors">
      {/* Author Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenProfile(post.authorId, post.authorUsername)}
            aria-label={`View ${post.authorDisplayName}'s profile`}
            className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-[#E8452E]"
          >
            <Avatar src={post.authorAvatarUrl} name={post.authorDisplayName} size="md" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => onOpenProfile(post.authorId, post.authorUsername)}
                className="font-semibold text-sm text-zinc-950 dark:text-zinc-50 hover:underline truncate"
              >
                {post.authorDisplayName}
              </button>
              {post.visibility === 'followers' && (
                <Lock className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-label="Followers only" />
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 truncate">
              <span className="truncate">@{post.authorUsername}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">{formatRelativeTime(post.createdAt)}</span>
              {post.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 truncate">
                    <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{post.location}</span>
                  </span>
                </>
              )}
              {post.isSample && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0">Sample</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isOwnPost && (
            <button
              type="button"
              onClick={() => toggleFollow(targetAuthor)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isFollowing
                  ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  : isPending
                  ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-500'
                  : 'bg-[#E8452E] dark:bg-[#FF5A43] text-white hover:opacity-95'
              }`}
            >
              {isFollowing ? 'Following' : isPending ? 'Requested' : 'Follow'}
            </button>
          )}
          {!isOwnPost && onReportPost && (
            <button
              type="button"
              onClick={() => onReportPost(post)}
              aria-label="Report post"
              title="Report post"
              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:text-[#E8452E] hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}
          {isOwnPost && onDeletePost && (
            <button
              type="button"
              onClick={() => onDeletePost(post)}
              aria-label="Delete post"
              title="Delete post"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Media Carousel (up to 10 images/videos) */}
      {currentMedia && (
        <div
          tabIndex={0}
          onKeyDown={handleTouchKeySlide}
          aria-label={`Post media carousel, slide ${slideIndex + 1} of ${totalSlides}`}
          className="relative bg-zinc-100 dark:bg-zinc-900 aspect-[4/3] w-full overflow-hidden focus-visible:outline-2 focus-visible:outline-[#E8452E]"
        >
          {currentMedia.type === 'video' ? (
            <div className="relative w-full h-full bg-black flex items-center justify-center">
              <video
                src={currentMedia.url}
                muted={muted}
                loop
                playsInline
                controls
                className="w-full h-full object-contain"
              />
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Unmute video' : 'Mute video'}
                className="absolute top-3 left-3 min-w-[38px] min-h-[38px] rounded-full bg-black/60 text-white inline-flex items-center justify-center backdrop-blur-sm"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          ) : imgErrors[slideIndex] ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-200 to-zinc-300 dark:from-zinc-800 dark:to-zinc-900 p-6 text-center">
              <Play className="w-8 h-8 text-zinc-400" />
              <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300 max-w-xs">
                {currentMedia.alt || 'Media preview unavailable'}
              </p>
            </div>
          ) : (
            <img
              src={currentMedia.url}
              alt={currentMedia.alt || `Slide ${slideIndex + 1} by ${post.authorDisplayName}`}
              referrerPolicy="no-referrer"
              onError={() => setImgErrors((prev) => ({ ...prev, [slideIndex]: true }))}
              className="w-full h-full object-cover"
            />
          )}

          {totalSlides > 1 && (
            <>
              <div className="absolute top-3 right-3 rounded-lg bg-black/65 backdrop-blur-sm text-white text-[11px] font-mono-nums px-2 py-1">
                {slideIndex + 1} / {totalSlides}
              </div>

              {slideIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                  aria-label="Previous slide"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-full bg-black/55 text-white inline-flex items-center justify-center hover:bg-black/75 transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {slideIndex < totalSlides - 1 && (
                <button
                  type="button"
                  onClick={() => setSlideIndex((i) => Math.min(totalSlides - 1, i + 1))}
                  aria-label="Next slide"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-full bg-black/55 text-white inline-flex items-center justify-center hover:bg-black/75 transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}

              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-sm">
                {post.media.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Go to slide ${idx + 1}`}
                    onClick={() => setSlideIndex(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === slideIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/50'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Action Bar + Caption */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => toggleLikePost(post)}
              aria-label={isLiked ? 'Unlike post' : 'Like post'}
              aria-pressed={isLiked}
              className={`min-h-[44px] px-2.5 inline-flex items-center gap-1.5 rounded-xl text-sm transition-colors ${
                isLiked
                  ? 'text-[#E8452E] dark:text-[#FF5A43] font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
              }`}
            >
              <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
              <span className="font-mono-nums text-xs">{formatCount(post.likesCount)}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenComments(post)}
              aria-label="Open comments"
              className="min-h-[44px] px-2.5 inline-flex items-center gap-1.5 rounded-xl text-sm text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors"
            >
              <MessageCircle className="w-5 h-5" />
              <span className="font-mono-nums text-xs">{formatCount(post.commentsCount)}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label="Share post"
              className="min-h-[44px] px-2.5 inline-flex items-center gap-1.5 rounded-xl text-sm text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors"
            >
              <Share2 className="w-5 h-5" />
              <span className="font-mono-nums text-xs">
                {copiedShare ? 'Copied' : formatCount(post.sharesCount)}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => toggleSavePost(post)}
            aria-label={isSaved ? 'Remove bookmark' : 'Save post'}
            aria-pressed={isSaved}
            className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl transition-colors ${
              isSaved
                ? 'text-[#E8452E] dark:text-[#FF5A43]'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
            }`}
          >
            <Bookmark className={`w-5 h-5 ${isSaved ? 'fill-current' : ''}`} />
          </button>
        </div>

        {post.caption && (
          <div className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
            <button
              type="button"
              onClick={() => onOpenProfile(post.authorId, post.authorUsername)}
              className="font-semibold text-zinc-950 dark:text-zinc-50 mr-1.5 hover:underline"
            >
              @{post.authorUsername}
            </button>
            <RichCaption
              text={post.caption}
              onHashtagClick={onHashtagClick}
              onMentionClick={(uname) => onOpenProfile('', uname)}
            />
          </div>
        )}
      </div>
    </article>
  );
}
