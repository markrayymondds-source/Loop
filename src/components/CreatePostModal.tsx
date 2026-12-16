import React, { useEffect, useRef, useState } from 'react';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Clapperboard,
  Clock,
  Film,
  Globe,
  ImagePlus,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import type { CreateMode, MediaItem, Post, Story, VideoItem } from '../types';
import { extractHashtags, extractMentions } from '../utils/format';

interface DraftSlide {
  id: string;
  file?: File;
  previewUrl: string;
  remoteUrl?: string;
  type: 'image' | 'video';
  alt: string;
  uploadProgress: number;
}

interface CreatePostModalProps {
  open: boolean;
  initialMode?: CreateMode;
  onClose: () => void;
  onPostCreated: (post: Post) => void;
  onStoryCreated: (story: Story) => void;
  onShortCreated: (shortItem: VideoItem) => void;
  onVideoCreated: (videoItem: VideoItem) => void;
  onOpenCloseFriends: () => void;
}

const MAX_SLIDES = 10;
const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_SHORT_DURATION_SEC = 90;
const MAX_LONG_DURATION_SEC = 7200;

const PRESET_SAMPLE_MEDIA: { url: string; label: string; alt: string }[] = [
  {
    url: '/src/assets/images/post_tokyo_alley_1797445879220.jpg',
    label: 'Tokyo Dusk',
    alt: 'Rain-slicked Tokyo backstreet at dusk',
  },
  {
    url: '/src/assets/images/post_ceramic_studio_1797445878493.jpg',
    label: 'Ceramics',
    alt: 'Sunlit pottery studio workbench',
  },
  {
    url: '/src/assets/images/post_coastal_drive_1797445880509.jpg',
    label: 'Coastal Road',
    alt: 'Winding coastal highway at golden hour',
  },
  {
    url: '/src/assets/images/post_synth_desk_1797445880437.jpg',
    label: 'Synth Desk',
    alt: 'Minimalist analog synthesizer desk',
  },
];

const STORY_STICKERS = ['35mm Roll', 'Golden Hour', 'Studio Notes', 'On Set', 'Late Night'];

