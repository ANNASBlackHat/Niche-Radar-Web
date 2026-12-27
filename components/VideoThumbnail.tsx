'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Film } from 'lucide-react';
import { formatDuration } from '@/lib/format';

interface VideoThumbnailProps {
  src: string | null;
  alt: string;
  durationSeconds?: number | null;
}

export default function VideoThumbnail({
  src,
  alt,
  durationSeconds,
}: VideoThumbnailProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="relative aspect-video w-full sm:w-56 shrink-0 overflow-hidden rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800">
      {src && !failed ? (
        <Image
          src={src}
          alt={alt}
          fill
          sizes="(max-width: 640px) 100vw, 224px"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="object-cover"
        />
      ) : (
        <div className="h-full w-full flex flex-col items-center justify-center gap-1.5 text-slate-400 dark:text-slate-500 px-3 text-center">
          <Film className="w-5 h-5" aria-hidden="true" />
          <span className="text-xs">Thumbnail expired</span>
        </div>
      )}
      {durationSeconds !== null && durationSeconds !== undefined && (
        <span className="absolute bottom-1.5 right-1.5 rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white tabular-nums">
          {formatDuration(durationSeconds)}
        </span>
      )}
    </div>
  );
}
