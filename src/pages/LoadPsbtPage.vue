<template>
  <q-page class="bg-dark-page text-grey-1 q-pb-xl page-root">
    <div class="q-px-md q-px-md-xl content-container q-mt-xl">
      <div v-if="!isLoader" class="row items-center q-mb-md">
        <q-btn flat no-caps color="grey-4" icon="arrow_back" :label="t('coldConnect.loadPsbt.backToActivities')"
          :to="{ name: 'activities' }" />
      </div>

      <q-card v-if="loading" class="psbt-card bg-dark text-grey-2">
        <q-card-section class="column items-center q-pa-xl q-gutter-md">
          <q-spinner-dots color="primary" size="42px" />
          <div class="text-body2 text-grey-4">{{ t('coldConnect.loadPsbt.loading') }}</div>
        </q-card-section>
      </q-card>

      <q-card v-else-if="loadError" class="psbt-card bg-dark text-grey-2">
        <q-card-section class="column items-start q-gutter-md">
          <q-banner class="bg-red-9 text-white rounded-borders full-width">
            <template #avatar><q-icon name="error_outline" /></template>
            <div class="text-subtitle2">
              {{ isLoader ? t('coldConnect.loadPsbt.loadErrorTitle') : t('coldConnect.loadPsbt.notFoundTitle') }}
            </div>
            <div class="text-caption">{{ loadError }}</div>
          </q-banner>
          <q-btn outline no-caps color="grey-4" icon="history"
            :label="isLoader ? t('coldConnect.loadPsbt.backToDashboard') : t('coldConnect.loadPsbt.backToActivities')"
            :to="isLoader ? { name: 'dashboard' } : { name: 'activities' }" />
        </q-card-section>
      </q-card>

      <q-card v-else class="psbt-card bg-dark text-grey-2">
        <q-card-section class="q-pb-sm">
          <div class="text-h6 text-white">
            {{ isLoader ? t('coldConnect.loadPsbt.menuLabel') : t('coldConnect.loadPsbt.title') }}
          </div>
          <div class="text-caption text-grey-5 q-mt-xs">{{ phaseSubtitle }}</div>
        </q-card-section>

        <q-separator dark />

        <q-card-section>
          <!-- Unsigned PSBT QR -->
          <template v-if="phase === 'display'">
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
              icon="qr_code_scanner" :label="t('coldConnect.signing.scanSigned')" @click="startScanning" />
          </template>

          <!-- Multi-part / single-part scanner -->
          <template v-else-if="phase === 'scanning'">
            <div class="column items-stretch q-gutter-md">
              <div class="text-body2 text-grey-3 text-center">{{ t('coldConnect.signing.scanningHint') }}</div>
              <QrScannerPanel :active="phase === 'scanning'" @detected="handleScanFrame" />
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

              <div v-if="!isLoader && psbtBase64" class="row justify-center q-gutter-sm">
                <q-btn outline no-caps color="grey-4" icon="qr_code_2" :label="t('coldConnect.signing.backToQr')"
                  @click="backToQr" />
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
                :label="t('coldConnect.signing.scanMore')" @click="startScanning" />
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

          <!-- Fully signed: ready for broadcast -->
          <template v-else-if="phase === 'signed'">
            <q-banner class="bg-green-9 text-white rounded-borders">
              <template #avatar><q-icon name="task_alt" /></template>
              <div class="text-subtitle2">{{ t('coldConnect.loadPsbt.signedTitle') }}</div>
              <div class="text-caption">{{ t('coldConnect.loadPsbt.signedHint') }}</div>
            </q-banner>

            <q-banner v-if="broadcastError" class="bg-red-9 text-white rounded-borders q-mt-md">
              <template #avatar><q-icon name="error_outline" /></template>
              {{ t('coldConnect.loadPsbt.broadcastFailed', { message: broadcastError }) }}
            </q-banner>

            <q-banner v-if="broadcasted" class="bg-green-9 text-white rounded-borders q-mt-md">
              <template #avatar><q-icon name="check_circle" /></template>
              <div class="text-subtitle2">{{ t('coldConnect.loadPsbt.broadcastSuccessTitle') }}</div>
              <div class="text-caption">{{ t('coldConnect.loadPsbt.broadcastSuccessHint') }}</div>
              <q-btn v-if="explorerUrl" class="q-mt-sm" outline no-caps color="white" icon="open_in_new"
                :label="t('coldConnect.loadPsbt.viewInExplorer')" :href="explorerUrl" target="_blank"
                rel="noopener noreferrer" />
            </q-banner>

            <q-btn v-if="!broadcasted" class="full-width q-mt-md" unelevated no-caps color="primary"
              text-color="white" size="lg" icon="send" :loading="broadcasting"
              :label="broadcasting ? t('coldConnect.loadPsbt.broadcasting') : t('coldConnect.loadPsbt.broadcast')"
              :disable="!signedTransactionHex || broadcasting" @click="broadcast" />
          </template>

          <!-- Validation / scan errors -->
          <template v-else-if="phase === 'error'">
            <q-banner class="bg-red-9 text-white rounded-borders">
              <template #avatar><q-icon name="error_outline" /></template>
              <div class="text-subtitle2">{{ t('coldConnect.signing.errorTitle') }}</div>
              <div class="text-caption">{{ translateError(errorInfo) }}</div>
            </q-banner>
            <div class="row q-gutter-sm q-mt-md">
              <q-btn unelevated no-caps color="primary" text-color="white" icon="qr_code_scanner"
                :label="t('coldConnect.signing.retryScan')" @click="retryScan" />
              <q-btn v-if="!isLoader && psbtBase64" outline no-caps color="grey-4" icon="qr_code_2"
                :label="t('coldConnect.signing.backToQr')" @click="backToQr" />
            </div>
          </template>

          <!-- Transaction summary for display, partial and signed phases -->
          <div v-if="phase !== 'scanning' && phase !== 'validating' && phase !== 'error' && displaySummary"
            class="q-mt-lg">
            <ColdConnectPsbtSummary :summary="displaySummary" />
          </div>
        </q-card-section>
      </q-card>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { copyToClipboard, useQuasar } from 'quasar'
