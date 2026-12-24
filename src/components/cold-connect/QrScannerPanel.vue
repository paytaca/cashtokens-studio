<template>
  <div class="qr-scanner-panel column items-stretch">
    <div class="qr-scanner-frame relative-position overflow-hidden rounded-borders bg-black">
      <video ref="videoEl" class="qr-scanner-video absolute-full" autoplay playsinline muted />

      <template v-if="status === 'active'">
        <div class="qr-scanner-overlay absolute-full" aria-hidden="true">
          <div class="qr-scanner-cutout">
            <span class="qr-corner qr-corner--tl" />
            <span class="qr-corner qr-corner--tr" />
            <span class="qr-corner qr-corner--bl" />
            <span class="qr-corner qr-corner--br" />
            <span class="qr-scanner-line" />
          </div>
        </div>

        <div v-if="torchSupported || hasMultipleCameras"
          class="qr-scanner-controls absolute-bottom row items-center justify-center q-gutter-sm q-pb-sm">
          <q-btn v-if="torchSupported" round dense unelevated
            :color="torchOn ? 'primary' : 'grey-9'" text-color="white"
            :icon="torchOn ? 'flashlight_on' : 'flashlight_off'"
            :aria-label="torchOn ? t('coldConnect.scanner.torchDisable') : t('coldConnect.scanner.torchEnable')"
            @click="toggleTorch">
            <q-tooltip>{{ torchOn ? t('coldConnect.scanner.torchDisable') : t('coldConnect.scanner.torchEnable') }}</q-tooltip>
          </q-btn>
          <q-btn v-if="hasMultipleCameras" round dense unelevated color="grey-9" text-color="white"
            icon="cameraswitch" :aria-label="t('coldConnect.scanner.switchCamera')" @click="cycleCamera">
            <q-tooltip>{{ t('coldConnect.scanner.switchCamera') }}</q-tooltip>
          </q-btn>
        </div>
      </template>

      <div v-else-if="status === 'starting'"
        class="qr-scanner-state absolute-full column flex-center q-gutter-sm text-grey-4">
        <q-spinner color="primary" size="32px" />
        <div class="text-caption">{{ t('coldConnect.scanner.starting') }}</div>
      </div>

      <div v-else-if="status === 'error'"
        class="qr-scanner-state absolute-full column flex-center q-pa-md text-center">
        <q-icon name="videocam_off" size="32px" color="grey-5" />
        <div class="text-body2 text-grey-3 q-mt-xs">{{ errorText }}</div>
        <q-btn unelevated no-caps color="primary" text-color="white" icon="refresh"
          :label="t('coldConnect.scanner.tryAgain')" class="q-mt-sm" @click="restart" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DecodeHintType } from '@zxing/library'

interface ScannerControls {
  stop: () => void
  switchTorch?: (onOff: boolean) => Promise<void>
}

type ScannerStatus = 'idle' | 'starting' | 'active' | 'error'
type CameraErrorKind = 'insecure' | 'permission' | 'notFound' | 'busy' | 'unsupported' | 'unknown'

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

const { t } = useI18n()

const videoEl = ref<HTMLVideoElement | null>(null)
const status = ref<ScannerStatus>('idle')
const errorKind = ref<CameraErrorKind>('unknown')
const torchSupported = ref(false)
const torchOn = ref(false)
const videoDevices = ref<MediaDeviceInfo[]>([])
const selectedDeviceId = ref<string | null>(null)
const facingMode = ref<'environment' | 'user'>('environment')

let controls: ScannerControls | null = null
let startToken = 0
let lastValue = ''
let lastEmittedAt = 0

const hasMultipleCameras = computed(() => videoDevices.value.length > 1)

const errorText = computed(() => {
  switch (errorKind.value) {
    case 'insecure':
      return t('coldConnect.scanner.insecureContext')
    case 'permission':
      return t('coldConnect.scanner.permissionDenied')
    case 'notFound':
      return t('coldConnect.scanner.notFound')
    case 'busy':
      return t('coldConnect.scanner.busy')
    case 'unsupported':
      return t('coldConnect.scanner.unsupported')
    default:
      return t('coldConnect.scanner.unknownError')
  }
})

const classifyCameraError = (error: unknown): CameraErrorKind => {
  if (typeof window !== 'undefined' && window.isSecureContext === false) return 'insecure'
  const name = error instanceof Error ? error.name : (error as { name?: string } | null)?.name
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'permission'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'notFound'
    case 'NotReadableError':
    case 'TrackStartError':
      return 'busy'
    default:
      return 'unknown'
  }
}

