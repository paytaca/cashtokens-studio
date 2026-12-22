<template>
  <q-dialog
    :model-value="show"
    :persistent="busy"
    transition-show="scale"
    transition-hide="scale"
    @update:model-value="onShow"
  >
    <q-card class="cold-import-card bg-dark text-grey-2">
      <q-card-section class="row items-center no-wrap q-pb-sm">
        <div class="col">
          <div class="text-h6 text-white">{{ t('coldConnect.import.title') }}</div>
          <div class="text-caption text-grey-5 q-mt-xs">{{ t('coldConnect.import.subtitle') }}</div>
        </div>
        <q-btn flat dense round icon="close" color="grey-5" :disable="busy"
          :aria-label="t('coldConnect.import.cancel')" @click="close">
          <q-tooltip>{{ t('coldConnect.import.cancel') }}</q-tooltip>
        </q-btn>
      </q-card-section>

      <q-card-section class="q-pt-none">
        <q-tabs v-model="tab" dense no-caps align="left" active-color="primary" indicator-color="primary"
          class="text-grey-5" narrow-indicator>
          <q-tab name="scan" :label="t('coldConnect.import.tabs.scan')" />
          <q-tab name="paste" :label="t('coldConnect.import.tabs.paste')" />
          <q-tab name="file" :label="t('coldConnect.import.tabs.file')" />
        </q-tabs>
        <q-separator dark />

        <q-tab-panels v-model="tab" animated class="bg-transparent">
          <q-tab-panel name="scan" class="q-px-none q-pt-md">
            <div class="text-caption text-grey-5 q-mb-sm">{{ t('coldConnect.import.scanHint') }}</div>
            <QrScannerPanel v-if="show && tab === 'scan'" :active="show && tab === 'scan'"
              @detected="onDetected" @error="onCameraError" />

            <div v-if="urScanning || urProgress.seenParts > 0" class="q-mt-sm">
              <div class="row items-center justify-between q-mb-xs">
                <div class="text-caption text-grey-4">
                  {{ t('coldConnect.import.partsScanned', {
                    seen: urProgress.seenParts,
                    total: urProgress.totalParts || 1
                  }) }}
                </div>
                <div class="text-caption text-grey-5">{{ Math.round(urProgress.percent * 100) }}%</div>
              </div>
              <q-linear-progress :value="urProgress.percent" color="primary" track-color="grey-9"
                rounded size="8px" />
            </div>

            <q-banner v-if="urError" class="bg-red-9 text-white q-mt-sm rounded-borders">
              <template #avatar><q-icon name="error_outline" /></template>
              {{ translateError(urError) }}
            </q-banner>

            <q-banner v-if="cameraError" class="bg-orange-9 text-white q-mt-sm rounded-borders">
              <template #avatar><q-icon name="videocam_off" /></template>
              {{ t('coldConnect.import.cameraUnavailable') }}
            </q-banner>
          </q-tab-panel>

          <q-tab-panel name="paste" class="q-px-none q-pt-md">
            <q-input
              :model-value="text"
              dark
              filled
              type="textarea"
              autogrow
              input-class="text-caption"
              :placeholder="t('coldConnect.import.pastePlaceholder')"
              :hint="t('coldConnect.import.pasteHint')"
              :disable="busy"
              @update:model-value="onTextInput"
            />
          </q-tab-panel>

          <q-tab-panel name="file" class="q-px-none q-pt-md">
            <q-file
              v-model="selectedFile"
              dark
              filled
              accept=".txt,.bsms,.descriptor,text/plain"
              :label="t('coldConnect.import.fileLabel')"
              :hint="t('coldConnect.import.fileHint')"
              :disable="busy"
              @update:model-value="onFileSelected"
            >
              <template #prepend>
                <q-icon name="upload_file" />
              </template>
            </q-file>
            <div v-if="fileError" class="text-negative text-caption q-mt-sm">
              {{ t('coldConnect.import.fileReadError') }}
            </div>
          </q-tab-panel>
        </q-tab-panels>

        <q-card flat bordered class="bg-grey-10 q-mt-md cold-preview-card">
          <q-card-section class="q-pa-md">
            <template v-if="preview">
              <div class="row items-center q-gutter-xs q-mb-sm">
                <q-badge color="primary" text-color="white" :label="scriptTypeLabel" />
                <q-badge color="grey-8" text-color="grey-3" :label="networkLabel" />
                <q-badge v-if="preview.branchRange" color="grey-8" text-color="grey-3"
                  :label="preview.branchRange" />
                <q-badge v-if="preview.checksumValid" color="green-9" text-color="white"
                  :label="t('coldConnect.import.checksumValid')" />
              </div>
              <div v-if="preview.signers.length > 1" class="text-caption text-grey-4 q-mb-xs">
                {{ t('coldConnect.import.threshold', { threshold: preview.threshold, total: preview.signers.length }) }}
              </div>
              <div v-for="(signer, index) in preview.signers" :key="signer.xpub + index"
                class="row items-center no-wrap q-py-xs cold-signer-row">
                <q-icon name="key" size="16px" color="grey-5" class="q-mr-sm" />
                <div class="col" style="min-width: 0">
                  <div class="text-caption text-grey-3 ellipsis" :title="signer.xpub">
                    <span class="text-grey-5">{{ signer.masterFingerprint }}</span>
                    <span class="q-mx-xs text-grey-6">·</span>
                    <span>{{ signer.path }}</span>
                    <span class="q-mx-xs text-grey-6">·</span>
                    <span>{{ shorten(signer.xpub) }}</span>
                  </div>
                </div>
              </div>
              <div v-if="preview.firstAddress" class="text-caption text-grey-5 q-mt-xs ellipsis"
                :title="preview.firstAddress">
                {{ t('coldConnect.import.firstAddress') }}: {{ shorten(preview.firstAddress, 14, 8) }}
              </div>
            </template>
            <div v-else-if="previewError" class="text-negative text-caption">
              {{ translateError(previewError) }}
            </div>
            <div v-else class="text-caption text-grey-6">
              {{ t('coldConnect.import.previewEmpty') }}
            </div>
          </q-card-section>
        </q-card>

        <q-banner v-if="errorInfo" class="bg-red-9 text-white rounded-borders q-mt-md">
          <template #avatar><q-icon name="error_outline" /></template>
          {{ translateError(errorInfo) }}
        </q-banner>
      </q-card-section>

      <q-card-actions align="right" class="q-px-md q-pb-md q-pt-none">
        <q-btn flat no-caps color="grey-5" :label="t('coldConnect.import.cancel')" :disable="busy"
          @click="close" />
        <q-btn unelevated no-caps color="primary" text-color="white" icon="link"
          :label="t('coldConnect.import.connect')" :loading="busy" :disable="!canSubmit"
          @click="submit" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { UrTextCollector, type ColdConnectDescriptor } from 'src/core/cold-connect'
