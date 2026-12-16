import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { CornerDownRight, Flag, Loader2, Send, ShieldAlert, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SAMPLE_COMMENTS } from '../data/sampleData';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Post, PostComment, VideoItem } from '../types';
import { extractMentions, formatRelativeTime } from '../utils/format';
import { Avatar } from './Avatar';
import { RichCaption } from './RichCaption';

export type CommentTarget =
  | { kind: 'post'; item: Post }
  | { kind: 'short'; item: VideoItem }
  | { kind: 'video'; item: VideoItem };

interface CommentsModalProps {
  target: CommentTarget | null;
  onClose: () => void;
  onCommentCountDelta: (targetId: string, kind: 'post' | 'short' | 'video', delta: number) => void;
  onUserClick: (uid: string, username: string) => void;
}

export function CommentsModal({
  target,
  onClose,
  onCommentCountDelta,
  onUserClick,
}: CommentsModalProps) {
  const {
    firebaseUser,
    profile,
    blockedIds,
    mutedIds,
    safetySettings,
    sendNotification,
    submitReport,
    openAuthModal,
  } = useAuth();
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showFiltered, setShowFiltered] = useState(false);
  const [reportedCommentIds, setReportedCommentIds] = useState<Set<string>>(new Set());

  const item = target?.item ?? null;
  const kind = target?.kind ?? 'post';
  const parentCollection = kind === 'post' ? 'posts' : 'videos';

  useEffect(() => {
    if (!item) return;
    setError(null);
    setReplyTo(null);
    setText('');

    if (item.isSample) {
      setComments(SAMPLE_COMMENTS[item.id] || []);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const path = `${parentCollection}/${item.id}/comments`;
    getDocs(
      query(collection(db, parentCollection, item.id, 'comments'), orderBy('createdAt', 'asc'), limit(60))
    )
      .then((snap) => {
        if (cancelled) return;
        const rows: PostComment[] = [];
        snap.forEach((d) => rows.push({ ...(d.data() as Omit<PostComment, 'id'>), id: d.id }));
        setComments(rows);
      })
      .catch((err) => {
        if (cancelled) return;
        handleFirestoreError(err, OperationType.LIST, path);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item, parentCollection]);

  const { topLevel, repliesByParent, hiddenFilteredCount } = useMemo(() => {
    const roots: PostComment[] = [];
    const replies: Record<string, PostComment[]> = {};
    const keywords = (safetySettings.filteredKeywords || []).map((k) => k.toLowerCase());
    let filteredOut = 0;

    for (const c of comments) {
      if (blockedIds.has(c.authorId) || mutedIds.has(c.authorId)) continue;
      if (
        safetySettings.hideFilteredComments &&
        !showFiltered &&
        keywords.length > 0 &&
        c.authorId !== firebaseUser?.uid
      ) {
        const lower = c.text.toLowerCase();
        if (keywords.some((kw) => kw && lower.includes(kw))) {
          filteredOut += 1;
          continue;
        }
      }

      if (!c.parentCommentId) {
        roots.push(c);
      } else {
        if (!replies[c.parentCommentId]) replies[c.parentCommentId] = [];
        replies[c.parentCommentId].push(c);
      }
    }
    return { topLevel: roots, repliesByParent: replies, hiddenFilteredCount: filteredOut };
  }, [comments, blockedIds, mutedIds, safetySettings, showFiltered, firebaseUser?.uid]);

  if (!item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    if (!firebaseUser || !profile) {
      openAuthModal('Sign in to comment and reply.');
      return;
    }

    const parentId = replyTo ? replyTo.parentCommentId || replyTo.id : '';
    const replyUsername = replyTo ? replyTo.authorUsername : '';

    if (item.isSample) {
      const localComment: PostComment = {
        id: `local_${Date.now()}`,
        targetId: item.id,
        targetType: kind,
        authorId: profile.uid,
        authorUsername: profile.username,
        authorDisplayName: profile.displayName,
        authorAvatarUrl: profile.avatarUrl,
        text: trimmed,
        parentCommentId: parentId,
        replyToUsername: replyUsername,
        createdAt: Date.now(),
        isSample: true,
      };
      setComments((prev) => [...prev, localComment]);
      onCommentCountDelta(item.id, kind, 1);
      setText('');
      setReplyTo(null);
      return;
    }

    setSubmitting(true);
    setError(null);
    const commentRef = doc(collection(db, parentCollection, item.id, 'comments'));
    try {
      const batch = writeBatch(db);
      const now = serverTimestamp();

      batch.set(commentRef, {
        targetId: item.id,
        targetType: kind,
        authorId: profile.uid,
        authorUsername: profile.username,
        authorDisplayName: profile.displayName,
        authorAvatarUrl: profile.avatarUrl || '',
        text: trimmed.slice(0, 1000),
        parentCommentId: parentId,
        replyToUsername: replyUsername,
        createdAt: now,
      });

      batch.update(doc(db, parentCollection, item.id), {
        commentsCount: increment(1),
        updatedAt: now,
      });

      await batch.commit();

      setComments((prev) => [
        ...prev,
        {
          id: commentRef.id,
          targetId: item.id,
          targetType: kind,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorAvatarUrl: profile.avatarUrl || '',
          text: trimmed.slice(0, 1000),
          parentCommentId: parentId,
          replyToUsername: replyUsername,
          createdAt: Date.now(),
        },
      ]);
      onCommentCountDelta(item.id, kind, 1);

      sendNotification({
        recipientId: item.authorId,
        type: 'comment',
        targetId: item.id,
        message: `commented: "${trimmed.slice(0, 80)}"`,
      });

      const mentioned = extractMentions(trimmed);
      for (const uname of mentioned.slice(0, 5)) {
        getDoc(doc(db, 'usernames', uname))
          .then((snap) => {
            if (snap.exists()) {
              const targetUid = snap.data().uid;
              if (targetUid && targetUid !== item.authorId) {
                sendNotification({
                  recipientId: targetUid,
                  type: 'mention',
                  targetId: item.id,
                  message: `mentioned you in a comment: "${trimmed.slice(0, 80)}"`,
                });
              }
            }
          })
          .catch(() => {});
      }

      setText('');
      setReplyTo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteComment = async (comment: PostComment) => {
    if (comment.isSample) {
      setComments((prev) => prev.filter((c) => c.id !== comment.id));
      onCommentCountDelta(item.id, kind, -1);
      return;
    }
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, parentCollection, item.id, 'comments', comment.id));
      await batch.commit();
      setComments((prev) => prev.filter((c) => c.id !== comment.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${parentCollection}/${item.id}/comments/${comment.id}`);
    }
  };

  const renderComment = (comment: PostComment, isReply = false) => {
    const canDelete =
      profile && (comment.authorId === profile.uid || item.authorId === profile.uid);
    return (
      <div key={comment.id} className={`flex items-start gap-2.5 ${isReply ? 'pl-9 pt-2' : 'py-2.5'}`}>
        <button
          type="button"
          onClick={() => {
            onClose();
            onUserClick(comment.authorId, comment.authorUsername);
          }}
          className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-[#E8452E]"
        >
          <Avatar src={comment.authorAvatarUrl} name={comment.authorDisplayName} size="xs" />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                onClose();
                onUserClick(comment.authorId, comment.authorUsername);
              }}
              className="font-semibold text-zinc-900 dark:text-zinc-100 hover:underline truncate"
            >
              @{comment.authorUsername}
            </button>
            <span className="text-zinc-400">·</span>
            <span className="text-zinc-500">{formatRelativeTime(comment.createdAt)}</span>
          </div>
          <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-0.5 leading-snug break-words">
            {comment.replyToUsername && (
              <span className="text-[#E8452E] dark:text-[#FF5A43] font-medium mr-1">
                @{comment.replyToUsername}
              </span>
            )}
            <RichCaption text={comment.text} />
          </p>
          <div className="flex items-center gap-3 mt-1">
            <button
              type="button"
              onClick={() => setReplyTo(comment)}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 py-1"
            >
              Reply
            </button>
            {canDelete && (
              <button
                type="button"
                onClick={() => handleDeleteComment(comment)}
                aria-label="Delete comment"
                className="text-xs text-zinc-400 hover:text-red-500 py-1 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                Delete
              </button>
            )}
            {profile && comment.authorId !== profile.uid && (
              <button
                type="button"
                disabled={reportedCommentIds.has(comment.id)}
                onClick={async () => {
                  await submitReport({
                    targetType: 'comment',
                    targetId: comment.id,
                    targetLabel: `@${comment.authorUsername}: ${comment.text.slice(0, 60)}`,
                    reason: 'Reported comment from thread',
                  }).catch(() => {});
                  setReportedCommentIds((prev) => new Set(prev).add(comment.id));
                }}
                aria-label="Report comment"
                className="text-xs text-zinc-400 hover:text-amber-500 py-1 inline-flex items-center gap-1 disabled:opacity-60"
              >
                <Flag className="w-3 h-3" />
                {reportedCommentIds.has(comment.id) ? 'Reported' : 'Report'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comments-modal-title"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] flex flex-col max-h-[85vh] shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800">
          <div>
            <h2 id="comments-modal-title" className="font-display text-base font-bold">
              Comments
            </h2>
            <p className="text-xs text-zinc-500">@{item.authorUsername}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 divide-y divide-zinc-100 dark:divide-zinc-800/70">
          {loading ? (
            <div className="py-10 flex items-center justify-center text-zinc-500 text-sm gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading comments...
            </div>
          ) : topLevel.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No comments yet</p>
              <p className="text-xs text-zinc-500">Start the conversation below.</p>
            </div>
          ) : (
            topLevel.map((root) => (
              <div key={root.id} className="py-1">
                {renderComment(root, false)}
                {(repliesByParent[root.id] || []).map((reply) => renderComment(reply, true))}
              </div>
            ))
          )}
          {hiddenFilteredCount > 0 && (
            <div className="py-3 flex items-center justify-between text-xs text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                {hiddenFilteredCount} {hiddenFilteredCount === 1 ? 'comment' : 'comments'} hidden by your keyword filter
              </span>
              <button
                type="button"
                onClick={() => setShowFiltered(true)}
                className="font-semibold text-[#E8452E] hover:underline"
              >
                Show
              </button>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 space-y-2"
        >
          {replyTo && (
            <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400 px-1">
              <span className="inline-flex items-center gap-1.5">
                <CornerDownRight className="w-3.5 h-3.5 text-[#E8452E]" />
                Replying to <strong>@{replyTo.authorUsername}</strong>
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                Cancel
              </button>
            </div>
          )}
          {error && <p className="text-xs text-red-600 dark:text-red-400 px-1">{error}</p>}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              placeholder={
                firebaseUser ? 'Add a comment or @mention...' : 'Sign in to join the conversation'
              }
              aria-label="Write a comment"
              className="flex-1 min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
            />
            <button
              type="submit"
              disabled={submitting || !text.trim()}
              aria-label="Send comment"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white px-3.5 hover:opacity-95 disabled:opacity-40 transition-opacity"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