import { base64ToBin, binToHex } from 'bitauth-libauth-v3'
import {
  QR_DENSITIES,
  QR_SPEEDS,
  ColdConnectError,
  PsbtUrCollector,
  createPsbtUrEncoder,
  decodePsbtPayload,
  mergePartialPsbts,
  summarizePsbtBase64,
  type ColdConnectDescriptor,
  type PsbtSummary,
  type SignedPsbtValidation,
  type UrFrameEncoder
} from 'src/core/cold-connect'
import { validateColdConnectSignedPsbt } from 'src/services/cold-connect'
import { broadcastTransaction } from 'src/services/transaction'
import { db, type ActivityRecord } from 'src/core/client-db'
import { stripProvisionalTxid, toProvisionalTxid } from 'src/core/activity'
import { txExplorerUrl } from 'src/core/utils/tx-explorer-url'
import { useColdConnectWallet, type ColdConnectUiError } from 'src/composables/useColdConnectWallet'
import ColdConnectPsbtSummary from 'src/components/cold-connect/ColdConnectPsbtSummary.vue'
import TransactionStatusDialog from 'src/components/dialogs/TransactionStatusDialog.vue'
import QrCanvas from 'src/components/cold-connect/QrCanvas.vue'
import QrScannerPanel from 'src/components/cold-connect/QrScannerPanel.vue'
import ScanProgress from 'src/components/cold-connect/ScanProgress.vue'
import { useColdConnectErrorText } from 'src/components/cold-connect/useColdConnectErrorText'

type LoadPsbtPhase = 'display' | 'scanning' | 'validating' | 'partial' | 'signed' | 'error'

