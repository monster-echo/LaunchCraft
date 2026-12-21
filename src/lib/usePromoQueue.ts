import { regionPayload, renderedSource } from '../utils/regionSelection';
import { renderOpaquePngBlob } from '../utils/opaquePng';
import { useEffect, useRef, useState } from 'react';
import { accountFetch, auth } from './firebase';
import {
  processPromo,
  promoPayload,
  promoClipPayload,
  type PromoRun,
  type PromoTask,
} from '../utils/promo';
import type { ListingProject } from '../types/storeListing';

type Job = { projectId: string; runId: string; current: number; stopping: boolean; video?: boolean };
function failureFor(status: number): NonNullable<PromoTask['failure']> {
  switch (status) {
    case 400:
      return 'invalid';
    case 401:
      return 'auth';
    case 402:
      return 'credits';
    case 403:
      return 'policy';
    case 429:
      return 'busy';
    default:
      return 'unknown';
  }
}

export function usePromoQueue() {
  const [job, setJob] = useState<Job | null>(null);
  const lock = useRef(false);
  const cancel = useRef(false);
  useEffect(() => {
    if (!job) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [job]);
  function stop() {
    cancel.current = true;
    setJob((prev) => (prev ? { ...prev, stopping: true } : prev));
  }
  async function start(
    project: ListingProject,
    run: PromoRun,
    ownerId: string | undefined,
    save: (run: PromoRun) => void,
    credit: (value: string) => void
  ) {
    if (lock.current || run.sourceVersion !== (project.sourceVersion || '')) return;
    lock.current = true;
    cancel.current = false;
    const info = { projectId: project.id, runId: run.id, stopping: false };
    setJob({ ...info, current: -1 });
    save(run);
    try {
      await processPromo(
        run,
        async (current, task) => {
          if (auth.currentUser?.uid !== ownerId) return { failure: 'auth' };
          const source = project.uploadedRawScreenshots[task.index];
          if (!source) return { failure: 'invalid' };
          if (task.selection && !task.previousUrl) return { failure: 'invalid' };
          const body = task.selection
            ? {
                ...regionPayload(
                  task.selection,
                  await renderedSource(
                    await renderOpaquePngBlob(task.previousUrl!, task.width, task.height)
                  ),
                  task.revision || ''
                ),
                appName: current.appName,
                platform: task.platform,
                targetKind: 'screenshot',
                slotIndex: task.index + 1,
                locale: current.language,
                ownerId,
              }
            : promoPayload(current, task, source, ownerId);
          const response = await accountFetch('/api/ai/remake-visual', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          if (!response.ok) {
            return { failure: failureFor(response.status) };
          }
          const result = await response.json();
          if (result.credits?.balanceUsd && auth.currentUser?.uid === ownerId)
            credit(result.credits.balanceUsd);
          if (
            typeof result.imageUrl !== 'string' ||
            !/^\/generated\/[\w-]+\.(png|webp|jpe?g)$/.test(result.imageUrl)
          )
            return { failure: 'unknown' };
          return { url: result.imageUrl };
        },
        (state, current) => {
          setJob({ ...info, current, stopping: cancel.current });
          if (current < 0) save(state);
        },
        () => cancel.current
      );
    } finally {
      lock.current = false;
      setJob(null);
    }
  }
  async function createClip(
    project: ListingProject,
    run: PromoRun,
    ownerId: string | undefined,
    save: (run: PromoRun) => void,
    credit: (value: string) => void
  ) {
    if (lock.current || run.videoUrl || !run.tasks.length || run.tasks.some((t) => !t.url)) return;
    if (auth.currentUser?.uid !== ownerId) {
      save({ ...run, videoFailure: 'auth' });
      return;
    }
    lock.current = true;
    setJob({ projectId: project.id, runId: run.id, current: -1, stopping: false, video: true });
    try {
      const response = await accountFetch('/api/ai/generate-preview-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(promoClipPayload(run, ownerId)),
      });
      if (!response.ok) {
        save({ ...run, videoFailure: failureFor(response.status) });
        return;
      }
      const result = await response.json();
      if (result.credits?.balanceUsd && auth.currentUser?.uid === ownerId)
        credit(result.credits.balanceUsd);
      if (
        typeof result.videoUrl !== 'string' ||
        !/^\/generated\/omni_preview_\d+_[a-f0-9]+\.mp4$/.test(result.videoUrl)
      )
        throw new Error('Missing video');
      save({ ...run, videoUrl: result.videoUrl, videoFailure: undefined });
    } catch {
      save({ ...run, videoFailure: 'unknown' });
    } finally {
      lock.current = false;
      setJob(null);
    }
  }
  return { job, start, stop, createClip };
}
