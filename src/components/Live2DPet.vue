<template>
  <!-- Vue only owns the dialogue bubble; l2d-widget manages its own canvas+container -->
  <div
    v-if="dialogueState.visible && dialogueState.text"
    class="l2dp-bubble"
    :style="bubbleStyle"
    aria-live="polite"
  >
    <div class="bubble-name">{{ petConfig.model.displayName }}</div>
    <p class="bubble-text">{{ dialogueState.text }}</p>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { createWidget } from 'l2d-widget'
import {
  PET_CONFIG_EVENT,
  PET_CONFIG_STORAGE_KEY,
  loadPetConfig,
  pickDialogueText,
  resolvePetModelPath,
} from '@/utils/live2dPetConfig'

const PET_POSITION_STORAGE_KEY = 'live2d-pet-position'
const LONG_PRESS_MS = 260
const DOUBLE_TAP_WINDOW_MS = 260
const MOVE_THRESHOLD = 10

const petConfig = ref(loadPetConfig())

// Container size/position tracked reactively so bubble can follow
const petPos = ref({ x: 0, y: 0, width: 210, height: 280 })
const isDragging = ref(false)
const dialogueState = ref({ visible: false, text: '' })

// Runtime handles (non-reactive)
let widget = null
let containerEl = null
let canvasEl = null
let hasCustomPosition = false
let widgetToken = 0
let tapTimer = null
let bubbleTimer = null
const triggerCooldowns = new Map()

const pointerState = {
  id: null,
  pressTimer: null,
  startClientX: 0,
  startClientY: 0,
  startX: 0,
  startY: 0,
  moved: false,
}

// Bubble: appears above and to the right of the container
const bubbleStyle = computed(() => ({
  right: `${window.innerWidth - petPos.value.x - petPos.value.width + 8}px`,
  bottom: `${window.innerHeight - petPos.value.y - 12}px`,
}))

// ─── Dialogue ────────────────────────────────────────────────────────────────

function clearBubbleTimer() {
  if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = null }
}
function hideDialogue() {
  clearBubbleTimer()
  dialogueState.value = { visible: false, text: '' }
}
function showDialogue(text) {
  const content = String(text || '').trim()
  if (!content) { hideDialogue(); return }
  clearBubbleTimer()
  dialogueState.value = { visible: true, text: content }
  bubbleTimer = setTimeout(() => {
    dialogueState.value.visible = false
    bubbleTimer = null
  }, Math.min(5200, Math.max(2200, content.length * 140)))
}

// ─── Trigger engine ──────────────────────────────────────────────────────────

async function runTrigger(trigger) {
  const now = Date.now()
  const lastRun = triggerCooldowns.get(trigger.id) || 0
  if (trigger.cooldownMs > 0 && now - lastRun < trigger.cooldownMs) return false
  triggerCooldowns.set(trigger.id, now)

  const l2d = widget?.l2d
  if (l2d && trigger.useMotion) {
    try { l2d.playMotion(trigger.motionGroup, trigger.motionIndex) } catch {}
  }
  const exprId = String(trigger.expressionId || '').trim()
  if (l2d && exprId) {
    try { l2d.setExpression(/^-?\d+$/.test(exprId) ? Number(exprId) : exprId) } catch {}
  }
  const text = pickDialogueText(petConfig.value, trigger.dialogueId)
  if (text) showDialogue(text)
  return true
}

async function dispatchTriggers(eventName, { hitAreas = [] } = {}) {
  const normalized = hitAreas.map(a => String(a || '').toLowerCase())
  const matches = petConfig.value.triggers.filter(t => {
    if (!t.enabled || t.event !== eventName) return false
    if (!t.hitArea) return true
    return normalized.includes(t.hitArea.toLowerCase())
  })
  for (const t of matches) await runTrigger(t)
}

// ─── Metrics & position ──────────────────────────────────────────────────────

function getMetrics() {
  const compact = window.innerWidth <= 768 || window.matchMedia('(pointer: coarse)').matches
  const scale = compact ? petConfig.value.model.mobileScale : petConfig.value.model.desktopScale
  if (compact) return { width: 136, height: 180, scaleRatio: scale, clampGap: 8 }
  return { width: 210, height: 280, scaleRatio: scale, clampGap: 16 }
}

function clampPos(x, y, m) {
  const gap = m?.clampGap ?? 8
  const { width, height } = petPos.value
  return {
    x: Math.min(Math.max(gap, x), window.innerWidth - width - gap),
    y: Math.min(Math.max(gap, y), window.innerHeight - height - gap),
  }
}

