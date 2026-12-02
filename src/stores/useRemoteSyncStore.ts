import type { RealtimeChannel } from '@supabase/supabase-js';
import { create } from 'zustand';
import type { StoredChatMessage } from '@/services/storage/db';
import { getSupabaseClient } from '@/services/supabase/client';
import type { CanonicalCarouselPayload } from '@/types/ai';
import type { ContentIdeationTree } from '@/types/ideation';

export type RemoteDeviceKind = 'mobile' | 'desktop';

export type RemotePushPayload =
  | {
      kind: 'carousel';
      id: string;
      sentAt: string;
      senderDevice: RemoteDeviceKind;
      title: string;
      livePreviewMode: 'carousel' | 'threads' | 'linkedin';
      payload: CanonicalCarouselPayload;
      sessionId?: string;
      chatMessages?: StoredChatMessage[];
    }
  | {
      kind: 'ideation';
      id: string;
      sentAt: string;
      senderDevice: RemoteDeviceKind;
      title: string;
      tree: ContentIdeationTree;
      sessionId?: string;
      chatMessages?: StoredChatMessage[];
    }
  | {
      kind: 'chat';
      id: string;
      sentAt: string;
      senderDevice: RemoteDeviceKind;
      title: string;
      sessionId?: string;
      chatMessages: StoredChatMessage[];
    };

const AUTO_PUSH_KEY = 'cozel_mobile_auto_push_pc_v1';
const DEVICE_ID_KEY = 'cozel_remote_device_id_v1';

