<template>
  <div class="scan-progress full-width" aria-live="polite">
    <div class="row items-center justify-between q-mb-xs">
      <div class="text-caption text-grey-4">
        {{ t('coldConnect.scanner.partsScanned', { seen, total: total || 1 }) }}
      </div>
      <div class="text-caption text-grey-5 text-weight-medium">{{ percentLabel }}</div>
    </div>
    <q-linear-progress :value="percent" color="primary" track-color="grey-9" rounded size="8px" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  seen: number
  total: number
  percent: number
}>()

const { t } = useI18n()

const percentLabel = computed(() => `${Math.round(props.percent * 100)}%`)
</script>
