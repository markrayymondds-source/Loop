import React, { useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export interface ReportTarget {
  targetType: 'post' | 'comment' | 'user' | 'video' | 'story';
  targetId: string;
  targetLabel: string;
}

interface ReportModalProps {
  target: ReportTarget | null;
  onClose: () => void;
}

const PRESET_REASONS = [
  'Spam or misleading',
  'Harassment or hate speech',
  'Nudity or unsafe content',
  'Copyright or impersonation',
];

export function ReportModal({ target, onClose }: ReportModalProps) {
  const { submitReport } = useAuth();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await submitReport({
        targetType: target.targetType,
        targetId: target.targetId,
        targetLabel: target.targetLabel,
        reason: reason.trim(),
      });
      setSubmitted(true);
      setTimeout(() => {
        setSubmitted(false);
        setReason('');
        onClose();
      }, 1300);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-[#E8452E]" />
            <h2 id="report-modal-title" className="font-display text-base font-bold">
              Report {target.targetType}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="min-w-[40px] min-h-[40px] rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-500 truncate">Target: {target.targetLabel}</p>

        {submitted ? (
          <div className="py-6 text-center space-y-1.5">
            <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
              Report submitted to moderation queue
            </p>
            <p className="text-xs text-zinc-500">Thank you for helping keep Loop safe.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {PRESET_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium transition-colors ${
                    reason === preset
                      ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              required
              minLength={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why you are reporting this..."
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
            />

            {error && (
              <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
            )}

            <button
              type="submit"
              disabled={submitting || reason.trim().length < 3}
              className="w-full min-h-[44px] rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Submit report
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