function getOrCreateDeviceId(): string {
  try {
    const existing = sessionStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const next = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(DEVICE_ID_KEY, next);
    return next;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

function detectDeviceKind(): RemoteDeviceKind {
  if (typeof window === 'undefined') return 'desktop';
  return window.innerWidth < 1024 ? 'mobile' : 'desktop';
}

function loadAutoPushPref(): boolean {
  try {
    return localStorage.getItem(AUTO_PUSH_KEY) === '1';
  } catch {
    return false;
  }
}

let activeChannel: RealtimeChannel | null = null;
let activeUserId: string | null = null;
let resizeCleanup: (() => void) | null = null;

interface RemoteSyncState {
  connected: boolean;
  deviceKind: RemoteDeviceKind;
  desktopPeersCount: number;
  mobilePeersCount: number;
  autoPushToPc: boolean;
  pushing: boolean;
  lastPushedId: string | null;
  lastPushedAt: string | null;
  incomingPayload: RemotePushPayload | null;
  connect: (userId: string | null | undefined) => void;
  disconnect: () => void;
  setAutoPushToPc: (enabled: boolean) => void;
  pushToPc: (
    item:
      | {
          kind: 'carousel';
          title: string;
          livePreviewMode: 'carousel' | 'threads' | 'linkedin';
          payload: CanonicalCarouselPayload;
          sessionId?: string;
          chatMessages?: StoredChatMessage[];
        }
      | {
          kind: 'ideation';
          title: string;
          tree: ContentIdeationTree;
          sessionId?: string;
          chatMessages?: StoredChatMessage[];
        }
      | {
          kind: 'chat';
          title: string;
          sessionId?: string;
          chatMessages: StoredChatMessage[];
        }
  ) => Promise<{ ok: boolean; error?: string; id?: string }>;
  consumeIncomingPayload: () => RemotePushPayload | null;
  clearIncomingPayload: () => void;
}

export const useRemoteSyncStore = create<RemoteSyncState>((set, get) => ({
  connected: false,
  deviceKind: detectDeviceKind(),
  desktopPeersCount: 0,
  mobilePeersCount: 0,
  autoPushToPc: loadAutoPushPref(),
  pushing: false,
  lastPushedId: null,
  lastPushedAt: null,
  incomingPayload: null,

  connect: (userId) => {
    const cleanUid = userId?.trim() || null;
    if (!cleanUid) {
      get().disconnect();
      return;
    }
    if (activeChannel && activeUserId === cleanUid) {
      return;
    }
    get().disconnect();

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const deviceId = getOrCreateDeviceId();
    const initialDevice = detectDeviceKind();
    activeUserId = cleanUid;
    set({ deviceKind: initialDevice });

    const channel = supabase.channel(`cozel-remote:${cleanUid}`, {
      config: {
        broadcast: { self: false, ack: true },
        presence: { key: deviceId },
      },
    });

    const syncPresenceCounts = () => {
      const state = channel.presenceState<{ deviceKind?: RemoteDeviceKind }>();
      let desktop = 0;
      let mobile = 0;
      for (const [key, presences] of Object.entries(state)) {
        if (key === deviceId) continue;
        const latest = Array.isArray(presences) ? presences[presences.length - 1] : null;
        if (latest?.deviceKind === 'desktop') desktop++;
        else if (latest?.deviceKind === 'mobile') mobile++;
      }
      set({ desktopPeersCount: desktop, mobilePeersCount: mobile });
    };

    channel
      .on('presence', { event: 'sync' }, syncPresenceCounts)
      .on('presence', { event: 'join' }, syncPresenceCounts)
      .on('presence', { event: 'leave' }, syncPresenceCounts)
      .on('broadcast', { event: 'remote-push' }, ({ payload }) => {
        const incoming = payload as RemotePushPayload | undefined;
        if (
          !incoming ||
          (incoming.kind !== 'carousel' && incoming.kind !== 'ideation' && incoming.kind !== 'chat')
        ) {
          return;
        }
        // Only desktop receives mobile pushes (or any device explicitly targeted)
        set({ incomingPayload: incoming });
        window.dispatchEvent(
          new CustomEvent('cozel:remote-payload-received', { detail: incoming })
        );
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          set({ connected: true });
          try {
            await channel.track({
              deviceKind: detectDeviceKind(),
              onlineAt: new Date().toISOString(),
            });
          } catch {
            // Presence track best-effort
          }
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          set({ connected: false, desktopPeersCount: 0, mobilePeersCount: 0 });
        }
      });

    activeChannel = channel;

    const handleResize = () => {
      const nextKind = detectDeviceKind();
      if (nextKind !== get().deviceKind) {
        set({ deviceKind: nextKind });
        void channel.track({
          deviceKind: nextKind,
          onlineAt: new Date().toISOString(),
        });
      }
    };
    window.addEventListener('resize', handleResize);
    resizeCleanup = () => window.removeEventListener('resize', handleResize);
  },

  disconnect: () => {
    if (resizeCleanup) {
      resizeCleanup();
      resizeCleanup = null;
    }
    if (activeChannel) {
      const supabase = getSupabaseClient();
      try {
        if (supabase) {
          void supabase.removeChannel(activeChannel);
        } else {
          void activeChannel.unsubscribe();
        }
      } catch {
        // Ignore teardown errors
      }
      activeChannel = null;
    }
    activeUserId = null;
    set({
      connected: false,
      desktopPeersCount: 0,
      mobilePeersCount: 0,
    });
  },

  setAutoPushToPc: (enabled) => {
    try {
      localStorage.setItem(AUTO_PUSH_KEY, enabled ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    set({ autoPushToPc: enabled });
  },

  pushToPc: async (item) => {
    if (!activeChannel || !get().connected) {
      return {
        ok: false,
        error: 'Koneksi realtime belum aktif. Pastikan kamu login dengan akun Google yang sama di HP dan PC.',
      };
    }

    const id = `rem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const sentAt = new Date().toISOString();
    const senderDevice = get().deviceKind;
    const message: RemotePushPayload =
      item.kind === 'carousel'
        ? {
            kind: 'carousel',
            id,
            sentAt,
            senderDevice,
            title: item.title,
            livePreviewMode: item.livePreviewMode,
            payload: item.payload,
            sessionId: item.sessionId,
            chatMessages: item.chatMessages,
          }
        : item.kind === 'ideation'
          ? {
              kind: 'ideation',
              id,
              sentAt,
              senderDevice,
              title: item.title,
              tree: item.tree,
              sessionId: item.sessionId,
              chatMessages: item.chatMessages,
            }
          : {
              kind: 'chat',
              id,
              sentAt,
              senderDevice,
              title: item.title,
              sessionId: item.sessionId,
              chatMessages: item.chatMessages,
            };

    set({ pushing: true });
    try {
      const status = await activeChannel.send({
        type: 'broadcast',
        event: 'remote-push',
        payload: message,
      });
      if (status !== 'ok') {
        return { ok: false, error: `Gagal mengirim ke PC (${status}). Coba lagi.` };
      }
      set({ lastPushedId: id, lastPushedAt: sentAt });
      return { ok: true, id };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal mengirim hasil ke PC.',
      };
    } finally {
      set({ pushing: false });
    }
  },

  consumeIncomingPayload: () => {
    const current = get().incomingPayload;
    if (current) {
      set({ incomingPayload: null });
    }
    return current;
  },

  clearIncomingPayload: () => set({ incomingPayload: null }),
}));
