<script setup lang="ts">
import { computed, ref } from 'vue';
import { t } from '../i18n';
import { useChatStore } from '../stores/chat';
import { usePermissionsStore } from '../stores/permissions';
import { useStudioStore } from '../stores/studio';
import type { Track } from '../types';
import AppIcon from './AppIcon.vue';

/** The set at a glance: tracks with their colors and state, protection, and chat context. */
const emit = defineEmits<{ close: [] }>();

const studio = useStudioStore();
const permissions = usePermissionsStore();
const chat = useChatStore();

const expanded = ref<string | null>(null);

const liveSet = computed(() => studio.studio?.liveSet ?? null);
const selectedId = computed(() => studio.studio?.selectedTrackId ?? null);

const typeLabel = (track: Track) =>
  track.type === 'midi'
    ? t('inspector.midi')
    : track.type === 'audio'
      ? t('inspector.audio')
      : track.type;

async function toggle(track: Track): Promise<void> {
  expanded.value = expanded.value === track.id ? null : track.id;
  if (expanded.value) await studio.loadTrack(track.id);
}

async function protect(track: Track): Promise<void> {
  await permissions.protect(track, !track.locked);
  await studio.refreshStudio();
}

function useAsContext(track: Track): void {
  chat.contextTrackId = chat.contextTrackId === track.id ? null : track.id;
}
</script>

<template>
  <aside class="inspector" :aria-label="t('inspector.title')">
    <header class="head">
      <h2>{{ t('inspector.title') }}</h2>
      <button
        type="button"
        class="quiet icon"
        :aria-label="t('inspector.close')"
        @click="emit('close')"
      >
        <AppIcon name="close" />
      </button>
    </header>

    <p v-if="!studio.status.connected" class="muted small">{{ t('inspector.disconnected') }}</p>

    <template v-else>
      <p v-if="liveSet" class="small muted">
        {{ t('inspector.summary', { tracks: studio.tracks.length, scenes: liveSet.sceneCount }) }}
      </p>

      <ul class="tracks">
        <li
          v-for="track in studio.tracks"
          :key="track.id"
          :class="{ selected: track.id === selectedId, context: track.id === chat.contextTrackId }"
        >
          <div class="track-row">
            <span class="color" :style="{ background: track.color ?? 'var(--line-strong)' }" />
            <button
              type="button"
              class="quiet name"
              :aria-expanded="expanded === track.id"
              @click="toggle(track)"
            >
              <span class="title">{{ track.name }}</span>
              <span class="small muted">
                {{ typeLabel(track)
                }}<template v-if="track.instruments.length">
                  · {{ track.instruments.join(', ') }}</template
                >
              </span>
            </button>
            <span class="flags" aria-hidden="true">
              <span v-if="track.mute" class="flag" :title="t('inspector.muted')">M</span>
              <span v-if="track.solo" class="flag solo" :title="t('inspector.soloed')">S</span>
              <span v-if="track.arm" class="flag arm" :title="t('inspector.armed')">●</span>
            </span>
            <span class="visually-hidden">
              {{ track.mute ? t('inspector.muted') : '' }}
              {{ track.solo ? t('inspector.soloed') : '' }}
              {{ track.arm ? t('inspector.armed') : '' }}
            </span>
            <span v-if="track.locked" class="pill protected">
              <AppIcon name="shield" /> {{ t('inspector.protected') }}
            </span>
          </div>

          <div v-if="expanded === track.id" class="details">
            <template v-if="studio.trackDetails[track.id]">
              <p class="small">
                <strong>{{ t('inspector.clips') }}:</strong>
                <template v-if="studio.trackDetails[track.id]?.clips.length">
                  {{
                    studio.trackDetails[track.id]?.clips
                      .map((clip) =>
                        t('inspector.clipAt', {
                          scene: clip.slotIndex + 1,
                          name: clip.name || t('inspector.untitled'),
                        }),
                      )
                      .join(' · ')
                  }}
                </template>
                <span v-else class="muted">{{ t('inspector.noClips') }}</span>
              </p>
              <p class="small">
                <strong>{{ t('inspector.devices') }}:</strong>
                {{
                  studio.trackDetails[track.id]?.devices.map((device) => device.name).join(', ') ||
                  t('inspector.noDevices')
                }}
              </p>
            </template>
            <div class="row">
              <button type="button" class="small" @click="useAsContext(track)">
                {{
                  track.id === chat.contextTrackId
                    ? t('inspector.removeContext')
                    : t('inspector.useInChat')
                }}
              </button>
              <button type="button" class="small" @click="protect(track)">
                <AppIcon name="shield" />
                {{ track.locked ? t('inspector.unprotect') : t('inspector.protect') }}
              </button>
            </div>
            <p v-if="track.locked" class="small muted">{{ t('inspector.protectedHint') }}</p>
          </div>
        </li>
      </ul>

      <p v-if="liveSet?.returnTracks.length" class="small muted">
        {{ t('inspector.returns') }}:
        {{ liveSet.returnTracks.map((entry) => entry.name).join(', ') }}
      </p>
      <p v-if="permissions.view?.policy.lockedTracks.length" class="small muted">
        {{ t('inspector.protectedCount', { n: permissions.view.policy.lockedTracks.length }) }}
      </p>
    </template>
  </aside>
</template>

<style scoped>
.inspector {
  display: grid;
  align-content: start;
  gap: var(--space-3);
  padding: var(--space-4);
  overflow-y: auto;
  border-left: 1px solid var(--line);
  background: var(--surface);
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tracks {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tracks li {
  border-radius: var(--radius-s);
}

.tracks li.selected {
  background: var(--surface-2);
}

.tracks li.context {
  box-shadow: inset 0 0 0 1px var(--ink-2);
}

.track-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 2px var(--space-1);
}

.color {
  width: 6px;
  align-self: stretch;
  min-height: 28px;
  border-radius: 3px;
  flex: none;
}

.name {
  flex: 1;
  min-width: 0;
  display: grid;
  justify-items: start;
  justify-content: stretch;
  gap: 0;
  height: auto;
  padding: 4px 6px;
  text-align: left;
}

.name .title,
.name .small {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.flags {
  display: flex;
  gap: 2px;
}

.flag {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  background: var(--surface-2);
  font-size: 10px;
  font-weight: 700;
}

.flag.solo {
  background: var(--attention-soft);
  color: var(--attention);
}

.flag.arm {
  color: var(--danger);
}

.protected {
  gap: 4px;
}

.protected :deep(.icon) {
  width: 12px;
  height: 12px;
}

.details {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3) var(--space-3) 18px;
}
</style>