import type { ColdConnectUiError } from 'src/composables/useColdConnectWallet'
import QrScannerPanel from './QrScannerPanel.vue'
import { useColdConnectErrorText } from './useColdConnectErrorText'

const props = defineProps<{
  show: boolean
  busy: boolean
  preview: ColdConnectDescriptor | null
  previewError: ColdConnectUiError | null
  errorInfo: ColdConnectUiError | null
}>()

const emit = defineEmits<{
  (event: 'update:show', value: boolean): void
  (event: 'text-change', value: string): void
  (event: 'submit', value: string): void
}>()

const { t } = useI18n()
const { translateError } = useColdConnectErrorText()

const tab = ref<'scan' | 'paste' | 'file'>('scan')
const text = ref('')
const selectedFile = ref<File | null>(null)
const cameraError = ref(false)
const fileError = ref(false)
const urError = ref<ColdConnectUiError | null>(null)
const urProgress = ref({ seenParts: 0, totalParts: 0, percent: 0 })
const urScanning = ref(false)

let descriptorCollector: UrTextCollector | null = null

const resetUrCollector = () => {
  descriptorCollector = null
  urScanning.value = false
  urProgress.value = { seenParts: 0, totalParts: 0, percent: 0 }
}

const applyText = (value: string) => {
  text.value = value
  fileError.value = false
  emit('text-change', value)
  tab.value = 'paste'
}

