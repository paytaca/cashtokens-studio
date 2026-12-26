<template>
  <q-dialog :model-value="show" persistent transition-show="scale" transition-hide="scale">
    <q-card class="cold-signing-card bg-dark text-grey-2">
      <q-card-section class="row items-start no-wrap q-pb-sm">
        <div class="col">
          <div class="text-h6 text-white">{{ t('coldConnect.signing.title') }}</div>
          <div class="text-caption text-grey-5 q-mt-xs">{{ phaseSubtitle }}</div>
        </div>
        <q-btn flat dense round icon="close" color="grey-5" :aria-label="t('coldConnect.signing.cancel')"
          @click="cancel">
          <q-tooltip>{{ t('coldConnect.signing.cancel') }}</q-tooltip>
        </q-btn>
      </q-card-section>

      <q-separator dark />

      <q-card-section>
        <!-- Preparing the PSBT -->
        <div v-if="phase === 'preparing'" class="column items-center q-pa-xl q-gutter-md">
          <q-spinner-dots color="primary" size="42px" />
          <div class="text-body2 text-grey-4 text-center">{{ t('coldConnect.signing.preparing') }}</div>
        </div>

        <!-- Unsigned PSBT QR -->
        <template v-else-if="phase === 'display'">
          <div class="column items-center">
            <q-banner v-if="qrError" class="bg-red-9 text-white rounded-borders full-width">
              <template #avatar><q-icon name="error_outline" /></template>
              {{ t('coldConnect.signing.qrError') }}
            </q-banner>
            <QrCanvas v-else-if="frame" :value="frame" :size="qrSize" />
            <div v-if="fragmentCount > 0" class="text-caption text-grey-5 q-mt-sm">
              {{ t('coldConnect.signing.frameStatus', { current: frameNumber, total: fragmentCount }) }}
            </div>
            <div class="text-caption text-grey-5 q-mt-xs text-center">
              {{ t('coldConnect.signing.scanHint') }}
            </div>
            <q-btn class="q-mt-md" outline no-caps color="grey-4" icon="content_copy"
              :label="t('coldConnect.signing.copyBase64')" :disable="!psbtBase64" @click="copyBase64" />
          </div>

          <div class="row q-col-gutter-sm q-mt-md">
            <div class="col-12 col-sm-6">
              <div class="text-caption text-grey-5 q-mb-xs">{{ t('coldConnect.signing.density.label') }}</div>
              <q-btn-toggle v-model="fragmentSize" :options="densityOptions" spread no-caps unelevated
                color="grey-9" text-color="grey-3" toggle-color="primary" toggle-text-color="white"
                class="full-width" />
            </div>
            <div class="col-12 col-sm-6">
              <div class="text-caption text-grey-5 q-mb-xs">{{ t('coldConnect.signing.speed.label') }}</div>
              <q-btn-toggle v-model="speed" :options="speedOptions" spread no-caps unelevated
                color="grey-9" text-color="grey-3" toggle-color="primary" toggle-text-color="white"
                class="full-width" />
            </div>
          </div>

          <q-btn class="full-width q-mt-md" color="primary" text-color="white" size="lg" no-caps
            icon="qr_code_scanner" :label="t('coldConnect.signing.scanSigned')" @click="emit('scan-signed')" />
        </template>

        <!-- Multi-part / single-part scanner -->
        <template v-else-if="phase === 'scanning'">
          <div class="column items-stretch q-gutter-md">
            <div class="text-body2 text-grey-3 text-center">{{ t('coldConnect.signing.scanningHint') }}</div>
            <QrScannerPanel :active="show && phase === 'scanning'" @detected="onDetected" />
            <ScanProgress :seen="scanProgress.seenParts" :total="scanProgress.totalParts"
              :percent="scanProgress.percent" />

            <q-expansion-item v-model="pasteExpanded" icon="content_paste" dark
              :label="t('coldConnect.signing.pasteFallback')" header-class="text-grey-3"
              class="full-width bg-grey-10 rounded-borders">
              <q-card-section>
                <q-input v-model="pasteText" dark filled type="textarea" autogrow input-class="text-caption"
                  :placeholder="t('coldConnect.signing.pastePlaceholder')" />
                <q-btn class="full-width q-mt-sm" unelevated no-caps color="primary" text-color="white"
                  icon="send" :label="t('coldConnect.signing.submitPasted')" :disable="!pasteText.trim()"
                  @click="submitPasted" />
              </q-card-section>
            </q-expansion-item>

            <div class="row justify-center q-gutter-sm">
              <q-btn outline no-caps color="grey-4" icon="qr_code_2" :label="t('coldConnect.signing.backToQr')"
                @click="emit('back-to-qr')" />
              <q-btn flat no-caps color="grey-5" :label="t('coldConnect.signing.cancel')" @click="cancel" />
            </div>
          </div>
        </template>

        <!-- Validating signatures -->
        <div v-else-if="phase === 'validating'" class="column items-center q-pa-xl q-gutter-md">
          <q-spinner-dots color="primary" size="42px" />
          <div class="text-body2 text-grey-4 text-center">{{ t('coldConnect.signing.validating') }}</div>
        </div>

        <!-- Partially signed: threshold not met yet -->
        <template v-else-if="phase === 'partial'">
          <q-banner class="bg-orange-9 text-white rounded-borders">
            <template #avatar><q-icon name="hourglass_bottom" /></template>
            <div class="text-subtitle2">{{ t('coldConnect.signing.partialTitle') }}</div>
            <div class="text-caption">{{ t('coldConnect.signing.partialHint') }}</div>
          </q-banner>

          <q-list v-if="partialStatuses.length" dense dark class="bg-grey-10 rounded-borders q-mt-md">
            <q-item v-for="status in partialStatuses" :key="status.index" class="q-px-sm">
              <q-item-section>
                <q-item-label class="text-grey-2">
                  {{ t('coldConnect.signing.inputLabel', { number: status.index + 1 }) }}
                </q-item-label>
                <q-item-label caption class="text-grey-5">
                  {{ t('coldConnect.signing.signaturesProgress', {
                    collected: status.collected,
                    required: status.required
                  }) }}
                </q-item-label>
              </q-item-section>
              <q-item-section side>
                <q-badge :color="status.valid ? 'green-9' : 'orange-9'" text-color="white"
                  :label="status.valid ? t('coldConnect.signing.ready') : t('coldConnect.signing.incomplete')" />
              </q-item-section>
            </q-item>
          </q-list>

          <div class="row q-gutter-sm q-mt-md">
            <q-btn unelevated no-caps color="primary" text-color="white" icon="download"
              :label="t('coldConnect.signing.exportPartial')" :disable="!partialPsbtBase64"
              @click="exportPartial" />
            <q-btn outline no-caps color="grey-4" icon="content_copy"
              :label="t('coldConnect.signing.copyPartialBase64')" :disable="!partialPsbtBase64"
              @click="copyPartial(false)" />
            <q-btn outline no-caps color="grey-4" icon="data_object"
              :label="t('coldConnect.signing.copyPartialHex')" :disable="!partialPsbtBase64"
              @click="copyPartial(true)" />
            <q-btn outline no-caps color="primary" icon="qr_code_scanner"
              :label="t('coldConnect.signing.scanMore')" @click="emit('scan-signed')" />
            <q-btn flat no-caps color="grey-5" :label="t('coldConnect.signing.cancel')" @click="cancel" />
          </div>

          <q-expansion-item v-model="partialQrExpanded" icon="qr_code_2" dark
            :label="t('coldConnect.signing.exportPartialQr')" header-class="text-grey-3"
            class="full-width bg-grey-10 rounded-borders q-mt-md">
            <q-card-section class="column items-center q-gutter-sm">
              <q-banner v-if="qrError" class="bg-red-9 text-white rounded-borders full-width">
                <template #avatar><q-icon name="error_outline" /></template>
                {{ t('coldConnect.signing.qrError') }}
              </q-banner>
              <QrCanvas v-else-if="frame" :value="frame" :size="partialQrSize" />
              <div v-if="fragmentCount > 0" class="text-caption text-grey-5">
                {{ t('coldConnect.signing.frameStatus', { current: frameNumber, total: fragmentCount }) }}
              </div>
              <div class="text-caption text-grey-5 text-center">
                {{ t('coldConnect.signing.partialQrHint') }}
              </div>
            </q-card-section>
          </q-expansion-item>
        </template>

        <!-- Validation / scan errors -->
        <template v-else-if="phase === 'error'">
          <q-banner class="bg-red-9 text-white rounded-borders">
            <template #avatar><q-icon name="error_outline" /></template>
            <div class="text-subtitle2">{{ t('coldConnect.signing.errorTitle') }}</div>
            <div class="text-caption">{{ translateError(errorInfo) }}</div>
          </q-banner>
          <div class="row q-gutter-sm q-mt-md">
            <q-btn unelevated no-caps color="primary" text-color="white"
              :icon="psbtBase64 ? 'qr_code_scanner' : 'refresh'"
              :label="psbtBase64 ? t('coldConnect.signing.retryScan') : t('coldConnect.signing.retryPrepare')"
              @click="emit('retry-scan')" />
            <q-btn v-if="psbtBase64" outline no-caps color="grey-4" icon="qr_code_2"
              :label="t('coldConnect.signing.backToQr')" @click="emit('back-to-qr')" />
            <q-btn flat no-caps color="grey-5" :label="t('coldConnect.signing.cancel')" @click="cancel" />
          </div>
        </template>

        <!-- Transaction summary for display and partial phases -->
        <div v-if="(phase === 'display' || phase === 'partial') && displaySummary" class="q-mt-lg">
          <ColdConnectPsbtSummary :summary="displaySummary" />
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { copyToClipboard, useQuasar } from 'quasar'
import { base64ToBin, binToHex } from 'bitauth-libauth-v3'
import {
  QR_DENSITIES,
  QR_SPEEDS,
  createPsbtUrEncoder,
  type ColdConnectDescriptor,
  type PsbtSummary,
  type SignedPsbtValidation,
  type UrFrameEncoder
} from 'src/core/cold-connect'
import type {
  ColdConnectDialogPhase,
  ColdConnectScanProgress,
  ColdConnectUiError
} from 'src/composables/useColdConnectWallet'
import ColdConnectPsbtSummary from './ColdConnectPsbtSummary.vue'
import QrCanvas from './QrCanvas.vue'
import QrScannerPanel from './QrScannerPanel.vue'
import ScanProgress from './ScanProgress.vue'
import { useColdConnectErrorText } from './useColdConnectErrorText'