export function CreatePostModal({
  open,
  initialMode = 'post',
  onClose,
  onPostCreated,
  onStoryCreated,
  onShortCreated,
  onVideoCreated,
  onOpenCloseFriends,
}: CreatePostModalProps) {
  const {
    firebaseUser,
    profile,
    openAuthModal,
    incrementLocalPostCount,
    closeFriends,
    sendNotification,
  } = useAuth();

  const [mode, setMode] = useState<CreateMode>(initialMode);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const storyFileRef = useRef<HTMLInputElement | null>(null);
  const shortFileRef = useRef<HTMLInputElement | null>(null);
  const longVideoFileRef = useRef<HTMLInputElement | null>(null);
  const longThumbFileRef = useRef<HTMLInputElement | null>(null);

  // Post state
  const [slides, setSlides] = useState<DraftSlide[]>([]);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'followers'>('public');
  const [urlInput, setUrlInput] = useState('');
  const [showUrlField, setShowUrlField] = useState(false);

  // Story state
  const [storyFile, setStoryFile] = useState<File | null>(null);
  const [storyPreviewUrl, setStoryPreviewUrl] = useState('');
  const [storyMediaType, setStoryMediaType] = useState<'image' | 'video'>('image');
  const [storyAudience, setStoryAudience] = useState<'public' | 'followers' | 'close_friends'>(
    'public'
  );
  const [storyText, setStoryText] = useState('');
  const [storySticker, setStorySticker] = useState('');
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionA, setPollOptionA] = useState('Yes');
  const [pollOptionB, setPollOptionB] = useState('No');

  // Short state
  const [shortFile, setShortFile] = useState<File | null>(null);
  const [shortPreviewUrl, setShortPreviewUrl] = useState('');
  const [shortTitle, setShortTitle] = useState('');
  const [shortCaption, setShortCaption] = useState('');
  const [shortDurationSec, setShortDurationSec] = useState<number>(15);
  const [shortVisibility, setShortVisibility] = useState<'public' | 'followers'>('public');
  const [shortUrlInput, setShortUrlInput] = useState('');
  const [shortPosterUrl, setShortPosterUrl] = useState('');

  // Long video state
  const [longFile, setLongFile] = useState<File | null>(null);
  const [longPreviewUrl, setLongPreviewUrl] = useState('');
  const [longThumbFile, setLongThumbFile] = useState<File | null>(null);
  const [longThumbPreview, setLongThumbPreview] = useState('');
  const [longTitle, setLongTitle] = useState('');
  const [longCaption, setLongCaption] = useState('');
  const [longDurationSec, setLongDurationSec] = useState<number>(360);
  const [longVisibility, setLongVisibility] = useState<'public' | 'followers'>('public');
  const [longUrlInput, setLongUrlInput] = useState('');

  const [publishing, setPublishing] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
      setUploadPct(0);
    }
  }, [open, initialMode]);

  if (!open) return null;

  const uploadToStorage = (
    storagePath: string,
    file: File,
    onProgress?: (pct: number) => void
  ): Promise<string> => {
    const storageRef = ref(storage, storagePath);
    const task = uploadBytesResumable(storageRef, file, { contentType: file.type });
    return new Promise((resolve, reject) => {
      task.on(
        'state_changed',
        (snap) => {
          const pct = Math.round((snap.bytesTransferred / Math.max(1, snap.totalBytes)) * 100);
          onProgress?.(pct);
        },
        reject,
        async () => {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        }
      );
    });
  };

  // Post handlers
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const remaining = MAX_SLIDES - slides.length;
    if (remaining <= 0) {
      setError(`You can attach up to ${MAX_SLIDES} photos or videos per post.`);
      return;
    }

    const added: DraftSlide[] = [];
    for (const file of files.slice(0, remaining)) {
      if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
        setError('Only image and video files are supported.');
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError(`"${file.name}" exceeds the 50 MB file size limit.`);
        continue;
      }
      added.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        type: file.type.startsWith('video/') ? 'video' : 'image',
        alt: file.name.replace(/\.[^.]+$/, ''),
        uploadProgress: 0,
      });
    }
    if (added.length) setSlides((prev) => [...prev, ...added]);
    e.target.value = '';
  };

  const handleAddUrl = () => {
    const clean = urlInput.trim();
    if (!clean) return;
    if (slides.length >= MAX_SLIDES) {
      setError(`Maximum ${MAX_SLIDES} slides reached.`);
      return;
    }
    try {
      const parsed = new URL(clean, window.location.origin);
      const isVideo = /\.(mp4|webm|mov|m4v)$/i.test(parsed.pathname);
      setSlides((prev) => [
        ...prev,
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          previewUrl: clean,
          remoteUrl: clean,
          type: isVideo ? 'video' : 'image',
          alt: 'Attached media',
          uploadProgress: 100,
        },
      ]);
      setUrlInput('');
      setShowUrlField(false);
      setError(null);
    } catch {
      setError('Enter a valid image or video URL.');
    }
  };

  const handleAddPreset = (preset: { url: string; label: string; alt: string }) => {
    if (slides.length >= MAX_SLIDES) return;
    setError(null);
    setSlides((prev) => [
      ...prev,
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        previewUrl: preset.url,
        remoteUrl: preset.url,
        type: 'image',
        alt: preset.alt,
        uploadProgress: 100,
      },
    ]);
  };

  const moveSlide = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  // Story file handler
  const handleStoryFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setError('Stories support image or video files.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('File exceeds the 50 MB limit.');
      return;
    }
    setStoryFile(file);
    setStoryPreviewUrl(URL.createObjectURL(file));
    setStoryMediaType(file.type.startsWith('video/') ? 'video' : 'image');
    e.target.value = '';
  };

  // Short video file handler (checks <= 90 seconds)
  const handleShortFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('video/')) {
      setError('Shorts require a video file (MP4, WebM, or MOV).');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('Short video exceeds the 50 MB size limit.');
      return;
    }
    const objUrl = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.src = objUrl;
    probe.onloadedmetadata = () => {
      const dur = Math.max(1, Math.round(probe.duration || 0));
      if (dur > MAX_SHORT_DURATION_SEC) {
        URL.revokeObjectURL(objUrl);
        setError(`Shorts can be at most ${MAX_SHORT_DURATION_SEC} seconds (selected video is ${dur}s).`);
        return;
      }
      setShortFile(file);
      setShortPreviewUrl(objUrl);
      setShortDurationSec(dur);
    };
    probe.onerror = () => {
      setShortFile(file);
      setShortPreviewUrl(objUrl);
      setShortDurationSec(15);
    };
    e.target.value = '';
  };

  const handleLongVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('video/')) {
      setError('Videos require a video file (MP4, WebM, or MOV).');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('Video file exceeds the 50 MB upload limit.');
      return;
    }
    const objUrl = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.src = objUrl;
    probe.onloadedmetadata = () => {
      const dur = Math.min(MAX_LONG_DURATION_SEC, Math.max(1, Math.round(probe.duration || 120)));
      setLongFile(file);
      setLongPreviewUrl(objUrl);
      setLongDurationSec(dur);
    };
    probe.onerror = () => {
      setLongFile(file);
      setLongPreviewUrl(objUrl);
    };
    e.target.value = '';
  };

  const handleLongThumbFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Thumbnail must be an image file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Thumbnail must be under 10 MB.');
      return;
    }
    setLongThumbFile(file);
    setLongThumbPreview(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) {
      openAuthModal('Sign in to publish on Loop.');
      return;
    }

    setPublishing(true);
    setError(null);
    setUploadPct(0);

    try {
      if (mode === 'post') {
        if (slides.length === 0) {
          setError('Add at least one photo or video to publish a post.');
          setPublishing(false);
          return;
        }
        const postRef = doc(collection(db, 'posts'));
        const postId = postRef.id;
        const uploadedMedia: MediaItem[] = [];
        for (const slide of slides) {
          let url = slide.remoteUrl || slide.previewUrl;
          if (slide.file && !slide.remoteUrl) {
            const safeName = slide.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            url = await uploadToStorage(
              `users/${firebaseUser.uid}/posts/${postId}/${slide.id}_${safeName}`,
              slide.file,
              (pct) => {
                setSlides((prev) =>
                  prev.map((s) => (s.id === slide.id ? { ...s, uploadProgress: pct } : s))
                );
              }
            );
          }
          uploadedMedia.push({
            url,
            type: slide.type,
            alt: slide.alt.slice(0, 120),
            aspectRatio: '4:3',
          });
        }

        const hashtags = extractHashtags(caption);
        const mentions = extractMentions(caption);
        const now = serverTimestamp();

        const batch = writeBatch(db);
        batch.set(postRef, {
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorAvatarUrl: profile.avatarUrl || '',
          caption: caption.trim().slice(0, 2200),
          media: uploadedMedia,
          hashtags,
          mentions,
          location: location.trim().slice(0, 120),
          visibility,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          savesCount: 0,
          createdAt: now,
          updatedAt: now,
        });
        batch.update(doc(db, 'users', profile.uid), {
          postsCount: increment(1),
          updatedAt: now,
        });
        await batch.commit();
        incrementLocalPostCount(1);

        for (const uname of mentions.slice(0, 5)) {
          getDoc(doc(db, 'usernames', uname))
            .then((snap) => {
              if (snap.exists()) {
                const targetUid = snap.data().uid;
                if (targetUid) {
                  sendNotification({
                    recipientId: targetUid,
                    type: 'mention',
                    targetId: postId,
                    message: 'mentioned you in a post',
                  });
                }
              }
            })
            .catch(() => {});
        }

        onPostCreated({
          id: postId,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorAvatarUrl: profile.avatarUrl || '',
          caption: caption.trim().slice(0, 2200),
          media: uploadedMedia,
          hashtags,
          mentions,
          location: location.trim().slice(0, 120),
          visibility,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          savesCount: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });

        setSlides([]);
        setCaption('');
        setLocation('');
        onClose();
      } else if (mode === 'story') {
        if (!storyPreviewUrl) {
          setError('Choose a photo, video, or studio frame for your Story.');
          setPublishing(false);
          return;
        }
        const storyRef = doc(collection(db, 'stories'));
        let mediaUrl = storyPreviewUrl;
        if (storyFile) {
          const safeName = storyFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          mediaUrl = await uploadToStorage(
            `users/${firebaseUser.uid}/stories/${storyRef.id}/${safeName}`,
            storyFile,
            setUploadPct
          );
        }

        const expiresMs = Date.now() + 24 * 60 * 60 * 1000;
        const expiresTimestamp = Timestamp.fromMillis(expiresMs);

        await setDoc(storyRef, {
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorAvatarUrl: profile.avatarUrl || '',
          mediaUrl,
          mediaType: storyMediaType,
          audience: storyAudience,
          textOverlay: storyText.trim().slice(0, 200),
          sticker: storySticker.trim().slice(0, 40),
          pollQuestion: pollEnabled ? pollQuestion.trim().slice(0, 140) : '',
          pollOptionA: pollEnabled ? (pollOptionA.trim().slice(0, 60) || 'Yes') : '',
          pollOptionB: pollEnabled ? (pollOptionB.trim().slice(0, 60) || 'No') : '',
          pollVotesA: 0,
          pollVotesB: 0,
          viewsCount: 0,
          expiresAt: expiresTimestamp,
          createdAt: serverTimestamp(),
        });

        onStoryCreated({
          id: storyRef.id,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorAvatarUrl: profile.avatarUrl || '',
          mediaUrl,
          mediaType: storyMediaType,
          audience: storyAudience,
          textOverlay: storyText.trim().slice(0, 200),
          sticker: storySticker.trim().slice(0, 40),
          pollQuestion: pollEnabled ? pollQuestion.trim().slice(0, 140) : '',
          pollOptionA: pollEnabled ? (pollOptionA.trim().slice(0, 60) || 'Yes') : '',
          pollOptionB: pollEnabled ? (pollOptionB.trim().slice(0, 60) || 'No') : '',
          pollVotesA: 0,
          pollVotesB: 0,
          viewsCount: 0,
          expiresAt: expiresMs,
          createdAt: Date.now(),
        });

        setStoryFile(null);
        setStoryPreviewUrl('');
        setStoryText('');
        setStorySticker('');
        setPollEnabled(false);
        setPollQuestion('');
        onClose();
      } else if (mode === 'short') {
        // Short (<= 90s)
        const titleClean = shortTitle.trim();
        if (!titleClean) {
          setError('Add a title for your Short.');
          setPublishing(false);
          return;
        }
        const effectiveUrl = shortFile ? '' : shortUrlInput.trim();
        if (!shortFile && !effectiveUrl && !shortPosterUrl) {
          setError('Upload a video (up to 90s), paste a video URL, or pick a studio visual.');
          setPublishing(false);
          return;
        }

        const videoRef = doc(collection(db, 'videos'));
        let finalVideoUrl = effectiveUrl;
        if (shortFile) {
          const safeName = shortFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          finalVideoUrl = await uploadToStorage(
            `users/${firebaseUser.uid}/videos/${videoRef.id}/${safeName}`,
            shortFile,
            setUploadPct
          );
        }

        const clampedDuration = Math.min(MAX_SHORT_DURATION_SEC, Math.max(1, shortDurationSec));
        const hashtags = extractHashtags(shortCaption);
        const now = serverTimestamp();

        await setDoc(videoRef, {
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorAvatarUrl: profile.avatarUrl || '',
          format: 'short',
          title: titleClean.slice(0, 140),
          caption: shortCaption.trim().slice(0, 2200),
          videoUrl: finalVideoUrl,
          thumbnailUrl: shortPosterUrl || finalVideoUrl,
          durationSec: clampedDuration,
          hashtags,
          visibility: shortVisibility,
          viewsCount: 0,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          createdAt: now,
          updatedAt: now,
        });

        onShortCreated({
          id: videoRef.id,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorAvatarUrl: profile.avatarUrl || '',
          format: 'short',
          title: titleClean.slice(0, 140),
          caption: shortCaption.trim().slice(0, 2200),
          videoUrl: finalVideoUrl,
          thumbnailUrl: shortPosterUrl || finalVideoUrl,
          samplePosterUrl: shortPosterUrl || undefined,
          durationSec: clampedDuration,
          hashtags,
          visibility: shortVisibility,
          viewsCount: 0,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });

        setShortFile(null);
        setShortPreviewUrl('');
        setShortTitle('');
        setShortCaption('');
        setShortUrlInput('');
        setShortPosterUrl('');
        onClose();
      } else {
        // Long-form video (up to 7200s)
        const titleClean = longTitle.trim();
        if (!titleClean) {
          setError('Add a title for your video.');
          setPublishing(false);
          return;
        }
        const effectiveUrl = longFile ? '' : longUrlInput.trim();
        if (!longFile && !effectiveUrl && !longThumbPreview) {
          setError('Upload a video, paste a direct video URL, or choose a cover thumbnail.');
          setPublishing(false);
          return;
        }

        const videoRef = doc(collection(db, 'videos'));
        let finalVideoUrl = effectiveUrl;
        if (longFile) {
          const safeName = longFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          finalVideoUrl = await uploadToStorage(
            `users/${firebaseUser.uid}/videos/${videoRef.id}/${safeName}`,
            longFile,
            setUploadPct
          );
        }

        let finalThumbUrl = longThumbPreview;
        if (longThumbFile) {
          const safeThumb = longThumbFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          finalThumbUrl = await uploadToStorage(
            `users/${firebaseUser.uid}/videos/${videoRef.id}/thumb_${safeThumb}`,
            longThumbFile
          );
        }
        if (!finalThumbUrl && finalVideoUrl) {
          finalThumbUrl = PRESET_SAMPLE_MEDIA[2].url;
        }

        const clampedDuration = Math.min(MAX_LONG_DURATION_SEC, Math.max(1, longDurationSec));
        const hashtags = extractHashtags(longCaption);
        const now = serverTimestamp();

        await setDoc(videoRef, {
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorAvatarUrl: profile.avatarUrl || '',
          format: 'long',
          title: titleClean.slice(0, 140),
          caption: longCaption.trim().slice(0, 2200),
          videoUrl: finalVideoUrl,
          thumbnailUrl: finalThumbUrl,
          durationSec: clampedDuration,
          hashtags,
          visibility: longVisibility,
          viewsCount: 0,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          createdAt: now,
          updatedAt: now,
        });

        onVideoCreated({
          id: videoRef.id,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorAvatarUrl: profile.avatarUrl || '',
          format: 'long',
          title: titleClean.slice(0, 140),
          caption: longCaption.trim().slice(0, 2200),
          videoUrl: finalVideoUrl,
          thumbnailUrl: finalThumbUrl,
          samplePosterUrl: finalThumbUrl || undefined,
          durationSec: clampedDuration,
          hashtags,
          visibility: longVisibility,
          viewsCount: 0,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });

        setLongFile(null);
        setLongPreviewUrl('');
        setLongThumbFile(null);
        setLongThumbPreview('');
        setLongTitle('');
        setLongCaption('');
        setLongUrlInput('');
        onClose();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('storage/') || msg.includes('unauthorized')) {
        setError(
          'Firebase Storage upload was blocked. Enable Storage in Firebase Console and deploy storage.rules, or attach a studio sample / URL below to test right away.'
        );
      } else {
        try {
          handleFirestoreError(err, OperationType.CREATE, mode);
        } catch (wrapped) {
          setError(wrapped instanceof Error ? wrapped.message : msg);
        }
      }
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-modal-title"
    >
      <div className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] flex flex-col max-h-[92vh] shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800">
          <h2 id="create-modal-title" className="font-display text-lg font-bold">
            Create
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create dialog"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900">
            {(
              [
                { id: 'post', label: 'Post' },
                { id: 'story', label: 'Story' },
                { id: 'short', label: 'Short' },
                { id: 'video', label: 'Video' },
              ] as { id: CreateMode; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === tab.id
                    ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handlePublish} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* MODE: POST */}
          {mode === 'post' && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Carousel media ({slides.length}/{MAX_SLIDES})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowUrlField((v) => !v)}
                      className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50 inline-flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Add URL
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={slides.length >= MAX_SLIDES}
                      className="text-xs font-semibold text-[#E8452E] dark:text-[#FF5A43] inline-flex items-center gap-1 py-1 px-2.5 rounded-lg bg-[#E8452E]/10 hover:bg-[#E8452E]/15 disabled:opacity-40"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      Upload files
                    </button>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />

                {showUrlField && (
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://example.com/photo.jpg"
                      className="flex-1 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-sm"
                    />
                    <button
                      type="button"
                      onClick={handleAddUrl}
                      className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
                    >
                      Add
                    </button>
                  </div>
                )}

                {slides.length > 0 ? (
                  <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                    {slides.map((slide, idx) => (
                      <div
                        key={slide.id}
                        className="relative w-32 h-24 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 shrink-0"
                      >
                        {slide.type === 'video' ? (
                          <video src={slide.previewUrl} className="w-full h-full object-cover" muted />
                        ) : (
                          <img
                            src={slide.previewUrl}
                            alt={slide.alt}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                        {publishing && slide.file && slide.uploadProgress < 100 && (
                          <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-xs font-mono-nums">
                            {slide.uploadProgress}%
                          </div>
                        )}
                        <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1">
                          <div className="flex items-center gap-0.5">
                            {idx > 0 && (
                              <button
                                type="button"
                                onClick={() => moveSlide(idx, -1)}
                                aria-label="Move slide left"
                                className="w-6 h-6 rounded-md bg-black/65 text-white inline-flex items-center justify-center"
                              >
                                <ArrowLeft className="w-3 h-3" />
                              </button>
                            )}
                            {idx < slides.length - 1 && (
                              <button
                                type="button"
                                onClick={() => moveSlide(idx, 1)}
                                aria-label="Move slide right"
                                className="w-6 h-6 rounded-md bg-black/65 text-white inline-flex items-center justify-center"
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSlides((p) => p.filter((s) => s.id !== slide.id))}
                            aria-label="Remove slide"
                            className="w-6 h-6 rounded-md bg-black/65 text-white hover:bg-red-600 inline-flex items-center justify-center"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-4 text-center space-y-2.5">
                    <p className="text-xs text-zinc-500">
                      Select up to 10 photos or videos, or quick-attach studio frames:
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {PRESET_SAMPLE_MEDIA.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => handleAddPreset(preset)}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-[#E8452E] transition-colors"
                        >
                          <Sparkles className="w-3 h-3 text-[#E8452E]" />
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="post-caption" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Caption
                  </label>
                  <span className="text-[11px] font-mono-nums text-zinc-400">
                    {caption.length}/2200
                  </span>
                </div>
                <textarea
                  id="post-caption"
                  rows={3}
                  maxLength={2200}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Write a story, add #hashtags or @mentions..."
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="post-location" className="block text-xs font-semibold mb-1">
                    Location (optional)
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="post-location"
                      type="text"
                      maxLength={120}
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Kyoto, Japan"
                      className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-9 pr-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold mb-1">Visibility</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setVisibility('public')}
                      className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                        visibility === 'public'
                          ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" /> Public
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibility('followers')}
                      className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                        visibility === 'followers'
                          ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" /> Followers
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* MODE: STORY (24H) */}
          {mode === 'story' && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Story photo or video (expires in 24h)</span>
                  <button
                    type="button"
                    onClick={() => storyFileRef.current?.click()}
                    className="text-xs font-semibold text-[#E8452E] dark:text-[#FF5A43] inline-flex items-center gap-1 py-1 px-2.5 rounded-lg bg-[#E8452E]/10"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    Upload media
                  </button>
                </div>

                <input
                  ref={storyFileRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={handleStoryFileChange}
                  className="hidden"
                />

                {storyPreviewUrl ? (
                  <div className="relative h-56 rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                    {storyMediaType === 'video' ? (
                      <video src={storyPreviewUrl} className="w-full h-full object-cover" muted autoPlay loop />
                    ) : (
                      <img src={storyPreviewUrl} alt="Story preview" className="w-full h-full object-cover" />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setStoryFile(null);
                        setStoryPreviewUrl('');
                      }}
                      aria-label="Clear story media"
                      className="absolute top-2.5 right-2.5 min-w-[36px] min-h-[36px] rounded-full bg-black/65 text-white inline-flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-4 text-center space-y-2">
                    <p className="text-xs text-zinc-500">Pick a studio frame or upload from your device:</p>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {PRESET_SAMPLE_MEDIA.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setStoryFile(null);
                            setStoryMediaType('image');
                            setStoryPreviewUrl(preset.url);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5 text-xs font-medium hover:border-[#E8452E]"
                        >
                          <Sparkles className="w-3 h-3 text-[#E8452E]" />
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="story-text" className="block text-xs font-semibold mb-1">
                  Text overlay (optional)
                </label>
                <input
                  id="story-text"
                  type="text"
                  maxLength={200}
                  value={storyText}
                  onChange={(e) => setStoryText(e.target.value)}
                  placeholder="Add a quick note over your story..."
                  className="w-full min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="story-sticker" className="block text-xs font-semibold">
                  Sticker badge (optional)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {STORY_STICKERS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStorySticker(storySticker === st ? '' : st)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-medium ${
                        storySticker === st
                          ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E]'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Poll Builder */}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <BarChart3 className="w-4 h-4 text-[#E8452E]" />
                    Interactive poll
                  </span>
                  <button
                    type="button"
                    onClick={() => setPollEnabled((v) => !v)}
                    className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold ${
                      pollEnabled
                        ? 'bg-[#E8452E] text-white'
                        : 'border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {pollEnabled ? 'Enabled' : 'Add poll'}
                  </button>
                </div>
                {pollEnabled && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      maxLength={140}
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      placeholder="Ask a question..."
                      className="w-full min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={60}
                        value={pollOptionA}
                        onChange={(e) => setPollOptionA(e.target.value)}
                        placeholder="Option A"
                        className="w-full min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-xs"
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={pollOptionB}
                        onChange={(e) => setPollOptionB(e.target.value)}
                        placeholder="Option B"
                        className="w-full min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Story Audience */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Audience</span>
                  <button
                    type="button"
                    onClick={onOpenCloseFriends}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Manage Close Friends ({closeFriends.length})
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStoryAudience('public')}
                    className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold inline-flex items-center justify-center gap-1 ${
                      storyAudience === 'public'
                        ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E]'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" /> Public
                  </button>
                  <button
                    type="button"
                    onClick={() => setStoryAudience('followers')}
                    className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold inline-flex items-center justify-center gap-1 ${
                      storyAudience === 'followers'
                        ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E]'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" /> Followers
                  </button>
                  <button
                    type="button"
                    onClick={() => setStoryAudience('close_friends')}
                    className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold inline-flex items-center justify-center gap-1 ${
                      storyAudience === 'close_friends'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" /> Close Friends
                  </button>
                </div>
              </div>
            </>
          )}

          {/* MODE: SHORT (<= 90s) */}
          {mode === 'short' && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Vertical video clip (up to 90s)</span>
                  <button
                    type="button"
                    onClick={() => shortFileRef.current?.click()}
                    className="text-xs font-semibold text-[#E8452E] dark:text-[#FF5A43] inline-flex items-center gap-1 py-1 px-2.5 rounded-lg bg-[#E8452E]/10"
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    Pick video
                  </button>
                </div>

                <input
                  ref={shortFileRef}
                  type="file"
                  accept="video/*"
                  onChange={handleShortFileChange}
                  className="hidden"
                />

                {shortPreviewUrl ? (
                  <div className="relative h-56 rounded-2xl overflow-hidden bg-black border border-zinc-200 dark:border-zinc-800">
                    <video src={shortPreviewUrl} className="w-full h-full object-contain" controls muted />
                    <span className="absolute top-2.5 left-2.5 rounded-lg bg-black/65 text-white text-xs font-mono-nums px-2 py-1 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {shortDurationSec}s
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShortFile(null);
                        setShortPreviewUrl('');
                      }}
                      aria-label="Clear short video"
                      className="absolute top-2.5 right-2.5 min-w-[36px] min-h-[36px] rounded-full bg-black/65 text-white inline-flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="url"
                      value={shortUrlInput}
                      onChange={(e) => {
                        setShortUrlInput(e.target.value);
                        setShortPosterUrl('');
                      }}
                      placeholder="Paste direct .mp4/.webm video URL (or pick video file above)"
                      className="w-full min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm"
                    />
                    <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-3 text-center space-y-2">
                      <p className="text-[11px] text-zinc-500">
                        Or attach a studio motion poster to test Shorts right away:
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {PRESET_SAMPLE_MEDIA.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setShortUrlInput('');
                              setShortPosterUrl(preset.url);
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                              shortPosterUrl === preset.url
                                ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E]'
                                : 'border-zinc-200 dark:border-zinc-800'
                            }`}
                          >
                            <Sparkles className="w-3 h-3 text-[#E8452E]" />
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="short-title" className="block text-xs font-semibold mb-1">
                  Title
                </label>
                <input
                  id="short-title"
                  type="text"
                  required
                  maxLength={140}
                  value={shortTitle}
                  onChange={(e) => setShortTitle(e.target.value)}
                  placeholder="Give your Short a punchy title..."
                  className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="short-caption" className="block text-xs font-semibold mb-1">
                  Caption &amp; #hashtags
                </label>
                <textarea
                  id="short-caption"
                  rows={2}
                  maxLength={2200}
                  value={shortCaption}
                  onChange={(e) => setShortCaption(e.target.value)}
                  placeholder="Behind the lens... #shorts #film"
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="short-duration" className="block text-xs font-semibold mb-1">
                    Duration (1–90s)
                  </label>
                  <input
                    id="short-duration"
                    type="number"
                    min={1}
                    max={90}
                    value={shortDurationSec}
                    onChange={(e) =>
                      setShortDurationSec(
                        Math.min(MAX_SHORT_DURATION_SEC, Math.max(1, Number(e.target.value) || 1))
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-sm font-mono-nums"
                  />
                </div>
                <div>
                  <span className="block text-xs font-semibold mb-1">Visibility</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShortVisibility('public')}
                      className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold ${
                        shortVisibility === 'public'
                          ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E]'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                      }`}
                    >
                      Public
                    </button>
                    <button
                      type="button"
                      onClick={() => setShortVisibility('followers')}
                      className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold ${
                        shortVisibility === 'followers'
                          ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E]'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                      }`}
                    >
                      Followers
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* MODE: LONG VIDEO */}
          {mode === 'video' && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Long-form video (up to 2 hours)</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => longThumbFileRef.current?.click()}
                      className="text-xs font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      Thumbnail
                    </button>
                    <button
                      type="button"
                      onClick={() => longVideoFileRef.current?.click()}
                      className="text-xs font-semibold text-[#E8452E] dark:text-[#FF5A43] inline-flex items-center gap-1 py-1 px-2.5 rounded-lg bg-[#E8452E]/10"
                    >
                      <Film className="w-3.5 h-3.5" />
                      Pick video
                    </button>
                  </div>
                </div>

                <input
                  ref={longVideoFileRef}
                  type="file"
                  accept="video/*"
                  onChange={handleLongVideoFileChange}
                  className="hidden"
                />
                <input
                  ref={longThumbFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLongThumbFileChange}
                  className="hidden"
                />

                {longPreviewUrl ? (
                  <div className="relative h-48 rounded-2xl overflow-hidden bg-black border border-zinc-200 dark:border-zinc-800">
                    <video src={longPreviewUrl} className="w-full h-full object-contain" controls muted />
                    <button
                      type="button"
                      onClick={() => {
                        setLongFile(null);
                        setLongPreviewUrl('');
                      }}
                      aria-label="Clear video file"
                      className="absolute top-2.5 right-2.5 min-w-[36px] min-h-[36px] rounded-full bg-black/65 text-white inline-flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <input
                    type="url"
                    value={longUrlInput}
                    onChange={(e) => setLongUrlInput(e.target.value)}
                    placeholder="Paste direct .mp4/.webm URL (or pick video file above)"
                    className="w-full min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm"
                  />
                )}

                {longThumbPreview ? (
                  <div className="flex items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 p-2">
                    <img
                      src={longThumbPreview}
                      alt="Video thumbnail preview"
                      className="w-24 h-14 rounded-lg object-cover shrink-0"
                    />
                    <span className="text-xs text-zinc-500 flex-1 truncate">Custom thumbnail selected</span>
                    <button
                      type="button"
                      onClick={() => {
                        setLongThumbFile(null);
                        setLongThumbPreview('');
                      }}
                      className="text-xs font-medium text-zinc-500 hover:text-red-500 px-2 py-1"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-3 text-center space-y-2">
                    <p className="text-[11px] text-zinc-500">
                      Choose a studio cover thumbnail (or upload your own above):
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {PRESET_SAMPLE_MEDIA.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setLongThumbFile(null);
                            setLongThumbPreview(preset.url);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1 text-xs font-medium hover:border-[#E8452E]"
                        >
                          <Sparkles className="w-3 h-3 text-[#E8452E]" />
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="long-title" className="block text-xs font-semibold mb-1">
                  Video title
                </label>
                <input
                  id="long-title"
                  type="text"
                  required
                  maxLength={140}
                  value={longTitle}
                  onChange={(e) => setLongTitle(e.target.value)}
                  placeholder="Give your video a clear title..."
                  className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="long-caption" className="block text-xs font-semibold mb-1">
                  Description &amp; #hashtags
                </label>
                <textarea
                  id="long-caption"
                  rows={2}
                  maxLength={2200}
                  value={longCaption}
                  onChange={(e) => setLongCaption(e.target.value)}
                  placeholder="Tell viewers what this video covers... #filmmaking #tutorial"
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="long-duration" className="block text-xs font-semibold mb-1">
                    Duration (seconds, max 7200)
                  </label>
                  <input
                    id="long-duration"
                    type="number"
                    min={1}
                    max={7200}
                    value={longDurationSec}
                    onChange={(e) =>
                      setLongDurationSec(
                        Math.min(MAX_LONG_DURATION_SEC, Math.max(1, Number(e.target.value) || 60))
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-sm font-mono-nums"
                  />
                </div>
                <div>
                  <span className="block text-xs font-semibold mb-1">Visibility</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLongVisibility('public')}
                      className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold ${
                        longVisibility === 'public'
                          ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E]'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                      }`}
                    >
                      Public
                    </button>
                    <button
                      type="button"
                      onClick={() => setLongVisibility('followers')}
                      className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold ${
                        longVisibility === 'followers'
                          ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E]'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                      }`}
                    >
                      Followers
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {publishing && uploadPct > 0 && uploadPct < 100 && (
            <div className="w-full bg-zinc-200 dark:bg-zinc-800 rounded-full h-2 overflow-hidden">
              <div
                className="bg-[#E8452E] h-full transition-all"
                style={{ width: `${uploadPct}%` }}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={publishing}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold px-4 hover:opacity-95 transition-opacity disabled:opacity-45"
          >
            {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
            {publishing
              ? 'Publishing...'
              : mode === 'post'
              ? 'Publish post'
              : mode === 'story'
              ? 'Share to Story (24h)'
              : mode === 'short'
              ? 'Publish Short'
              : 'Publish Video'}
          </button>
        </form>
      </div>
    </div>
  );
}