const route = useRoute()
const { t } = useI18n()
const $q = useQuasar()
const coldConnect = useColdConnectWallet()
const { translateError } = useColdConnectErrorText()

const activity = ref<ActivityRecord | null>(null)
const descriptor = ref<ColdConnectDescriptor | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const isLoader = computed(() => route.name === 'load-transaction')

const phase = ref<LoadPsbtPhase>('display')
const psbtBase64 = ref<string | null>(null)
const partialPsbtBase64 = ref<string | null>(null)
const summary = ref<PsbtSummary | null>(null)
const partialInfo = ref<SignedPsbtValidation | null>(null)
const signedTransactionHex = ref<string | null>(null)
const finalTxid = ref<string | null>(null)
const errorInfo = ref<ColdConnectUiError | null>(null)
const broadcastError = ref<string | null>(null)
const broadcasting = ref(false)
const broadcasted = ref(false)

const scanProgress = ref({ seenParts: 0, totalParts: 0, percent: 0 })
let collector: PsbtUrCollector | null = null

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
const displaySummary = computed(() => partialInfo.value?.summary ?? summary.value)
const partialStatuses = computed(() => partialInfo.value?.inputStatuses ?? [])

const phaseSubtitle = computed(() => {
  switch (phase.value) {
    case 'display':
      return t('coldConnect.loadPsbt.displaySubtitle')
    case 'scanning':
      return t('coldConnect.signing.scanningSubtitle')
    case 'validating':
      return t('coldConnect.signing.validatingSubtitle')
    case 'partial':
      return t('coldConnect.signing.partialSubtitle')
    case 'signed':
      return t('coldConnect.loadPsbt.signedSubtitle')
    default:
      return t('coldConnect.signing.errorSubtitle')
  }
})

const activeQrPayload = computed(() => {
  if (phase.value === 'display') return psbtBase64.value
  if (phase.value === 'partial' && partialQrExpanded.value) return partialPsbtBase64.value
  return null
})

