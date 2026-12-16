import { useEffect, useState } from 'react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { Check, Plus, Search, Star, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SAMPLE_USERS } from '../data/sampleData';
import { db } from '../firebase';
import type { UserProfile } from '../types';
import { Avatar } from './Avatar';

interface CloseFriendsModalProps {
  open: boolean;
  onClose: () => void;
}

export function CloseFriendsModal({ open, onClose }: CloseFriendsModalProps) {
  const { firebaseUser, closeFriends, closeFriendIds, addCloseFriend, removeCloseFriend } =
    useAuth();
  const [search, setSearch] = useState('');
  const [directory, setDirectory] = useState<UserProfile[]>([]);

  useEffect(() => {
    if (!open || !firebaseUser) return;
    let cancelled = false;
    getDocs(query(collection(db, 'users'), limit(30)))
      .then((snap) => {
        if (cancelled) return;
        const rows: UserProfile[] = [];
        snap.forEach((d) => {
          const u = d.data() as UserProfile;
          if (u.uid !== firebaseUser.uid) rows.push(u);
        });
        setDirectory([...rows, ...SAMPLE_USERS]);
      })
      .catch(() => {
        if (!cancelled) setDirectory(SAMPLE_USERS);
      });
    return () => {
      cancelled = true;
    };
  }, [open, firebaseUser]);

  if (!open) return null;

  const q = search.trim().toLowerCase();
  const filtered = q
    ? directory.filter(
        (u) =>
          u.username.toLowerCase().includes(q) ||
          u.displayName.toLowerCase().includes(q)
      )
    : directory;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-friends-title"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] flex flex-col max-h-[85vh] shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center">
              <Star className="w-4 h-4 fill-current" />
            </span>
            <div>
              <h2 id="close-friends-title" className="font-display text-base font-bold">
                Close Friends
              </h2>
              <p className="text-[11px] text-zinc-500">
                {closeFriends.length} {closeFriends.length === 1 ? 'person' : 'people'} selected
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close close friends"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-zinc-100 dark:border-zinc-800">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search people to add..."
              aria-label="Search Close Friends"
              className="w-full min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
          {filtered.map((user) => {
            const added = closeFriendIds.has(user.uid);
            return (
              <div key={user.uid} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={user.avatarUrl} name={user.displayName} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{user.displayName}</p>
                    <p className="text-xs text-zinc-500 truncate">@{user.username}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => (added ? removeCloseFriend(user.uid) : addCloseFriend(user))}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                    added
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {added ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Added
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" /> Add
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