const shorten = (value: string, head = 12, tail = 8) => {
  if (value.length <= head + tail + 3) return value
  return `${value.slice(0, head)}...${value.slice(-tail)}`
}

const scriptTypeLabel = computed(() => {
  if (!props.preview) return ''
  if (props.preview.scriptType === 'sh-multisig') {
    return props.preview.sortedMulti
      ? t('coldConnect.import.scriptTypes.sortedMulti')
      : t('coldConnect.import.scriptTypes.multi')
  }
  return t('coldConnect.import.scriptTypes.pkh')
})

const networkLabel = computed(() => {
  if (!props.preview) return ''
  if (props.preview.network === 'mainnet') return t('coldConnect.networks.mainnet')
  if (props.preview.network === 'testnet') return t('coldConnect.networks.testnet')
  return t('coldConnect.networks.chipnet')
})

const canSubmit = computed(
  () => Boolean(text.value.trim() && props.preview && !props.previewError && !props.busy)
)

const onShow = (value: boolean) => {
  if (props.busy && !value) return
  emit('update:show', value)
}

const close = () => {
  if (props.busy) return
  emit('update:show', false)
}

const onTextInput = (value: string | number | null) => {
  text.value = typeof value === 'string' ? value : String(value ?? '')
  fileError.value = false
  emit('text-change', text.value)
}

const onDetected = (value: string) => {
  cameraError.value = false
  const trimmed = value.trim()
  if (!trimmed) return
  urError.value = null

  if (!/^ur:/i.test(trimmed)) {
    resetUrCollector()
    applyText(trimmed)
    return
  }

  if (!descriptorCollector) {
    descriptorCollector = new UrTextCollector()
    urScanning.value = true
  }
  const result = descriptorCollector.receive(trimmed)
  urProgress.value = {
    seenParts: result.seenParts,
    totalParts: result.totalParts,
    percent: result.percent
  }
  if (result.error) {
    resetUrCollector()
    urError.value = { code: 'invalid_bsms', detail: result.error }
    return
  }
  if (result.complete) {
    try {
      const decoded = descriptorCollector.resultText()
      resetUrCollector()
      applyText(decoded)
    } catch (error) {
      resetUrCollector()
      urError.value = {
        code: 'invalid_bsms',
        detail: error instanceof Error ? error.message : String(error)
      }
    }
  }
}

const onCameraError = () => {
  cameraError.value = true
}

const onFileSelected = async (file: File | null) => {
  selectedFile.value = file
  if (!file) return
  try {
    const content = await file.text()
    text.value = content
    fileError.value = false
    emit('text-change', content)
    tab.value = 'paste'
  } catch {
    fileError.value = true
  } finally {
    selectedFile.value = null
  }
}

const submit = () => {
  if (!canSubmit.value) return
  emit('submit', text.value)
}

watch(
  () => props.show,
  (show) => {
    if (!show) return
    text.value = ''
    tab.value = 'scan'
    cameraError.value = false
    fileError.value = false
    urError.value = null
    selectedFile.value = null
    resetUrCollector()
    emit('text-change', '')
  }
)

watch(tab, () => {
  resetUrCollector()
  urError.value = null
})
</script>

<style scoped>
.cold-import-card {
  width: 100%;
  max-width: 620px;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.cold-preview-card {
  border-color: rgba(255, 255, 255, 0.08);
}

.cold-signer-row + .cold-signer-row {
  border-top: 1px solid rgba(255, 255, 255, 0.05);
}
</style>