function applyContainerPos(x, y) {
  petPos.value = { ...petPos.value, x, y }
  if (!containerEl) return
  containerEl.style.bottom = ''
  containerEl.style.right = ''
  containerEl.style.left = `${x}px`
  containerEl.style.top = `${y}px`
}

function readSavedPosition() {
  try {
    const raw = localStorage.getItem(PET_POSITION_STORAGE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw)
    return Number.isFinite(p?.x) && Number.isFinite(p?.y) ? p : null
  } catch { return null }
}

function savePosition() {
  if (!hasCustomPosition) return
  try {
    localStorage.setItem(PET_POSITION_STORAGE_KEY, JSON.stringify({
      x: Math.round(petPos.value.x),
      y: Math.round(petPos.value.y),
    }))
  } catch {}
}

// ─── Drag (on the l2d canvas) ────────────────────────────────────────────────

function clearPressTimer() {
  if (pointerState.pressTimer) { clearTimeout(pointerState.pressTimer); pointerState.pressTimer = null }
}

function handlePointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return
  pointerState.id = e.pointerId
  pointerState.startClientX = e.clientX
  pointerState.startClientY = e.clientY
  pointerState.startX = petPos.value.x
  pointerState.startY = petPos.value.y
  pointerState.moved = false
  clearPressTimer()
  pointerState.pressTimer = setTimeout(() => {
    if (pointerState.id !== e.pointerId) return
    isDragging.value = true
    if (canvasEl) canvasEl.style.cursor = 'grabbing'
    canvasEl?.setPointerCapture(e.pointerId)
  }, LONG_PRESS_MS)
}

function handlePointerMove(e) {
  if (e.pointerId !== pointerState.id) return
  const dx = e.clientX - pointerState.startClientX
  const dy = e.clientY - pointerState.startClientY
  if (Math.abs(dx) > MOVE_THRESHOLD || Math.abs(dy) > MOVE_THRESHOLD) pointerState.moved = true
  if (!isDragging.value) {
    if (pointerState.moved) clearPressTimer()
    return
  }
  const m = getMetrics()
  const { x, y } = clampPos(pointerState.startX + dx, pointerState.startY + dy, m)
  applyContainerPos(x, y)
  hasCustomPosition = true
  e.preventDefault()
}

function handlePointerUp(e) {
  if (e.pointerId !== pointerState.id) return
  const wasDragging = isDragging.value
  const moved = pointerState.moved
  clearPressTimer()
  canvasEl?.releasePointerCapture(e.pointerId)
  isDragging.value = false
  if (canvasEl) canvasEl.style.cursor = 'grab'
  pointerState.id = null

  if (wasDragging) {
    savePosition()
    dispatchTriggers('drag-end')
    return
  }

  if (!moved) {
    // Hit-area check using l2d's normalized bounds
    const bounds = widget?.l2d.getHitAreaBounds() ?? []
    const rect = canvasEl?.getBoundingClientRect()
    let hitAreas = []
    if (rect && bounds.length) {
      const nx = (e.clientX - rect.left) / rect.width
      const ny = (e.clientY - rect.top) / rect.height
      hitAreas = bounds
        .filter(b => nx >= b.x && nx <= b.x + b.w && ny >= b.y && ny <= b.y + b.h)
        .map(b => b.name)
    }

    // Double-tap detection
    if (tapTimer) {
      clearTimeout(tapTimer)
      tapTimer = null
      dispatchTriggers('pet-double-tap', { hitAreas })
    } else {
      const snapshot = hitAreas
      tapTimer = setTimeout(() => {
        tapTimer = null
        dispatchTriggers('pet-tap', { hitAreas: snapshot })
      }, DOUBLE_TAP_WINDOW_MS)
    }
  }
}

function setupCanvasListeners() {
  if (!canvasEl) return
  canvasEl.style.cursor = 'grab'
  canvasEl.addEventListener('pointerdown', handlePointerDown)
  canvasEl.addEventListener('pointermove', handlePointerMove)
  canvasEl.addEventListener('pointerup', handlePointerUp)
  canvasEl.addEventListener('pointercancel', handlePointerUp)
}

function cleanupCanvasListeners() {
  if (!canvasEl) return
  canvasEl.removeEventListener('pointerdown', handlePointerDown)
  canvasEl.removeEventListener('pointermove', handlePointerMove)
  canvasEl.removeEventListener('pointerup', handlePointerUp)
  canvasEl.removeEventListener('pointercancel', handlePointerUp)
}

// ─── Widget lifecycle ────────────────────────────────────────────────────────

async function destroyWidget() {
  cleanupCanvasListeners()
  canvasEl = null
  containerEl = null
  if (widget) {
    try { await widget.destroy() } catch {}
    widget = null
  }
}

