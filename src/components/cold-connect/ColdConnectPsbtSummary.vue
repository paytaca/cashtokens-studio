<template>
  <div v-if="summary" class="psbt-summary">
    <q-separator dark class="q-mb-md" />

    <div class="row q-col-gutter-sm q-mb-md">
      <div class="col-4">
        <div class="summary-tile bg-grey-10 rounded-borders q-pa-sm">
          <div class="text-caption text-grey-5">{{ t('coldConnect.signing.totalIn') }}</div>
          <div class="text-subtitle2 text-white ellipsis" :title="formatBch(summary.totalInputSatoshis)">
            {{ formatBch(summary.totalInputSatoshis) }}
          </div>
        </div>
      </div>
      <div class="col-4">
        <div class="summary-tile bg-grey-10 rounded-borders q-pa-sm">
          <div class="text-caption text-grey-5">{{ t('coldConnect.signing.totalOut') }}</div>
          <div class="text-subtitle2 text-white ellipsis" :title="formatBch(summary.totalOutputSatoshis)">
            {{ formatBch(summary.totalOutputSatoshis) }}
          </div>
        </div>
      </div>
      <div class="col-4">
        <div class="summary-tile bg-grey-10 rounded-borders q-pa-sm">
          <div class="text-caption text-grey-5">{{ t('coldConnect.signing.fee') }}</div>
          <div class="text-subtitle2 text-white ellipsis" :title="formatBch(summary.feeSatoshis)">
            {{ formatBch(summary.feeSatoshis) }}
          </div>
        </div>
      </div>
    </div>

    <div class="text-caption text-grey-5 q-mb-xs">{{ t('coldConnect.signing.inputs') }}</div>
    <q-list dense dark class="bg-grey-10 rounded-borders q-mb-md">
      <q-item v-for="input in summary.inputs" :key="input.index" class="q-px-sm">
        <q-item-section>
          <q-item-label class="text-grey-2">
            {{ t('coldConnect.signing.inputLabel', { number: input.index + 1 }) }}
            <span class="text-grey-5 q-ml-xs">· {{ shortHash(input.txid) }}:{{ input.vout }}</span>
          </q-item-label>
          <q-item-label caption class="text-grey-5 ellipsis">
            {{ input.address ? shorten(input.address, 18, 8) : t('coldConnect.signing.unknownAddress') }}
            <span v-if="input.token"> · {{ tokenText(input.token) }}</span>
            <span v-if="input.path"> · {{ input.path }}</span>
          </q-item-label>
        </q-item-section>
        <q-item-section side>
          <span class="text-caption text-grey-2">{{ formatBch(input.valueSatoshis) }}</span>
        </q-item-section>
      </q-item>
    </q-list>

    <div class="text-caption text-grey-5 q-mb-xs">{{ t('coldConnect.signing.outputs') }}</div>
    <q-list dense dark class="bg-grey-10 rounded-borders">
      <q-item v-for="output in summary.outputs" :key="output.index" class="q-px-sm">
        <q-item-section>
          <q-item-label class="row items-center no-wrap text-grey-2">
            <span>{{ t('coldConnect.signing.outputLabel', { number: output.index + 1 }) }}</span>
            <q-badge v-if="output.isChange" color="primary" text-color="white" class="q-ml-sm"
              :label="t('coldConnect.signing.change')" />
            <q-badge v-if="output.token" color="deep-purple-8" text-color="white" class="q-ml-xs"
              :label="t('coldConnect.signing.tokenBadge')" />
          </q-item-label>
          <q-item-label caption class="text-grey-5 ellipsis">
            {{ output.address ? shorten(output.address, 18, 8) : t('coldConnect.signing.nonStandardOutput') }}
            <span v-if="output.token"> · {{ tokenText(output.token) }}</span>
          </q-item-label>
        </q-item-section>
        <q-item-section side>
          <span class="text-caption text-grey-2">{{ formatBch(output.valueSatoshis) }}</span>
        </q-item-section>
      </q-item>
    </q-list>

    <template v-if="summary.tokenChanges.length">
      <div class="text-caption text-grey-5 q-mt-md q-mb-xs">{{ t('coldConnect.signing.tokenChanges') }}</div>
      <q-list dense dark class="bg-grey-10 rounded-borders">
        <q-item v-for="change in summary.tokenChanges" :key="change.category" class="q-px-sm">
          <q-item-section>
            <q-item-label class="row items-center no-wrap text-grey-2">
              <q-badge :color="tokenActionColor(change)" text-color="white"
                :label="tokenAction(change)" />
              <span class="q-ml-sm ellipsis" :title="change.category">{{ shortHash(change.category) }}</span>
            </q-item-label>
            <q-item-label caption class="text-grey-5">
              {{ t('coldConnect.signing.tokenDelta', {
                input: change.inputAmount.toString(),
                output: change.outputAmount.toString()
              }) }}
              <span v-if="change.nftInputs || change.nftOutputs">
                · {{ t('coldConnect.signing.nftCounts', {
                  input: change.nftInputs,
                  output: change.nftOutputs
                }) }}
              </span>
            </q-item-label>
          </q-item-section>
        </q-item>
      </q-list>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { PsbtSummary, TokenChangeSummary, TokenSummary } from 'src/core/cold-connect'

defineProps<{
  summary: PsbtSummary | null
}>()

const { t } = useI18n()

const formatBch = (sats: bigint | null | undefined) => {
  if (sats === null || sats === undefined) return '—'
  const negative = sats < 0n
  const absolute = negative ? -sats : sats
  const whole = absolute / 100000000n
  const fraction = (absolute % 100000000n).toString().padStart(8, '0').replace(/0+$/, '')
  const value = fraction ? `${whole}.${fraction}` : `${whole}`
  return `${negative ? '-' : ''}${value} ${t('coldConnect.signing.bchUnit')}`
}

const shorten = (value: string, head = 12, tail = 8) => {
  if (value.length <= head + tail + 3) return value
  return `${value.slice(0, head)}...${value.slice(-tail)}`
}

const shortHash = (value: string) => shorten(value, 8, 6)

const tokenText = (token: TokenSummary) => {
  const nft = token.nft ? t('coldConnect.signing.nftSuffix') : ''
  return `${shorten(token.category, 8, 6)} × ${token.amount.toString()}${nft}`
}

const tokenAction = (change: TokenChangeSummary) => {
  if (
    change.inputAmount === 0n &&
    change.nftInputs === 0 &&
    (change.outputAmount > 0n || change.nftOutputs > 0)
  ) {
    return t('coldConnect.signing.tokenActions.mint')
  }
  if (change.delta < 0n || change.nftOutputs < change.nftInputs) {
    return t('coldConnect.signing.tokenActions.burn')
  }
  return t('coldConnect.signing.tokenActions.transfer')
}

const tokenActionColor = (change: TokenChangeSummary) => {
  if (
    change.inputAmount === 0n &&
    change.nftInputs === 0 &&
    (change.outputAmount > 0n || change.nftOutputs > 0)
  ) {
    return 'green-9'
  }
  if (change.delta < 0n || change.nftOutputs < change.nftInputs) return 'red-9'
  return 'blue-9'
}
</script>

<style scoped>
.summary-tile {
  min-width: 0;
}
</style>
