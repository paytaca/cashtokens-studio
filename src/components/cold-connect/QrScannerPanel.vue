<template>
  <div class="qr-scanner-panel column items-stretch">
    <div class="qr-scanner-frame rounded-borders overflow-hidden bg-dark">
      <video ref="videoEl" class="qr-scanner-video full-width" playsinline muted />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

interface ScannerControls {
  stop: () => void
}

const props = withDefaults(
  defineProps<{
    active?: boolean
  }>(),
  {
    active: true
  }
)

const emit = defineEmits<{
  (event: 'detected', value: string): void
  (event: 'error', error: unknown): void
}>()

const videoEl = ref<HTMLVideoElement | null>(null)
let controls: ScannerControls | null = null
let startToken = 0
let lastValue = ''
let lastEmittedAt = 0

const stopScanner = () => {
  startToken++
  if (controls) {
    try {
      controls.stop()
    } catch {
      // The scanner may already have been stopped by a stream error.
    }
    controls = null
  }
  const video = videoEl.value
  if (video?.srcObject) {
    const stream = video.srcObject as MediaStream
    stream.getTracks().forEach((track) => track.stop())
    video.srcObject = null
  }
}

const startScanner = async () => {
  stopScanner()
  if (!props.active || !videoEl.value || typeof navigator === 'undefined' || !navigator.mediaDevices) {
    return
  }
  const token = ++startToken
  try {
    const { BrowserQRCodeReader } = await import('@zxing/browser')
    if (token !== startToken || !props.active || !videoEl.value) return
    const reader = new BrowserQRCodeReader()
    const started = await reader.decodeFromConstraints(
      { video: { facingMode: { ideal: 'environment' } } },
      videoEl.value,
      (result) => {
        if (!result) return
        const value = result.getText()
        const now = Date.now()
        if (value === lastValue && now - lastEmittedAt < 300) return
        lastValue = value
        lastEmittedAt = now
        emit('detected', value)
      }
    )
    if (token !== startToken) {
      started.stop()
      return
    }
    controls = started
  } catch (error) {
    if (token === startToken) emit('error', error)
  }
}

watch(
  () => props.active,
  (active) => {
    if (active) void startScanner()
    else stopScanner()
  }
)

onMounted(() => {
  if (props.active) void startScanner()
})

onBeforeUnmount(stopScanner)
</script>

<style scoped>
.qr-scanner-frame {
  width: 100%;
  min-height: 240px;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.qr-scanner-video {
  display: block;
  max-height: 320px;
  object-fit: cover;
}
</style>
