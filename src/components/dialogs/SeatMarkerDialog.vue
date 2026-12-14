<template>
    <q-dialog ref="dialogRef" @hide="onDialogHide">
        <q-card class="q-dialog-plugin bg-dark" style="min-width: min(92vw, 420px)">
            <q-toolbar class="q-pa-md q-pb-none">
                <q-toolbar-title class="text-h6 text-white text-weight-medium">
                    <q-icon name="event_seat" size="20px" class="q-mr-sm" color="primary" />
                    {{ isEditing ? t('cashpass.seatDialog.titleEdit') : t('cashpass.seatDialog.titleAdd') }}
                </q-toolbar-title>
                <q-btn dense flat round icon="close" color="grey-4" @click="onDialogCancel" />
            </q-toolbar>

            <q-card-section class="q-pa-md">
                <div class="row q-col-gutter-md">
                    <div class="col-6">
                        <FormField>
                            <label class="text-caption text-grey-5 text-uppercase q-mb-xs" style="letter-spacing: 1px;">
                                {{ t('cashpass.seatDialog.gate') }}
                            </label>
                            <q-input v-model="form.gate" outlined dark dense clearable :hint="t('cashpass.seatDialog.optional')" />
                        </FormField>
                    </div>
                    <div class="col-6">
                        <FormField>
                            <label class="text-caption text-grey-5 text-uppercase q-mb-xs" style="letter-spacing: 1px;">
                                {{ t('cashpass.seatDialog.section') }}
                            </label>
                            <q-input v-model="form.section" outlined dark dense clearable :hint="t('cashpass.seatDialog.optional')" />
                        </FormField>
                    </div>
                    <div class="col-6">
                        <FormField>
                            <label class="text-caption text-grey-5 text-uppercase q-mb-xs" style="letter-spacing: 1px;">
                                {{ t('cashpass.seatDialog.row') }}
                            </label>
                            <q-input v-model="form.row" outlined dark dense clearable :hint="t('cashpass.seatDialog.optional')" />
                        </FormField>
                    </div>
                    <div class="col-6">
                        <FormField>
                            <label class="text-caption text-grey-5 text-uppercase q-mb-xs" style="letter-spacing: 1px;">
                                {{ t('cashpass.seatDialog.seat') }}
                            </label>
                            <q-input v-model="form.seat" outlined dark dense autofocus
                                :rules="[(value: string) => Boolean(value?.trim()) || t('cashpass.seatDialog.errors.seatRequired')]" />
                        </FormField>
                    </div>
                </div>

                <div class="bg-grey-9 rounded-borders q-pa-sm q-mt-md">
                    <div class="text-caption text-grey-5">{{ t('cashpass.seatDialog.preview') }}</div>
                    <div class="text-body2 text-white text-mono word-break-all">{{ location || '—' }}</div>
                    <div class="text-caption text-grey-5 q-mt-xs">
                        {{ t('cashpass.seatDialog.seatMode') }}: {{ seatModeLabel }}
                    </div>
                </div>

                <div v-if="error" class="text-negative text-caption q-mt-sm">{{ error }}</div>

                <div class="row justify-end q-gutter-x-sm q-mt-md">
                    <q-btn color="grey-6" :label="t('cashpass.seatDialog.cancel')" flat @click="onDialogCancel" />
                    <q-btn color="primary" :label="t('cashpass.seatDialog.save')" unelevated @click="onSubmit" />
                </div>
            </q-card-section>
        </q-card>
    </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDialogPluginComponent } from 'quasar'
import { useI18n } from 'vue-i18n'
import FormField from 'src/components/FormField.vue'
import {
    MAX_SEAT_TEXT_BYTES,
    SeatMode,
    seatToLocation,
    seatToSeatMode,
    validateVenueSeat,
    type VenueSeat,
    type VenueSeatValidationError,
} from 'src/core/protocols/cashpass'

const props = defineProps<{
    seat?: VenueSeat
    seats?: VenueSeat[]
    position?: { x: number; y: number }
}>()

defineEmits([
    ...useDialogPluginComponent.emits,
])

const { t } = useI18n()
const { dialogRef, onDialogHide, onDialogOK, onDialogCancel } = useDialogPluginComponent()

const isEditing = computed(() => Boolean(props.seat))
const error = ref('')

const createId = () =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `seat-${Date.now()}-${Math.random().toString(16).slice(2)}`

const form = ref<VenueSeat>({
    id: props.seat?.id ?? createId(),
    x: props.seat?.x ?? props.position?.x ?? 0.5,
    y: props.seat?.y ?? props.position?.y ?? 0.5,
    gate: props.seat?.gate ?? '',
    section: props.seat?.section ?? '',
    row: props.seat?.row ?? '',
    seat: props.seat?.seat ?? '',
})

const normalizedSeat = (): VenueSeat => ({
    id: form.value.id,
    x: form.value.x,
    y: form.value.y,
    gate: form.value.gate?.trim() || undefined,
    section: form.value.section?.trim() || undefined,
    row: form.value.row?.trim() || undefined,
    seat: form.value.seat.trim(),
})

const location = computed(() => {
    const seat = normalizedSeat()
    return seat.seat || seat.gate || seat.section || seat.row ? seatToLocation(seat) : ''
})

const seatModeLabel = computed(() => SeatMode[seatToSeatMode(normalizedSeat())])

const errorText = (code: VenueSeatValidationError): string => {
    const key = `cashpass.seatDialog.errors.${code}`
    return t(key, { max: MAX_SEAT_TEXT_BYTES })
}

const onSubmit = () => {
    const seat = normalizedSeat()
    const result = validateVenueSeat(seat, props.seats ?? [])

    if (!result.success) {
        error.value = errorText(result.error)
        return
    }

    onDialogOK(seat)
}
</script>
