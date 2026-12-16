import { useMemo } from 'react';
import { Plus, Star } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { Story } from '../types';
import { toMillis } from '../utils/format';
import { Avatar } from './Avatar';

export interface StoryGroup {
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  stories: Story[];
  hasCloseFriends: boolean;
}

interface StoriesBarProps {
  stories: Story[];
  viewedStoryIds: Set<string>;
  onOpenGroup: (groupIndex: number, groups: StoryGroup[]) => void;
  onCreateStory: () => void;
}

export function StoriesBar({
  stories,
  viewedStoryIds,
  onOpenGroup,
  onCreateStory,
}: StoriesBarProps) {
  const { profile } = useAuth();

  const groups = useMemo(() => {
    const nowMs = Date.now();
    const map = new Map<string, StoryGroup>();
    const active = stories
      .filter((s) => toMillis(s.expiresAt) > nowMs)
      .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));

    for (const s of active) {
      const existing = map.get(s.authorId);
      if (existing) {
        existing.stories.push(s);
        if (s.audience === 'close_friends') existing.hasCloseFriends = true;
      } else {
        map.set(s.authorId, {
          authorId: s.authorId,
          authorUsername: s.authorUsername,
          authorDisplayName: s.authorDisplayName,
          authorAvatarUrl: s.authorAvatarUrl,
          stories: [s],
          hasCloseFriends: s.audience === 'close_friends',
        });
      }
    }

    const list = Array.from(map.values());
    // Put current user's story group first if present
    if (profile) {
      list.sort((a, b) => {
        if (a.authorId === profile.uid) return -1;
        if (b.authorId === profile.uid) return 1;
        return 0;
      });
    }
    return list;
  }, [stories, profile]);

  const myGroupIdx = profile ? groups.findIndex((g) => g.authorId === profile.uid) : -1;
  const otherGroups = groups.filter((g) => g.authorId !== profile?.uid);

  return (
    <section
      aria-label="Active 24-hour stories"
      className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] px-3 py-3"
    >
      <div className="flex items-start gap-3 overflow-x-auto no-scrollbar">
        {/* Your Story / Add Story */}
        <div className="flex flex-col items-center gap-1.5 shrink-0 w-[68px]">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (myGroupIdx >= 0) {
                  onOpenGroup(myGroupIdx, groups);
                } else {
                  onCreateStory();
                }
              }}
              aria-label={myGroupIdx >= 0 ? 'View your story' : 'Add your story'}
              className={`w-14 h-14 rounded-full p-[2.5px] transition-transform active:scale-95 ${
                myGroupIdx >= 0
                  ? 'bg-gradient-to-tr from-[#E8452E] to-[#FF8A43]'
                  : 'border-2 border-dashed border-zinc-300 dark:border-zinc-700'
              }`}
            >
              <div className="w-full h-full rounded-full bg-white dark:bg-[#141417] p-[2px] flex items-center justify-center">
                <Avatar
                  src={profile?.avatarUrl}
                  name={profile?.displayName || 'You'}
                  size="md"
                  className="!w-full !h-full"
                />
              </div>
            </button>
            <button
              type="button"
              onClick={onCreateStory}
              aria-label="Create new story"
              title="Create new story"
              className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#E8452E] dark:bg-[#FF5A43] text-white border-2 border-white dark:border-[#141417] inline-flex items-center justify-center shadow-sm hover:scale-105 transition-transform"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-full">
            Your story
          </span>
        </div>

        {/* Creator Stories */}
        {otherGroups.map((group) => {
          const globalIdx = groups.findIndex((g) => g.authorId === group.authorId);
          const allViewed = group.stories.every((s) => viewedStoryIds.has(s.id));
          const ringClass = allViewed
            ? 'bg-zinc-300 dark:bg-zinc-700'
            : group.hasCloseFriends
            ? 'bg-emerald-500'
            : 'bg-gradient-to-tr from-[#E8452E] to-[#FF8A43]';

          return (
            <div key={group.authorId} className="flex flex-col items-center gap-1.5 shrink-0 w-[68px]">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => onOpenGroup(globalIdx, groups)}
                  aria-label={`View ${group.authorDisplayName}'s story`}
                  className={`w-14 h-14 rounded-full p-[2.5px] transition-transform active:scale-95 ${ringClass}`}
                >
                  <div className="w-full h-full rounded-full bg-white dark:bg-[#141417] p-[2px]">
                    <Avatar
                      src={group.authorAvatarUrl}
                      name={group.authorDisplayName}
                      size="md"
                      className="!w-full !h-full"
                    />
                  </div>
                </button>
                {group.hasCloseFriends && (
                  <span
                    title="Close Friends story"
                    className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-emerald-500 text-white border-2 border-white dark:border-[#141417] inline-flex items-center justify-center"
                  >
                    <Star className="w-2.5 h-2.5 fill-current" />
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-full">
                @{group.authorUsername}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