const props = defineProps<{
  show: boolean
  phase: ColdConnectDialogPhase
  psbtBase64: string | null
  summary: PsbtSummary | null
  descriptor: ColdConnectDescriptor | null
  scanProgress: ColdConnectScanProgress
  partialInfo: SignedPsbtValidation | null
  partialPsbtBase64: string | null
  errorInfo: ColdConnectUiError | null
}>()

const emit = defineEmits<{
  (event: 'update:show', value: boolean): void
  (event: 'cancel'): void
  (event: 'scan-signed'): void
  (event: 'back-to-qr'): void
  (event: 'frame-detected', value: string): void
  (event: 'paste-payload', value: string): void
  (event: 'retry-scan'): void
}>()

const { t } = useI18n()
const $q = useQuasar()
const { translateError } = useColdConnectErrorText()

const fragmentSize = ref<number>(150)
const speed = ref<number>(300)
const frame = ref('')
const frameNumber = ref(0)
const fragmentCount = ref(0)
const qrError = ref(false)
const pasteText = ref('')
const pasteExpanded = ref(false)
const partialQrExpanded = ref(false)

let encoder: UrFrameEncoder | null = null
let timer: ReturnType<typeof setInterval> | null = null

const densityOptions = computed(() => [
  { label: t('coldConnect.signing.density.low'), value: QR_DENSITIES[0] },
  { label: t('coldConnect.signing.density.medium'), value: QR_DENSITIES[1] },
  { label: t('coldConnect.signing.density.high'), value: QR_DENSITIES[2] }
])