async function initWidget() {
  const token = ++widgetToken
  await destroyWidget()
  if (token !== widgetToken) return

  const m = getMetrics()
  petPos.value = { ...petPos.value, width: m.width, height: m.height }

  const modelPath = resolvePetModelPath(petConfig.value.model.modelPath, import.meta.env.BASE_URL)

  const w = createWidget({
    model: {
      path: modelPath,
      scale: m.scaleRatio,
      tips: false,
    },
    position: 'bottom-right',
    size: { width: m.width, height: m.height },
    transitionType: 'fade',
    transitionDuration: 800,
    menus: {
      items: [
        { label: '休眠', icon: 'mdi:bed', onClick: wgt => wgt.sleep() },
      ],
    },
    primaryColor: 'rgba(96, 165, 250, 0.9)',
  })

  if (token !== widgetToken) { try { await w.destroy() } catch {}; return }

  widget = w
  canvasEl = w.l2d.getCanvas()
  containerEl = canvasEl.parentElement

  // Sync petPos with l2d's default placement (right: 0, bottom: 0)
  const defaultX = window.innerWidth - m.width
  const defaultY = window.innerHeight - m.height

  if (!hasCustomPosition) {
    const saved = readSavedPosition()
    if (saved) {
      hasCustomPosition = true
      const { x, y } = clampPos(saved.x, saved.y, m)
      applyContainerPos(x, y)
    } else {
      // Sync only; l2d already placed it at right:0, bottom:0
      petPos.value = { ...petPos.value, x: defaultX, y: defaultY }
    }
  } else {
    const { x, y } = clampPos(petPos.value.x, petPos.value.y, m)
    applyContainerPos(x, y)
  }

  setupCanvasListeners()

  // Page-load trigger after model is ready
  w.l2d.on('loaded', () => {
    if (token === widgetToken) dispatchTriggers('page-load')
  })
}

// ─── Resize & config change ──────────────────────────────────────────────────

function handleResize() {
  const m = getMetrics()
  petPos.value = { ...petPos.value, width: m.width, height: m.height }
  if (hasCustomPosition) {
    const { x, y } = clampPos(petPos.value.x, petPos.value.y, m)
    applyContainerPos(x, y)
    savePosition()
  } else {
    // Keep in sync with l2d's right:0, bottom:0
    petPos.value = {
      ...petPos.value,
      x: window.innerWidth - m.width,
      y: window.innerHeight - m.height,
    }
  }
}

function handleConfigChange() {
  triggerCooldowns.clear()
  hideDialogue()
  petConfig.value = loadPetConfig()
  initWidget()
}

function handleStorageChange(e) {
  if (e.key === PET_CONFIG_STORAGE_KEY) handleConfigChange()
}

// ─── Lifecycle ───────────────────────────────────────────────────────────────

onMounted(async () => {
  window.addEventListener('resize', handleResize)
  window.addEventListener(PET_CONFIG_EVENT, handleConfigChange)
  window.addEventListener('storage', handleStorageChange)
  try { await initWidget() } catch (err) { console.warn('[Live2DPet] init failed:', err) }
})

onBeforeUnmount(() => {
  clearBubbleTimer()
  clearPressTimer()
  if (tapTimer) { clearTimeout(tapTimer); tapTimer = null }
  window.removeEventListener('resize', handleResize)
  window.removeEventListener(PET_CONFIG_EVENT, handleConfigChange)
  window.removeEventListener('storage', handleStorageChange)
  destroyWidget()
})
</script>

<style scoped>
.l2dp-bubble {
  position: fixed;
  min-width: 140px;
  max-width: min(260px, 68vw);
  padding: 12px 14px;
  border-radius: 18px 18px 6px 18px;
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 16px 40px rgba(15, 23, 42, 0.18);
  backdrop-filter: blur(12px);
  pointer-events: none;
  z-index: 10000;
}

.l2dp-bubble::after {
  content: '';
  position: absolute;
  right: 24px;
  top: calc(100% - 1px);
  border-width: 10px 10px 0;
  border-style: solid;
  border-color: rgba(255, 255, 255, 0.96) transparent transparent;
}

.bubble-name {
  color: var(--primary, #0066cc);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.bubble-text {
  margin: 6px 0 0;
  color: var(--ink, #1d1d1f);
  font-size: 13px;
  line-height: 1.5;
}

@media (max-width: 768px) {
  .l2dp-bubble {
    max-width: min(220px, 74vw);
    padding: 10px 12px;
  }
  .bubble-text { font-size: 12px; }
}
</style>
