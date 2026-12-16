import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Filter,
  Flag,
  Loader2,
  ShieldCheck,
  Trash2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../firebase';
import type { SafetyReport } from '../types';
import { formatRelativeTime, toMillis } from '../utils/format';
import { Avatar } from './Avatar';

interface SafetyViewProps {
  onBack: () => void;
  onOpenProfile: (uid: string, username: string) => void;
}

type SafetyTab = 'filters' | 'accounts' | 'reports' | 'admin';

export function SafetyView({ onBack, onOpenProfile }: SafetyViewProps) {
  const {
    firebaseUser,
    blockedUsers,
    mutedUsers,
    safetySettings,
    isAdmin,
    toggleBlockUser,
    toggleMuteUser,
    updateSafetySettings,
    openAuthModal,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<SafetyTab>('filters');
  const [keywordInput, setKeywordInput] = useState('');
  const [keywords, setKeywords] = useState<string[]>(safetySettings.filteredKeywords || []);
  const [hideFiltered, setHideFiltered] = useState<boolean>(
    safetySettings.hideFilteredComments ?? true
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [myReports, setMyReports] = useState<SafetyReport[]>([]);
  const [adminReports, setAdminReports] = useState<SafetyReport[]>([]);
  const [adminFilter, setAdminFilter] = useState<'all' | 'open' | 'reviewed' | 'resolved'>('open');
  const [loadingReports, setLoadingReports] = useState(false);

  useEffect(() => {
    setKeywords(safetySettings.filteredKeywords || []);
    setHideFiltered(safetySettings.hideFilteredComments ?? true);
  }, [safetySettings]);

  // Load user's own reports or admin moderation queue
  useEffect(() => {
    if (!firebaseUser) return;
    if (activeTab !== 'reports' && activeTab !== 'admin') return;

    let cancelled = false;
    setLoadingReports(true);

    if (activeTab === 'reports') {
      getDocs(
        query(
          collection(db, 'reports'),
          where('reporterId', '==', firebaseUser.uid),
          limit(40)
        )
      )
        .then((snap) => {
          if (cancelled) return;
          const rows: SafetyReport[] = [];
          snap.forEach((d) =>
            rows.push({ ...(d.data() as Omit<SafetyReport, 'id'>), id: d.id })
          );
          rows.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          setMyReports(rows);
        })
        .catch(() => {
          if (!cancelled) setMyReports([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingReports(false);
        });
    } else if (activeTab === 'admin' && isAdmin) {
      getDocs(query(collection(db, 'reports'), limit(80)))
        .then((snap) => {
          if (cancelled) return;
          const rows: SafetyReport[] = [];
          snap.forEach((d) =>
            rows.push({ ...(d.data() as Omit<SafetyReport, 'id'>), id: d.id })
          );
          rows.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          setAdminReports(rows);
        })
        .catch(() => {
          if (!cancelled) setAdminReports([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingReports(false);
        });
    } else {
      setLoadingReports(false);
    }

    return () => {
      cancelled = true;
    };
  }, [firebaseUser, activeTab, isAdmin]);

  const handleAddKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = keywordInput.trim().toLowerCase().slice(0, 40);
    if (!clean || keywords.includes(clean) || keywords.length >= 50) return;
    setKeywords((prev) => [...prev, clean]);
    setKeywordInput('');
  };

  const handleSaveSafetySettings = async () => {
    setSavingSettings(true);
    try {
      await updateSafetySettings({
        filteredKeywords: keywords,
        hideFilteredComments: hideFiltered,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateReportStatus = async (
    report: SafetyReport,
    status: 'open' | 'reviewed' | 'resolved'
  ) => {
    if (!isAdmin) return;
    await updateDoc(doc(db, 'reports', report.id), { status });
    setAdminReports((prev) => prev.map((r) => (r.id === report.id ? { ...r, status } : r)));
  };

  const handleRemoveReportedContent = async (report: SafetyReport) => {
    if (!isAdmin) return;
    try {
      if (report.targetType === 'post') {
        await deleteDoc(doc(db, 'posts', report.targetId));
      } else if (report.targetType === 'video') {
        await deleteDoc(doc(db, 'videos', report.targetId));
      } else if (report.targetType === 'story') {
        await deleteDoc(doc(db, 'stories', report.targetId));
      }
      await handleUpdateReportStatus(report, 'resolved');
    } catch {
      await handleUpdateReportStatus(report, 'reviewed');
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!isAdmin) return;
    await deleteDoc(doc(db, 'reports', reportId));
    setAdminReports((prev) => prev.filter((r) => r.id !== reportId));
  };

  if (!firebaseUser) {
    return (
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-8 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 mx-auto text-[#E8452E]" />
        <h1 className="font-display text-xl font-bold">Safety &amp; Moderation</h1>
        <p className="text-sm text-zinc-500 max-w-sm mx-auto">
          Sign in to manage blocked or muted accounts, customize comment keyword filters, and track reports.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('Sign in to manage Safety settings.')}
          className="min-h-[44px] px-5 rounded-xl bg-[#E8452E] text-white text-sm font-semibold"
        >
          Sign in
        </button>
      </div>
    );
  }

  const filteredAdminReports = adminReports.filter((r) =>
    adminFilter === 'all' ? true : r.status === adminFilter
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <div>
          <h1 className="font-display text-xl font-bold">Safety &amp; Moderation</h1>
          <p className="text-xs text-zinc-500">
            Comment filters, blocked &amp; muted accounts, and report queue
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-2">
        <button
          type="button"
          onClick={() => setActiveTab('filters')}
          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${
            activeTab === 'filters'
              ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
              : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
          Comment filters
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${
            activeTab === 'accounts'
              ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
              : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Ban className="w-3.5 h-3.5" />
          Blocked &amp; Muted ({blockedUsers.length + mutedUsers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('reports')}
          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${
            activeTab === 'reports'
              ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
              : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Flag className="w-3.5 h-3.5" />
          My reports
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'admin'
                ? 'bg-[#E8452E] text-white'
                : 'text-[#E8452E] hover:bg-[#E8452E]/10'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Admin Queue
          </button>
        )}
      </div>

      {/* Comment Filters */}
      {activeTab === 'filters' && (
        <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold">Comment keyword filter</h2>
            <p className="text-xs text-zinc-500">
              Automatically hide comments containing specific words or phrases when viewing posts, Shorts, and videos.
            </p>
          </div>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
            <div>
              <p className="text-sm font-semibold">Hide filtered comments</p>
              <p className="text-xs text-zinc-500">
                Matching comments are collapsed behind a manual reveal toggle.
              </p>
            </div>
            <input
              type="checkbox"
              checked={hideFiltered}
              onChange={(e) => setHideFiltered(e.target.checked)}
              className="w-4 h-4 accent-[#E8452E]"
            />
          </label>

          <form onSubmit={handleAddKeyword} className="flex gap-2">
            <input
              type="text"
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              maxLength={40}
              placeholder="Add keyword or phrase (e.g. spoiler, promo)..."
              className="flex-1 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm"
            />
            <button
              type="submit"
              disabled={!keywordInput.trim()}
              className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40"
            >
              Add word
            </button>
          </form>

          {keywords.length === 0 ? (
            <p className="text-xs text-zinc-500">No filtered keywords added yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {keywords.map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2.5 py-1 text-xs font-medium"
                >
                  {kw}
                  <button
                    type="button"
                    onClick={() => setKeywords((prev) => prev.filter((k) => k !== kw))}
                    aria-label={`Remove keyword ${kw}`}
                    className="text-zinc-400 hover:text-red-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleSaveSafetySettings}
              disabled={savingSettings}
              className="min-h-[42px] px-5 rounded-xl bg-[#E8452E] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              {savingSettings && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save filter settings
            </button>
            {savedNotice && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
          </div>
        </section>
      )}

      {/* Blocked & Muted Accounts */}
      {activeTab === 'accounts' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center gap-2">
              <Ban className="w-4 h-4 text-red-500" />
              <h2 className="font-display text-sm font-bold">
                Blocked accounts ({blockedUsers.length})
              </h2>
            </div>
            {blockedUsers.length === 0 ? (
              <p className="p-6 text-xs text-zinc-500 text-center">
                No blocked accounts. Block someone from their profile or post menu.
              </p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {blockedUsers.map((u) => (
                  <div key={u.targetId} className="flex items-center justify-between gap-3 p-3.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(u.targetId, u.username)}
                      className="flex items-center gap-2.5 min-w-0 text-left"
                    >
                      <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{u.displayName}</p>
                        <p className="text-[11px] text-zinc-500 truncate">@{u.username}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleBlockUser(u)}
                      className="min-h-[34px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center gap-2">
              <VolumeX className="w-4 h-4 text-amber-500" />
              <h2 className="font-display text-sm font-bold">
                Muted accounts ({mutedUsers.length})
              </h2>
            </div>
            {mutedUsers.length === 0 ? (
              <p className="p-6 text-xs text-zinc-500 text-center">
                No muted accounts. Mute someone to hide their posts from your feed.
              </p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {mutedUsers.map((u) => (
                  <div key={u.targetId} className="flex items-center justify-between gap-3 p-3.5">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(u.targetId, u.username)}
                      className="flex items-center gap-2.5 min-w-0 text-left"
                    >
                      <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{u.displayName}</p>
                        <p className="text-[11px] text-zinc-500 truncate">@{u.username}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleMuteUser(u)}
                      className="min-h-[34px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      Unmute
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* My Submitted Reports */}
      {activeTab === 'reports' && (
        <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800">
            <h2 className="font-display text-sm font-bold">My submitted reports</h2>
          </div>
          {loadingReports ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading reports...
            </div>
          ) : myReports.length === 0 ? (
            <p className="p-8 text-center text-xs text-zinc-500">
              You have not submitted any safety reports.
            </p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {myReports.map((r) => (
                <div key={r.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-semibold capitalize">
                      {r.targetType} · {r.targetLabel}
                    </p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300">{r.reason}</p>
                    <p className="text-[11px] text-zinc-400">
                      Submitted {formatRelativeTime(r.createdAt)}
                    </p>
                  </div>
                  <span className="text-xs font-semibold capitalize text-[#E8452E] shrink-0">
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Admin Moderation Queue */}
      {activeTab === 'admin' && isAdmin && (
        <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold">
              Admin moderation queue ({filteredAdminReports.length})
            </h2>
            <div className="flex items-center gap-1">
              {(['open', 'reviewed', 'resolved', 'all'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setAdminFilter(status)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold capitalize ${
                    adminFilter === status
                      ? 'bg-[#E8452E] text-white'
                      : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {loadingReports ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading moderation queue...
            </div>
          ) : filteredAdminReports.length === 0 ? (
            <p className="p-8 text-center text-xs text-zinc-500">
              No reports in this queue view.
            </p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredAdminReports.map((r) => (
                <div key={r.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-bold capitalize">
                        [{r.status}] {r.targetType} · {r.targetLabel}
                      </p>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300">{r.reason}</p>
                      <p className="text-[11px] text-zinc-400">
                        Target ID: {r.targetId} · {formatRelativeTime(r.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {r.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateReportStatus(r, 'reviewed')}
                        className="min-h-[34px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Mark reviewed
                      </button>
                    )}
                    {r.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateReportStatus(r, 'resolved')}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                      >
                        Resolve
                      </button>
                    )}
                    {(r.targetType === 'post' ||
                      r.targetType === 'video' ||
                      r.targetType === 'story') &&
                      !r.targetId.startsWith('sample_') && (
                        <button
                          type="button"
                          onClick={() => handleRemoveReportedContent(r)}
                          className="min-h-[34px] px-3 rounded-lg bg-red-600 text-white text-xs font-semibold"
                        >
                          Remove content &amp; resolve
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => handleDeleteReport(r.id)}
                      aria-label="Delete report record"
                      className="min-h-[34px] px-2.5 rounded-lg text-zinc-400 hover:text-red-500 inline-flex items-center gap-1 text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