const speedOptions = computed(() => [
  { label: t('coldConnect.signing.speed.slow'), value: QR_SPEEDS[0] },
  { label: t('coldConnect.signing.speed.medium'), value: QR_SPEEDS[1] },
  { label: t('coldConnect.signing.speed.fast'), value: QR_SPEEDS[2] }
])

const qrSize = computed(() => ($q.screen.lt.sm ? 260 : 330))
const partialQrSize = computed(() => ($q.screen.lt.sm ? 210 : 240))
const displaySummary = computed(() => props.partialInfo?.summary ?? props.summary)
const partialStatuses = computed(() => props.partialInfo?.inputStatuses ?? [])

const phaseSubtitle = computed(() => {
  switch (props.phase) {
    case 'preparing':
      return t('coldConnect.signing.preparingSubtitle')
    case 'display':
      return t('coldConnect.signing.displaySubtitle')
    case 'scanning':
      return t('coldConnect.signing.scanningSubtitle')
    case 'validating':
      return t('coldConnect.signing.validatingSubtitle')
    case 'partial':
      return t('coldConnect.signing.partialSubtitle')
    default:
      return t('coldConnect.signing.errorSubtitle')
  }
})

const activeQrPayload = computed(() => {
  if (!props.show) return null
  if (props.phase === 'display') return props.psbtBase64
  if (props.phase === 'partial' && partialQrExpanded.value) return props.partialPsbtBase64
  return null
})