const stopScanner = () => {
  startToken++
  if (controls) {
    try {
      void Promise.resolve(controls.stop()).catch(() => {
        // Ignore teardown errors from an already-stopped stream.
      })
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
  torchSupported.value = false
  torchOn.value = false
}

const refreshVideoDevices = async () => {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    videoDevices.value = devices.filter((device) => device.kind === 'videoinput')
  } catch {
    videoDevices.value = []
  }
}

const startScanner = async () => {
  stopScanner()
  if (!props.active || !videoEl.value) {
    status.value = 'idle'
    return
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
    errorKind.value =
      typeof window !== 'undefined' && window.isSecureContext === false ? 'insecure' : 'unsupported'
    status.value = 'error'
    emit('error', new Error('Camera API unavailable'))
    return
  }

  status.value = 'starting'
  const token = ++startToken
  try {
    const [{ BrowserQRCodeReader }, { BarcodeFormat, DecodeHintType: HintType }] = await Promise.all([
      import('@zxing/browser'),
      import('@zxing/library')
    ])
    if (token !== startToken || !props.active || !videoEl.value) return
    const hints = new Map<DecodeHintType, unknown>()
    hints.set(HintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE])
    hints.set(HintType.TRY_HARDER, true)
    const reader = new BrowserQRCodeReader(hints, {
      delayBetweenScanAttempts: 110,
      delayBetweenScanSuccess: 140,
      tryPlayVideoTimeout: 6000
    })
    const constraints: MediaStreamConstraints = {
      audio: false,
      video: selectedDeviceId.value
        ? {
            deviceId: { exact: selectedDeviceId.value },
            width: { ideal: 1280 },
            height: { ideal: 1280 }
          }
        : {
            facingMode: { ideal: facingMode.value },
            width: { ideal: 1280 },
            height: { ideal: 1280 }
          }
    }
    const started = await reader.decodeFromConstraints(constraints, videoEl.value, (result) => {
      if (!result) return
      const value = result.getText()
      const now = Date.now()
      if (value === lastValue && now - lastEmittedAt < 300) return
      lastValue = value
      lastEmittedAt = now
      emit('detected', value)
    })
    if (token !== startToken) {
      try {
        void Promise.resolve(started.stop()).catch(() => {
          // Ignore teardown errors from a superseded start.
        })
      } catch {
        // Ignore teardown errors from a superseded start.
      }
      return
    }
    controls = started
    torchSupported.value = typeof started.switchTorch === 'function'
    torchOn.value = false
    status.value = 'active'
    void videoEl.value?.play().catch(() => {
      // The reader already starts playback; ignore redundant play rejections.
    })
    void refreshVideoDevices()
  } catch (error) {
    if (token !== startToken) return
    stopScanner()
    errorKind.value = classifyCameraError(error)
    status.value = 'error'
    emit('error', error)
  }
}

const restart = () => {
  void startScanner()
}

const toggleTorch = async () => {
  if (!controls?.switchTorch) return
  const next = !torchOn.value
  try {
    await controls.switchTorch(next)
    torchOn.value = next
  } catch {
    torchSupported.value = false
    torchOn.value = false
  }
}

const cycleCamera = () => {
  if (videoDevices.value.length > 1) {
    const stream = videoEl.value?.srcObject as MediaStream | null
    const activeDeviceId = stream?.getVideoTracks()[0]?.getSettings().deviceId
    const currentIndex = videoDevices.value.findIndex((device) => device.deviceId === activeDeviceId)
    selectedDeviceId.value = videoDevices.value[(currentIndex + 1) % videoDevices.value.length].deviceId
  } else {
    selectedDeviceId.value = null
    facingMode.value = facingMode.value === 'environment' ? 'user' : 'environment'
  }
  void startScanner()
}

watch(
  () => props.active,
  (active) => {
    if (active) void startScanner()
    else {
      stopScanner()
      status.value = 'idle'
    }
  }
)

onMounted(() => {
  if (props.active) void startScanner()
})

onBeforeUnmount(stopScanner)

defineExpose({ restart })
</script>

<style scoped>
.qr-scanner-panel {
  width: 100%;
  min-width: 0;
}

.qr-scanner-frame {
  position: relative;
  width: 100%;
  max-width: 400px;
  height: min(52vh, 400px);
  min-height: 260px;
  margin-inline: auto;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #070f18;
}

.qr-scanner-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  background: #070f18;
}

.qr-scanner-overlay {
  pointer-events: none;
}

.qr-scanner-cutout {
  position: absolute;
  inset: 0;
  margin: auto;
  width: 68%;
  height: 68%;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.55);
}

.qr-corner {
  position: absolute;
  width: 26px;
  height: 26px;
  border: 0 solid var(--q-primary);
}

.qr-corner--tl {
  top: -1px;
  left: -1px;
  border-top-width: 3px;
  border-left-width: 3px;
  border-top-left-radius: 18px;
}

.qr-corner--tr {
  top: -1px;
  right: -1px;
  border-top-width: 3px;
  border-right-width: 3px;
  border-top-right-radius: 18px;
}

.qr-corner--bl {
  bottom: -1px;
  left: -1px;
  border-bottom-width: 3px;
  border-left-width: 3px;
  border-bottom-left-radius: 18px;
}

.qr-corner--br {
  bottom: -1px;
  right: -1px;
  border-bottom-width: 3px;
  border-right-width: 3px;
  border-bottom-right-radius: 18px;
}

.qr-scanner-line {
  position: absolute;
  left: 10px;
  right: 10px;
  top: 0;
  height: 2px;
  border-radius: 999px;
  background: linear-gradient(90deg, transparent, var(--q-primary), transparent);
  box-shadow: 0 0 8px var(--q-primary);
  animation: qr-scan 2.4s ease-in-out infinite alternate;
}

.qr-scanner-controls {
  z-index: 1;
}

.qr-scanner-state {
  background: rgba(0, 0, 0, 0.6);
}

@keyframes qr-scan {
  0% {
    top: 0;
    opacity: 0;
  }
  10% {
    opacity: 1;
  }
  90% {
    opacity: 1;
  }
  100% {
    top: calc(100% - 2px);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .qr-scanner-line {
    animation: none;
    top: 50%;
  }
}
</style>