const explorerUrl = computed(() => {
  const txid = activity.value?.txid
  if (!txid) return null
  return txExplorerUrl(stripProvisionalTxid(txid))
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
  () => [phase.value, activeQrPayload.value, fragmentSize.value, speed.value, loading.value],
  startAnimation,
  { immediate: true }
)

watch(
  () => phase.value,
  (nextPhase) => {
    if (nextPhase !== 'partial') partialQrExpanded.value = false
    if (nextPhase === 'scanning') {
      pasteText.value = ''
      pasteExpanded.value = false
    }
  }
)

const persistActivity = async (patch: Partial<Omit<ActivityRecord, 'id'>>) => {
  if (activity.value?.id === undefined) return
  try {
    await db.updateActivity(activity.value.id, patch)
    activity.value = { ...activity.value, ...patch }
  } catch (error) {
    console.error('Failed to update PSBT activity:', error)
  }
}

const persistSignedPsbtActivity = async (
  effectivePsbtBase64: string,
  validation: SignedPsbtValidation
) => {
  const signedTransactionHex = validation.rawTransactionHex
  if (!signedTransactionHex) return
  const txid = validation.txid
  const currentDescriptor = descriptor.value ?? coldConnect.activeDescriptor.value

  if (activity.value?.id !== undefined) {
    await persistActivity({
      psbtBase64: effectivePsbtBase64,
      signedTransactionHex,
      ...(txid ? { finalTxid: txid } : {}),
      status: 'pending'
    })
    return
  }

  if (!isLoader.value) return

  try {
    let existing: ActivityRecord | undefined
    if (txid) {
      const provisionalTxid = toProvisionalTxid(txid)
      const matches = await db.activity
        .filter((record) =>
          record.txid === txid || record.txid === provisionalTxid || record.finalTxid === txid
        )
        .toArray()
      existing = matches.find((record) => record.status !== 'success') ?? matches[0]
    }

    if (existing?.id !== undefined) {
      const patch: Partial<Omit<ActivityRecord, 'id'>> = {
        psbtBase64: effectivePsbtBase64,
        signedTransactionHex,
        ...(txid ? { finalTxid: txid } : {}),
        ...(currentDescriptor ? { descriptor: currentDescriptor } : {}),
        ...(!existing.txid && txid ? { txid: toProvisionalTxid(txid) } : {}),
        ...(existing.status !== 'success' ? { status: 'pending' as const } : {})
      }
      await db.updateActivity(existing.id, patch)
      activity.value = { ...existing, ...patch }
      broadcasted.value = existing.status === 'success'
      return
    }

    const id = await db.saveActivity({
      event: t('coldConnect.loadPsbt.loadedActivityEvent'),
      txid: txid ? toProvisionalTxid(txid) : undefined,
      status: 'pending',
      psbtBase64: effectivePsbtBase64,
      ...(currentDescriptor ? { descriptor: currentDescriptor } : {}),
      ...(txid ? { finalTxid: txid } : {}),
      signedTransactionHex
    })
    if (id !== undefined) {
      activity.value = (await db.getActivity(id)) ?? {
        id,
        event: t('coldConnect.loadPsbt.loadedActivityEvent'),
        timestamp: Date.now(),
        txid: txid ? toProvisionalTxid(txid) : undefined,
        status: 'pending',
        psbtBase64: effectivePsbtBase64,
        ...(currentDescriptor ? { descriptor: currentDescriptor } : {}),
        ...(txid ? { finalTxid: txid } : {}),
        signedTransactionHex
      }
    }
  } catch (error) {
    console.error('Failed to save loaded PSBT activity:', error)
  }
}

const loadActivity = async () => {
  loading.value = true
  loadError.value = null
  activity.value = null
  descriptor.value = null
  collector = null
  psbtBase64.value = null
  signedTransactionHex.value = null
  finalTxid.value = null
  partialInfo.value = null
  partialPsbtBase64.value = null
  summary.value = null
  errorInfo.value = null
  broadcastError.value = null
  broadcasted.value = false
  phase.value = 'display'

  if (isLoader.value) {
    try {
      const desc = coldConnect.activeDescriptor.value
      if (!desc) {
        loadError.value = t('coldConnect.loadPsbt.noDescriptor')
        return
      }
      descriptor.value = desc
      collector = new PsbtUrCollector()
      scanProgress.value = { seenParts: 0, totalParts: 0, percent: 0 }
      phase.value = 'scanning'
    } finally {
      loading.value = false
    }
    return
  }

  try {
    const id = Number(route.params.activityId)
    if (!Number.isInteger(id)) {
      loadError.value = t('coldConnect.loadPsbt.notFoundBody')
      return
    }
    const record = await db.getActivity(id)
    if (!record) {
      loadError.value = t('coldConnect.loadPsbt.notFoundBody')
      return
    }
    activity.value = record
    if (!record.psbtBase64) {
      loadError.value = t('coldConnect.loadPsbt.notFoundBody')
      return
    }
    const desc = record.descriptor ?? coldConnect.activeDescriptor.value
    if (!desc) {
      loadError.value = t('coldConnect.loadPsbt.noDescriptor')
      return
    }
    descriptor.value = desc
    psbtBase64.value = record.psbtBase64
    partialPsbtBase64.value = record.psbtBase64
    summary.value = summarizePsbtBase64(record.psbtBase64, desc)

    if (record.signedTransactionHex) {
      signedTransactionHex.value = record.signedTransactionHex
      finalTxid.value = record.finalTxid ?? null
      broadcasted.value = record.status === 'success'
      phase.value = 'signed'
      return
    }

    try {
      const validation = validateColdConnectSignedPsbt({
        psbtBase64: record.psbtBase64,
        descriptor: desc
      })
      summary.value = validation.summary
      if (validation.complete && validation.rawTransactionHex) {
        signedTransactionHex.value = validation.rawTransactionHex
        finalTxid.value = validation.txid ?? null
        partialPsbtBase64.value = validation.partiallySignedPsbtBase64 ?? record.psbtBase64
        broadcasted.value = record.status === 'success'
        phase.value = 'signed'
        await persistActivity({
          psbtBase64: partialPsbtBase64.value,
          signedTransactionHex: validation.rawTransactionHex,
          ...(validation.txid ? { finalTxid: validation.txid } : {}),
          ...(record.status !== 'success' ? { status: 'pending' as const } : {})
        })
        return
      }
      if (validation.inputStatuses.some((status) => status.collected > 0)) {
        partialInfo.value = validation
        partialPsbtBase64.value = validation.partiallySignedPsbtBase64 ?? record.psbtBase64
        phase.value = 'partial'
      }
    } catch (error) {
      console.warn('Stored PSBT could not be pre-validated:', error)
    }
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : String(error)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadActivity()
})

watch(
  () => `${String(route.name)}:${String(route.params.activityId ?? '')}`,
  () => {
    void loadActivity()
  }
)

watch(
  () => coldConnect.activeDescriptor.value,
  (nextDescriptor) => {
    if (isLoader.value && nextDescriptor && !descriptor.value && !loading.value) {
      void loadActivity()
    }
  }
)

const startScanning = () => {
  collector = new PsbtUrCollector()
  errorInfo.value = null
  scanProgress.value = { seenParts: 0, totalParts: 0, percent: 0 }
  phase.value = 'scanning'
}

const backToQr = () => {
  collector = null
  errorInfo.value = null
  partialInfo.value = null
  partialPsbtBase64.value = psbtBase64.value
  scanProgress.value = { seenParts: 0, totalParts: 0, percent: 0 }
  phase.value = 'display'
}

const retryScan = () => {
  if (!isLoader.value && !psbtBase64.value) return
  startScanning()
}

const persistPartial = async (validation: SignedPsbtValidation, effectivePsbtBase64: string) => {
  const nextPsbt = validation.partiallySignedPsbtBase64 ?? effectivePsbtBase64
  partialInfo.value = validation
  partialPsbtBase64.value = nextPsbt
  psbtBase64.value = nextPsbt
  phase.value = 'partial'
  await persistActivity({ psbtBase64: nextPsbt, status: 'pending' })
}

const handleScannedPsbt = async (incomingPsbtBase64: string) => {
  const currentDescriptor = descriptor.value
  if (!currentDescriptor) return
  phase.value = 'validating'
  errorInfo.value = null
  broadcastError.value = null
  try {
    let effectivePsbtBase64 = incomingPsbtBase64
    let validation = validateColdConnectSignedPsbt({
      psbtBase64: incomingPsbtBase64,
      descriptor: currentDescriptor
    })

    if (
      !validation.complete &&
      partialPsbtBase64.value &&
      partialPsbtBase64.value !== incomingPsbtBase64
    ) {
      const merged = mergePartialPsbts({
        basePsbtBase64: partialPsbtBase64.value,
        incomingPsbtBase64
      })
      effectivePsbtBase64 = merged.psbtBase64
      validation = validateColdConnectSignedPsbt({
        psbtBase64: effectivePsbtBase64,
        descriptor: currentDescriptor
      })
    }

    summary.value = validation.summary
    if (validation.complete && validation.rawTransactionHex) {
      partialInfo.value = null
      psbtBase64.value = effectivePsbtBase64
      partialPsbtBase64.value = effectivePsbtBase64
      signedTransactionHex.value = validation.rawTransactionHex
      finalTxid.value = validation.txid ?? null
      phase.value = 'signed'
      broadcasted.value = false
      await persistSignedPsbtActivity(effectivePsbtBase64, validation)
      return
    }

    await persistPartial(validation, effectivePsbtBase64)
  } catch (error) {
    if (error instanceof ColdConnectError) {
      errorInfo.value = { code: error.code, detail: error.detail }
    } else {
      errorInfo.value = {
        code: 'unknown_error',
        detail: error instanceof Error ? error.message : String(error)
      }
    }
    phase.value = 'error'
  }
}

const handleScanFrame = (raw: string) => {
  if (phase.value !== 'scanning' || !collector) return
  const result = collector.receive(raw)
  scanProgress.value = {
    seenParts: result.seenParts,
    totalParts: result.totalParts,
    percent: result.percent
  }
  if (result.error) {
    errorInfo.value = { code: 'invalid_payload', detail: result.error }
    phase.value = 'error'
    return
  }
  if (result.complete) {
    try {
      const scannedPsbt = collector.resultPsbtBase64()
      collector = null
      void handleScannedPsbt(scannedPsbt)
    } catch (error) {
      errorInfo.value = {
        code: error instanceof ColdConnectError ? error.code : 'invalid_psbt',
        detail: error instanceof Error ? error.message : String(error)
      }
      phase.value = 'error'
    }
  }
}

const submitPasted = () => {
  if (!pasteText.value.trim()) return
  try {
    const decoded = decodePsbtPayload(pasteText.value)
    collector = null
    void handleScannedPsbt(decoded.psbtBase64)
  } catch (error) {
    errorInfo.value = {
      code: error instanceof ColdConnectError ? error.code : 'invalid_payload',
      detail: error instanceof Error ? error.message : String(error)
    }
    phase.value = 'error'
  }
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
  if (!psbtBase64.value) return
  return copyPayload(psbtBase64.value, t('coldConnect.signing.base64Copied'))
}

const copyPartial = async (asHex: boolean) => {
  if (!partialPsbtBase64.value) return
  const payload = asHex
    ? binToHex(base64ToBin(partialPsbtBase64.value))
    : partialPsbtBase64.value
  return copyPayload(payload, t('coldConnect.signing.partialCopied'))
}

const exportPartial = () => {
  if (!partialPsbtBase64.value) return
  const blob = new Blob([partialPsbtBase64.value], { type: 'text/plain;charset=utf-8' })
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

const broadcast = async () => {
  if (!signedTransactionHex.value || broadcasting.value) return
  broadcasting.value = true
  broadcastError.value = null
  try {
    const [broadcastErr, txid] = await broadcastTransaction({
      transactionHex: signedTransactionHex.value,
      network: import.meta.env.VITE_BCH_NETWORK as 'chipnet' | 'mainnet' | 'testnet'
    })
    if (broadcastErr) {
      throw broadcastErr instanceof Error ? broadcastErr : new Error(String(broadcastErr))
    }
    const final = finalTxid.value ?? (typeof txid === 'string' ? txid : null)
    if (!final) throw new Error('Missing final transaction id')
    finalTxid.value = final
    broadcasted.value = true
    await persistActivity({
      status: 'success',
      txid: final,
      finalTxid: final,
      timestamp: Date.now()
    })
    $q.dialog({
      component: TransactionStatusDialog,
      componentProps: {
        statusType: 'success',
        statusText: t('coldConnect.loadPsbt.broadcastSuccessHint'),
        txid: final
      }
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    broadcastError.value = message
    await persistActivity({ status: 'failed' })
    $q.notify({
      type: 'negative',
      message: t('coldConnect.loadPsbt.broadcastFailed', { message })
    })
  } finally {
    broadcasting.value = false
  }
}

onBeforeUnmount(() => {
  stopAnimation()
  collector = null
})
</script>

<style scoped>
.page-root {
  max-width: 100vw;
  overflow-x: hidden;
}

.content-container {
  max-width: 80rem;
  margin-left: auto;
  margin-right: auto;
  width: 100%;
  box-sizing: border-box;
}

.psbt-card {
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
}
</style>