const stopAnimation = () => {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

const startAnimation = () => {
  stopAnimation()
  encoder = null
  frame.value = ''
  frameNumber.value = 0
  fragmentCount.value = 0
  qrError.value = false
  const payload = activeQrPayload.value
  if (!payload) return
  try {
    encoder = createPsbtUrEncoder(payload, fragmentSize.value)
    fragmentCount.value = encoder.fragmentCount
    frame.value = encoder.nextPart()
    frameNumber.value = 1
    timer = setInterval(() => {
      if (!encoder) return
      try {
        frame.value = encoder.nextPart()
        frameNumber.value = frameNumber.value >= fragmentCount.value ? 1 : frameNumber.value + 1
      } catch (error) {
        console.error('Failed to advance PSBT QR frames:', error)
        stopAnimation()
        qrError.value = true
      }
    }, speed.value)
  } catch (error) {
    console.error('Failed to encode PSBT UR frames:', error)
    qrError.value = true
  }
}

watch(
  () => [props.show, props.phase, activeQrPayload.value, fragmentSize.value, speed.value],
  startAnimation,
  { immediate: true }
)

watch(
  () => props.phase,
  (phase) => {
    if (phase !== 'partial') partialQrExpanded.value = false
    if (phase === 'scanning') {
      pasteText.value = ''
      pasteExpanded.value = false
    }
  }
)

onBeforeUnmount(stopAnimation)

const onDetected = (value: string) => {
  emit('frame-detected', value)
}

const cancel = () => {
  emit('cancel')
}

const submitPasted = () => {
  if (!pasteText.value.trim()) return
  emit('paste-payload', pasteText.value)
}

const copyPayload = async (payload: string, successMessage: string) => {
  try {
    await copyToClipboard(payload)
    $q.notify({ type: 'positive', message: successMessage })
  } catch {
    $q.notify({ type: 'negative', message: t('coldConnect.signing.copyFailed') })
  }
}

const copyBase64 = () => {
  if (!props.psbtBase64) return
  return copyPayload(props.psbtBase64, t('coldConnect.signing.base64Copied'))
}

const copyPartial = async (asHex: boolean) => {
  if (!props.partialPsbtBase64) return
  const payload = asHex
    ? binToHex(base64ToBin(props.partialPsbtBase64))
    : props.partialPsbtBase64
  return copyPayload(payload, t('coldConnect.signing.partialCopied'))
}

const exportPartial = () => {
  if (!props.partialPsbtBase64) return
  const blob = new Blob([props.partialPsbtBase64], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `cold-connect-partial-${Date.now()}.psbt.txt`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  $q.notify({ type: 'positive', message: t('coldConnect.signing.partialExported') })
}
</script>

<style scoped>
.cold-signing-card {
  width: 100%;
  max-width: 720px;
  max-height: 92vh;
  overflow-y: auto;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

</style>
