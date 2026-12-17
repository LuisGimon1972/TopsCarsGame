<template>
  <div
    class="controls-bar row items-end justify-between q-px-md q-py-sm select-none"
    @contextmenu.prevent
    @pointerdown="onBarPointerDown"
    @pointermove="onBarPointerMove"
  >
    <!-- Direção (Esquerda / Direita) -->
    <div class="controls-group row items-end">
      <div class="column items-center">
        <button
          :ref="setBtnRef('turnLeft')"
          type="button"
          tabindex="-1"
          data-action="turnLeft"
          aria-label="Virar à esquerda"
          class="control-btn control-btn--lg control-btn--steer"
        >
          <q-icon name="arrow_back" class="control-icon control-icon--lg" />
        </button>
        <span class="control-label">ESQ</span>
      </div>

      <div class="column items-center">
        <button
          :ref="setBtnRef('turnRight')"
          type="button"
          tabindex="-1"
          data-action="turnRight"
          aria-label="Virar à direita"
          class="control-btn control-btn--lg control-btn--steer"
        >
          <q-icon name="arrow_forward" class="control-icon control-icon--lg" />
        </button>
        <span class="control-label">DIR</span>
      </div>
    </div>

    <!-- Ações (Turbo, Freio/Ré, Acelerar) -->
    <div class="controls-group row items-end">
      <div class="column items-center">
        <button
          :ref="setBtnRef('boost')"
          type="button"
          tabindex="-1"
          data-action="boost"
          aria-label="Turbo"
          class="control-btn control-btn--md control-btn--boost"
        >
          <q-icon name="bolt" class="control-icon control-icon--md" />
        </button>
        <span class="control-label">TURBO</span>
      </div>

      <div class="column items-center">
        <button
          :ref="setBtnRef('brake')"
          type="button"
          tabindex="-1"
          data-action="brake"
          aria-label="Freio"
          class="control-btn control-btn--md control-btn--brake"
        >
          <q-icon name="arrow_downward" class="control-icon control-icon--md" />
        </button>
        <span class="control-label">FREIO</span>
      </div>

      <div class="column items-center">
        <button
          :ref="setBtnRef('accelerate')"
          type="button"
          tabindex="-1"
          data-action="accelerate"
          aria-label="Acelerar"
          class="control-btn control-btn--lg control-btn--accel"
        >
          <q-icon name="arrow_upward" class="control-icon control-icon--lg" />
        </button>
        <span class="control-label">ACELERAR</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue';
import type { DrivingInput } from '../engine/PhysicsStep';

const props = withDefaults(
  defineProps<{
    enableKeyboard?: boolean;
  }>(),
  {
    enableKeyboard: true,
  },
);

const emit = defineEmits<{
  'input-change': [patch: Partial<DrivingInput>];
}>();

const currentInput: DrivingInput = {
  accelerate: false,
  brake: false,
  turnLeft: false,
  turnRight: false,
  boost: false,
};

const activePointers = new Map<number, keyof DrivingInput>();

const keySets: Record<keyof DrivingInput, Set<string>> = {
  accelerate: new Set<string>(),
  brake: new Set<string>(),
  turnLeft: new Set<string>(),
  turnRight: new Set<string>(),
  boost: new Set<string>(),
};

const btnRefs: Partial<Record<keyof DrivingInput, HTMLButtonElement | null>> = {};

function setBtnRef(action: keyof DrivingInput) {
  return (el: unknown) => {
    btnRefs[action] = el instanceof HTMLButtonElement ? el : null;
  };
}

function isActionHeldByPointer(action: keyof DrivingInput): boolean {
  for (const heldAction of activePointers.values()) {
    if (heldAction === action) return true;
  }
  return false;
}

function syncAction(key: keyof DrivingInput): void {
  const nextVal = isActionHeldByPointer(key) || keySets[key].size > 0;
  if (currentInput[key] === nextVal) return;

  currentInput[key] = nextVal;
  btnRefs[key]?.classList.toggle('is-pressed', nextVal);
  emit('input-change', { [key]: nextVal });
}

function syncAll(): void {
  (Object.keys(currentInput) as (keyof DrivingInput)[]).forEach(syncAction);
}

function releaseKeyboard(): void {
  (Object.keys(keySets) as (keyof DrivingInput)[]).forEach((key) => {
    keySets[key].clear();
    syncAction(key);
  });
}

function releaseAll(): void {
  activePointers.clear();
  releaseKeyboard();
}

function onBarPointerDown(e: PointerEvent): void {
  const target = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-action]');
  const action = target?.dataset.action as keyof DrivingInput | undefined;
  if (!action) return;

  e.preventDefault();
  activePointers.set(e.pointerId, action);
  syncAction(action);
}

function onBarPointerMove(e: PointerEvent): void {
  if (!activePointers.has(e.pointerId)) return;

  const prevAction = activePointers.get(e.pointerId)!;
  const elUnderPointer = document.elementFromPoint(e.clientX, e.clientY);
  const btn = elUnderPointer?.closest<HTMLButtonElement>('[data-action]');
  const nextAction = btn?.dataset.action as keyof DrivingInput | undefined;

  if (nextAction !== prevAction) {
    if (nextAction) {
      activePointers.set(e.pointerId, nextAction);
    } else {
      activePointers.delete(e.pointerId);
    }
    syncAction(prevAction);
    if (nextAction) {
      syncAction(nextAction);
    }
  }
}

function onGlobalPointerEnd(e: PointerEvent): void {
  const action = activePointers.get(e.pointerId);
  if (!action) return;

  activePointers.delete(e.pointerId);
  syncAction(action);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function resolveActionFromEvent(e: KeyboardEvent): keyof DrivingInput | null {
  const code = e.code || e.key;

  if (code === 'ArrowUp' || code === 'KeyW') {
    return 'accelerate';
  }

  if (code === 'ArrowDown' || code === 'KeyS') {
    return 'brake';
  }

  if (code === 'ArrowLeft' || code === 'KeyA') {
    return 'turnLeft';
  }

  if (code === 'ArrowRight' || code === 'KeyD') {
    return 'turnRight';
  }

  if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'Space') {
    return 'boost';
  }

  return null;
}

function normalizeKeyToken(e: KeyboardEvent): string {
  return e.code || e.key;
}

function handleKeyDown(e: KeyboardEvent): void {
  if (!props.enableKeyboard || isEditableTarget(e.target)) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;

  const action = resolveActionFromEvent(e);
  if (!action) return;

  e.preventDefault();
  if (e.repeat) return;

  keySets[action].add(normalizeKeyToken(e));
  syncAction(action);
}

function handleKeyUp(e: KeyboardEvent): void {
  const action = resolveActionFromEvent(e);
  if (!action) return;

  keySets[action].delete(normalizeKeyToken(e));
  syncAction(action);
}

function handleVisibilityChange(): void {
  if (document.hidden) {
    releaseAll();
  }
}

watch(
  () => props.enableKeyboard,
  (enabled) => {
    if (!enabled) {
      releaseKeyboard();
    }
  },
);

onMounted(() => {
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('keydown', handleKeyDown, { passive: false });
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('pointerup', onGlobalPointerEnd);
  window.addEventListener('pointercancel', onGlobalPointerEnd);
  syncAll();
});

onBeforeUnmount(() => {
  releaseAll();
  window.removeEventListener('blur', releaseAll);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('keyup', handleKeyUp);
  window.removeEventListener('pointerup', onGlobalPointerEnd);
  window.removeEventListener('pointercancel', onGlobalPointerEnd);
});
</script>

<style scoped>
.controls-bar {
  width: 100%;
  gap: 12px;
  touch-action: none;
  background: rgba(15, 23, 42, 0.9);
  border-top: 1px solid rgba(148, 163, 184, 0.2);
  padding-bottom: calc(10px + env(safe-area-inset-bottom, 0px));
}

.controls-group {
  gap: 14px;
}

.control-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  will-change: transform, background-color;
  transition:
    transform 0.04s linear,
    background-color 0.04s linear;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
}

.control-btn--lg {
  width: 60px;
  height: 60px;
}

.control-btn--md {
  width: 48px;
  height: 48px;
}

.control-icon--lg {
  font-size: 28px;
}

.control-icon--md {
  font-size: 24px;
}

.control-btn--steer {
  background: #212121;
  color: #ffffff;
}
.control-btn--steer.is-pressed {
  background: #ffb300;
  color: #212121;
}

.control-btn--boost {
  background: #ff8f00;
  color: #212121;
}
.control-btn--boost.is-pressed {
  background: #ffca28;
  color: #111827;
}

.control-btn--brake {
  background: #424242;
  color: #ffffff;
}
.control-btn--brake.is-pressed {
  background: #d32f2f;
  color: #ffffff;
}

.control-btn--accel {
  background: #21ba45;
  color: #ffffff;
}
.control-btn--accel.is-pressed {
  background: #7cb342;
  color: #ffffff;
}

.control-btn.is-pressed {
  transform: scale(0.92);
  box-shadow: 0 0 16px rgba(250, 204, 21, 0.45);
}

.control-label {
  margin-top: 4px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #cbd5e1;
  pointer-events: none;
  white-space: nowrap;
}

/* Tablet (600px a 1024px) */
@media (min-width: 600px) and (max-width: 1024px) {
  .controls-bar {
    padding-left: 24px;
    padding-right: 24px;
    padding-top: 12px;
    padding-bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  }

  .controls-group {
    gap: 20px;
  }

  .control-btn--lg {
    width: 68px;
    height: 68px;
  }

  .control-btn--md {
    width: 54px;
    height: 54px;
  }

  .control-icon--lg {
    font-size: 30px;
  }

  .control-icon--md {
    font-size: 26px;
  }

  .control-label {
    font-size: 11px;
  }
}

/* Mobile retrato (até 599px) */
@media (max-width: 599px) {
  .controls-bar {
    padding-left: 10px;
    padding-right: 10px;
    padding-top: 8px;
    padding-bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    gap: 8px;
  }

  .controls-group {
    gap: 8px;
  }

  .control-btn--lg {
    width: 54px;
    height: 54px;
  }

  .control-btn--md {
    width: 42px;
    height: 42px;
  }

  .control-icon--lg {
    font-size: 24px;
  }

  .control-icon--md {
    font-size: 20px;
  }

  .control-label {
    font-size: 9px;
    letter-spacing: 0.03em;
  }
}

/* Telas muito estreitas (ex.: 320px - 360px) */
@media (max-width: 360px) {
  .controls-group {
    gap: 6px;
  }

  .control-btn--lg {
    width: 48px;
    height: 48px;
  }

  .control-btn--md {
    width: 38px;
    height: 38px;
  }

  .control-icon--lg {
    font-size: 22px;
  }

  .control-icon--md {
    font-size: 18px;
  }
}

/* Mobile em orientação paisagem (telas baixas) */
@media (max-height: 460px) and (orientation: landscape) {
  .controls-bar {
    padding-top: 4px;
    padding-bottom: calc(6px + env(safe-area-inset-bottom, 0px));
  }

  .control-btn--lg {
    width: 46px;
    height: 46px;
  }

  .control-btn--md {
    width: 38px;
    height: 38px;
  }

  .control-icon--lg {
    font-size: 22px;
  }

  .control-icon--md {
    font-size: 18px;
  }

  .control-label {
    margin-top: 2px;
    font-size: 9px;
  }
}
</style>
