<template>
    <q-page class="bg-dark-page text-white">
        <div class="row justify-center q-pa-md">
            <div class="col-xs-12 col-sm-10 col-md-8">
                <q-card flat class="feature-card-bg rounded-borders q-mt-xl" bordered>
                    <q-card-title class="text-h5 text-weight-bold text-grey-6 flex items-center q-gutter-x-sm q-pa-lg">
                        <span>{{ t('cashpass.createEvent.title') }}</span>
                        <q-icon name="confirmation_number" color="warning" size="lg" />
                    </q-card-title>

                    <q-card-section>
                        <q-stepper v-model="step" flat header-class="bg-transparent" class="bg-transparent">
                            <!-- Step 1: token category -->
                            <q-step :name="1" :title="t('cashpass.createEvent.steps.category')" icon="vpn_key"
                                :done="genesisInputs.length >= 1">
                                <div class="text-h6 text-primary q-mb-md">
                                    {{ t('cashpass.createEvent.category.title') }}
                                </div>

                                <FormField v-if="genesisInputs.length === 0">
                                    <label>{{ t('cashpass.createEvent.category.candidate') }}</label>
                                    <q-input :model-value="t('cashpass.createEvent.category.noCandidate')" disable outlined
                                        autogrow input-class="q-mb-md text-subtitle2 text-grey-4">
                                        <template v-slot:append>
                                            <q-btn flat no-caps dense color="secondary" @click="onGenerateGenesisInput">
                                                {{ t('cashpass.createEvent.category.generate') }}
                                            </q-btn>
                                        </template>
                                    </q-input>
                                </FormField>

                                <FormField v-else>
                                    <label>{{ t('cashpass.createEvent.category.candidate') }}</label>
                                    <q-input :model-value="genesisInputs[0]!.txid"
                                        input-class="q-mb-md text-subtitle2 text-grey-4" outlined autogrow>
                                        <template v-slot:prepend>
                                            <q-icon name="done_all" color="bch"></q-icon>
                                        </template>
                                        <template v-slot:append>
                                            <CopyText :text="genesisInputs[0]!.txid" />
                                        </template>
                                    </q-input>
                                </FormField>

                                <q-stepper-navigation class="flex justify-end q-gutter-sm">
                                    <q-btn :disable="genesisInputs.length === 0" @click="step = 2" color="primary"
                                        :label="t('cashpass.createEvent.next')" rounded />
                                </q-stepper-navigation>
                            </q-step>

                            <!-- Step 2: AuthGuard -->
                            <q-step :name="2" :title="t('cashpass.createEvent.steps.authguard')" icon="lock"
                                :done="isAuthguardStepDone" dense>
                                <q-banner class="q-mb-md bg-transparent text-grey-8 rounded-borders"
                                    style="border: 1px solid var(--q-grey-4);">
                                    <div class="text-h6 text-primary q-mb-xs">
                                        {{ t('cashpass.createEvent.authguard.title') }}
                                    </div>
                                    <p class="q-mb-none text-grey-4 text-justify">
                                        {{ t('cashpass.createEvent.authguard.description') }}
                                    </p>
                                </q-banner>

                                <FormField>
                                    <label>{{ t('cashpass.createEvent.authguard.label') }}</label>
                                    <q-option-group v-model="authguardState" :options="authguardOptions" type="radio"
                                        inline dense class="text-caption" />
                                </FormField>

                                <template v-if="authguardState === 'new'">
                                    <FormField class="q-mt-md">
                                        <label>{{ t('cashpass.createEvent.authguard.authkeyNft') }}</label>
                                        <div v-if="genesisInputs.length < 2" class="flex items-center q-gutter-x-md">
                                            <span class="text-caption grey-6">
                                                {{ t('cashpass.createEvent.authguard.noKeyCandidate') }}
                                            </span>
                                            <q-btn flat no-caps dense color="secondary" @click="onGenerateGenesisInput">
                                                {{ t('cashpass.createEvent.category.generate') }}
                                            </q-btn>
                                        </div>
                                        <q-input v-else :model-value="genesisInputs[1]!.txid" readonly>
                                            <template v-slot:prepend>
                                                <q-icon name="done_all" color="bch"></q-icon>
                                            </template>
                                            <template v-slot:append>
                                                <CopyText :text="genesisInputs[1]!.txid" />
                                            </template>
                                        </q-input>
                                    </FormField>
                                </template>

                                <template v-else>
                                    <FormField class="q-mt-md">
                                        <label>{{ t('cashpass.createEvent.authguard.vaultAddress') }}</label>
                                        <q-select v-model="authKeySelected" :options="existingVaultOptions" outlined
                                            emit-value map-options />
                                    </FormField>
                                </template>

                                <q-stepper-navigation class="flex justify-end q-gutter-sm">
                                    <q-btn flat @click="step = 1" :label="t('cashpass.createEvent.back')" rounded />
                                    <q-btn @click="step = 3" color="primary" :label="t('cashpass.createEvent.next')"
                                        :disable="!isAuthguardStepDone" rounded />
                                </q-stepper-navigation>
                            </q-step>

                            <!-- Step 3: event details -->
                            <q-step :name="3" :title="t('cashpass.createEvent.steps.details')" icon="event"
                                :done="eventDetailsDone">
                                <div class="text-h6 text-primary q-mb-md">
                                    {{ t('cashpass.createEvent.details.title') }}
                                </div>

                                <q-input v-model="eventName" outlined :label="t('cashpass.createEvent.details.eventName')"
                                    :hint="t('cashpass.createEvent.details.eventNameHint')" lazy-rules
                                    :rules="[(value: string) => Boolean(value?.trim()) || t('cashpass.createEvent.error.eventNameRequired')]" />

                                <q-input v-model="eventDescription" outlined type="textarea" autogrow
                                    class="q-mt-md" :label="t('cashpass.createEvent.details.eventDescription')"
                                    :hint="t('cashpass.createEvent.details.eventDescriptionHint')" />

                                <q-input v-model="ticketSymbol" outlined class="q-mt-md"
                                    :label="t('cashpass.createEvent.details.ticketSymbol')"
                                    :hint="t('cashpass.createEvent.details.ticketSymbolHint')"
                                    :rules="symbolRules"
                                    @update:model-value="value => ticketSymbol = String(value ?? '').toUpperCase()" />

                                <q-input v-model="eventDateTime" outlined class="q-mt-md" type="datetime-local"
                                    :label="t('cashpass.createEvent.details.eventDateTime')"
                                    :hint="t('cashpass.createEvent.details.eventDateTimeHint')"
                                    :rules="[eventDateTimeRule]" />

                                <div class="bg-grey-9 rounded-borders q-pa-md q-mt-lg">
                                    <div class="text-subtitle2 text-white text-weight-medium">
                                        {{ t('cashpass.createEvent.details.templateTitle') }}
                                    </div>
                                    <div class="text-caption text-grey-5 q-mt-xs">
                                        {{ t('cashpass.createEvent.details.templateDescription') }}
                                    </div>

                                    <div class="text-overline text-grey-6 q-mt-md">
                                        {{ t('cashpass.createEvent.details.fields') }}
                                    </div>
                                    <q-list dense>
                                        <q-item v-for="(field, key) in cashpassFields" :key="key" class="q-px-none">
                                            <q-item-section>
                                                <q-item-label class="text-white">
                                                    {{ field.name || key }}
                                                    <span class="text-caption text-grey-5">({{ field.encoding.type }})</span>
                                                </q-item-label>
                                                <q-item-label caption class="text-grey-5">
                                                    {{ field.description }}
                                                </q-item-label>
                                            </q-item-section>
                                        </q-item>
                                    </q-list>

                                    <div class="text-overline text-grey-6 q-mt-md">
                                        {{ t('cashpass.createEvent.details.tiers') }}
                                    </div>
                                    <div class="row q-gutter-xs">
                                        <q-chip v-for="tier in tiers" :key="tier.type" dense color="grey-8"
                                            text-color="white">
                                            {{ tier.name }}
                                        </q-chip>
                                    </div>

                                    <div class="text-overline text-grey-6 q-mt-md">
                                        {{ t('cashpass.createEvent.details.bytecode') }}
                                    </div>
                                    <div class="text-caption text-mono text-grey-4 word-break-all">
                                        {{ bytecode }}
                                    </div>
                                </div>

                                <q-stepper-navigation class="flex justify-end q-gutter-sm">
                                    <q-btn flat @click="step = 2" :label="t('cashpass.createEvent.back')" rounded />
                                    <q-btn @click="step = 4" color="primary" :label="t('cashpass.createEvent.next')"
                                        :disable="!eventDetailsDone" rounded />
                                </q-stepper-navigation>
                            </q-step>

                            <!-- Step 4: venue map + review -->
                            <q-step :name="4" :title="t('cashpass.createEvent.steps.venue')" icon="map"
                                :done="venueMapReady">
                                <div class="text-h6 text-primary q-mb-xs">
                                    {{ t('cashpass.createEvent.venue.title') }}
                                </div>
                                <div class="text-caption text-grey-5 q-mb-md">
                                    {{ t('cashpass.createEvent.venue.description') }}
                                </div>

                                <div class="bg-grey-9 rounded-borders q-pa-md q-mb-md">
                                    <q-checkbox v-model="sequentialSeats" dense color="primary"
                                        :label="t('cashpass.createEvent.venue.sequentialSeats')"
                                        @update:model-value="onSequentialSeatsToggle" />
                                    <div class="text-caption text-grey-5">
                                        {{ t('cashpass.createEvent.venue.sequentialSeatsHint') }}
                                    </div>
                                    <q-input v-if="sequentialSeats" v-model.number="seatCount" type="number" :min="1"
                                        outlined dark dense class="q-mt-sm"
                                        :label="t('cashpass.createEvent.venue.seatCount')" lazy-rules
                                        :rules="[(value: number) => (Number.isInteger(value) && value > 0) || t('cashpass.createEvent.venue.seatCountInvalid')]" />
                                </div>

                                <q-file ref="venueImageFileRef" v-model="venueImageFile" accept="image/*" class="hidden"
                                    @rejected="onImageRejected" />

                                <div class="row items-center q-gutter-sm">
                                    <q-btn color="secondary" outline icon="upload"
                                        :label="venueImageUri ? t('cashpass.createEvent.venue.replace') : t('cashpass.createEvent.venue.upload')"
                                        :loading="venueImageUploading" :disable="venueImageUploading"
                                        @click="venueImageFileRef?.pickFiles()" />
                                    <q-btn v-if="venueImageUri" flat color="negative" icon="delete"
                                        :label="t('cashpass.createEvent.venue.remove')" @click="removeVenueImage" />
                                    <span class="text-caption text-grey-5">
                                        {{ t('cashpass.createEvent.venue.optional') }}
                                    </span>
                                </div>

                                <div v-if="venueImageDisplayUri" class="q-mt-md">
                                    <div class="text-caption text-grey-5 q-mb-xs">
                                        {{ sequentialSeats
                                            ? t('cashpass.createEvent.venue.sequentialSeatsPlaced')
                                            : t('cashpass.createEvent.venue.clickToAdd') }}
                                    </div>
                                    <VenueMapEditor :image-src="venueImageDisplayUri" :seats="seatMarkers"
                                        :disabled="sequentialSeats" @place="onPlaceSeat" @edit="onEditSeat" />
                                </div>
                                <div v-else class="bg-grey-9 rounded-borders q-pa-md text-center text-grey-5 q-mt-md">
                                    <q-icon name="map" size="32px" class="q-mb-xs" />
                                    <div class="text-caption">{{ t('cashpass.createEvent.venue.noImage') }}</div>
                                </div>

                                <div class="flex items-center justify-between q-mt-md">
                                    <div class="text-subtitle2 text-white">
                                        {{ t('cashpass.createEvent.venue.seats') }}
                                    </div>
                                    <q-btn flat dense no-caps color="secondary" icon="add"
                                        :disable="!venueImageUri || venueImageUploading || sequentialSeats"
                                        :label="t('cashpass.createEvent.venue.addSeat')" @click="onPlaceSeat({ x: 0.5, y: 0.5 })" />
                                </div>

                                <q-list v-if="seatMarkers.length > 0" dense separator class="q-mt-sm">
                                    <q-item v-for="seat in seatMarkers" :key="seat.id">
                                        <q-item-section avatar>
                                            <q-icon name="event_seat" color="primary" />
                                        </q-item-section>
                                        <q-item-section>
                                            <q-item-label class="text-white text-mono">
                                                {{ seatToLocation(seat) }}
                                            </q-item-label>
                                            <q-item-label caption class="text-grey-5">
                                                {{ SeatMode[seatToSeatMode(seat)] }}
                                            </q-item-label>
                                        </q-item-section>
                                        <q-item-section side>
                                            <div v-if="!sequentialSeats" class="row q-gutter-xs">
                                                <q-btn flat dense round icon="edit" color="secondary"
                                                    @click="onEditSeat(seat)" />
                                                <q-btn flat dense round icon="delete" color="negative"
                                                    @click="removeSeat(seat)" />
                                            </div>
                                        </q-item-section>
                                    </q-item>
                                </q-list>
                                <div v-else class="text-caption text-grey-6 q-mt-sm">
                                    {{ t('cashpass.createEvent.venue.noSeats') }}
                                </div>

                                <div class="bg-grey-9 rounded-borders q-pa-md q-mt-lg">
                                    <div class="text-subtitle2 text-white text-weight-medium">
                                        {{ t('cashpass.createEvent.review.title') }}
                                    </div>
                                    <div class="row q-col-gutter-md q-mt-xs">
                                        <div class="col-12 col-sm-6">
                                            <div class="text-caption text-grey-5">
                                                {{ t('cashpass.createEvent.details.eventName') }}
                                            </div>
                                            <div class="text-body2">{{ eventName || '—' }}</div>
                                        </div>
                                        <div class="col-12 col-sm-6">
                                            <div class="text-caption text-grey-5">
                                                {{ t('cashpass.createEvent.details.ticketSymbol') }}
                                            </div>
                                            <div class="text-body2 text-mono">{{ ticketSymbol || '—' }}</div>
                                        </div>
                                        <div class="col-12 col-sm-6">
                                            <div class="text-caption text-grey-5">
                                                {{ t('cashpass.createEvent.details.eventDateTime') }}
                                            </div>
                                            <div class="text-body2">{{ eventDateTime ? new Date(eventDateTime).toLocaleString() : '—' }}</div>
                                        </div>
                                        <div class="col-12 col-sm-6">
                                            <div class="text-caption text-grey-5">
                                                {{ t('cashpass.createEvent.venue.seats') }}
                                            </div>
                                            <div class="text-body2">{{ seatMarkers.length }}</div>
                                        </div>
                                    </div>
                                </div>

                                <q-stepper-navigation class="flex justify-end q-gutter-sm">
                                    <q-btn flat @click="step = 3" :label="t('cashpass.createEvent.back')" rounded />
                                    <q-btn color="primary" :label="t('cashpass.createEvent.review.submit')"
                                        :disable="!canSubmit" :loading="submitting" @click="onCreate" rounded />
                                </q-stepper-navigation>
                            </q-step>
                        </q-stepper>
                    </q-card-section>
                </q-card>
            </div>
        </div>
    </q-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useCreateTokenFlow } from 'src/composables/useCreateTokenFlow'
import type { IdentitySnapshot } from 'src/core/bcmr/bcmr-v2.schema'
import type { CreateBcmrOptions } from 'src/core/bcmr/registry-helpers'
import { isReservedTokenSymbol } from 'src/core/bcmr'
import { NFTCapability } from 'mainnet-js'
import { uploadFile } from 'src/core/ipfs/upload-file'
import { ipfsToGatewayUrl } from 'src/core/ipfs'
import { db } from 'src/core/client-db'
import {
    MAX_SEAT_TEXT_BYTES,
    SeatMode,
    bytecode,
    createEventTicketRegistryTemplate,
    encodeEventHeaderCommitment,
    fields as cashpassFields,
    generateSequentialSeats,
    seatToLocation,
    seatToSeatMode,
    tiers,
    validateVenueMap,
    withEventTime,
    withVenueSchematics,
    type VenueMap,
    type VenueSeat,
    type VenueSeatValidationError,
} from 'src/core/protocols/cashpass'
import FormField from 'src/components/FormField.vue'
import CopyText from 'src/components/CopyText.vue'
import VenueMapEditor from 'src/components/cashpass/VenueMapEditor.vue'
import SeatMarkerDialog from 'src/components/dialogs/SeatMarkerDialog.vue'

const $q = useQuasar()
const { t } = useI18n()
const router = useRouter()

const {
    authguardState,
    authkeys,
    genesisInputs,
    authKeySelected,
    tokenCategory,
    existingVaultOptions,
    isAuthguardStepDone,
    syncWallet,
    onGenerateGenesisInput,
    onSubmit: submitToken,
} = useCreateTokenFlow()

// Accept either case while typing; the field and the submitted symbol are upper-cased.
const SYMBOL_PATTERN = /^[-A-Za-z0-9]+$/

const step = ref(1)
const submitting = ref(false)

const eventName = ref('')
const eventDescription = ref('')
const ticketSymbol = ref('')
const eventDateTime = ref('')

const authguardOptions = computed(() => [
    { label: t('cashpass.createEvent.authguard.newOption'), value: 'new' },
    {
        label: t('cashpass.createEvent.authguard.existingOption'),
        value: 'existing',
        disable: authkeys.value.length === 0,
    },
])

const symbolRules = [
    (value: string) => Boolean(value?.trim()) || t('cashpass.createEvent.error.symbolRequired'),
    (value: string) => SYMBOL_PATTERN.test(value?.trim() || '') || t('cashpass.createEvent.error.symbolFormat'),
    (value: string) => !isReservedTokenSymbol(value) || t('cashpass.createEvent.error.symbolReserved'),
]

const eventTimeSeconds = computed(() => {
    if (!eventDateTime.value) return undefined
    const milliseconds = new Date(eventDateTime.value).getTime()
    if (!Number.isFinite(milliseconds)) return undefined
    return Math.floor(milliseconds / 1000)
})

const eventDateTimeRule = (value: string) => {
    if (!value) return t('cashpass.createEvent.error.eventDateTimeRequired')
    const seconds = eventTimeSeconds.value
    if (seconds === undefined) return t('cashpass.createEvent.error.eventDateTimeInvalid')
    if (seconds <= Math.floor(Date.now() / 1000)) return t('cashpass.createEvent.error.eventDateTimePast')
    return true
}

const eventDetailsDone = computed(() =>
    Boolean(eventName.value.trim()) &&
    SYMBOL_PATTERN.test(ticketSymbol.value.trim()) &&
    !isReservedTokenSymbol(ticketSymbol.value) &&
    eventDateTimeRule(eventDateTime.value) === true
)

// Venue map state
const venueImageFile = ref<File | null>(null)
const venueImageFileRef = ref()
const venueImageUploading = ref(false)
const venueImageUri = ref('')
const venueImagePreview = ref('')
const seatMarkers = ref<VenueSeat[]>([])
const sequentialSeats = ref(false)
const seatCount = ref(1)

const sequentialSeatsValid = computed(() =>
    !sequentialSeats.value || (Number.isInteger(seatCount.value) && seatCount.value > 0)
)

/** Replaces the markers with a numbered grid; positions spread over the venue image. */
const applySequentialSeats = () => {
    seatMarkers.value = generateSequentialSeats(seatCount.value)
}

const onSequentialSeatsToggle = (enabled: boolean | null) => {
    if (enabled) {
        if (!Number.isInteger(seatCount.value) || seatCount.value < 1) {
            seatCount.value = Math.max(seatMarkers.value.length, 1)
        }
        applySequentialSeats()
        return
    }
    // Leaving sequential mode drops the generated markers so hand placement starts clean.
    seatMarkers.value = []
}

watch(seatCount, (count) => {
    if (!sequentialSeats.value) return
    if (!Number.isInteger(count) || count < 1) return
    applySequentialSeats()
})

const venueImageDisplayUri = computed(() => {
    if (venueImagePreview.value) return venueImagePreview.value
    return venueImageUri.value ? ipfsToGatewayUrl(venueImageUri.value) : ''
})

const venueMap = computed<VenueMap | undefined>(() => {
    if (!venueImageUri.value) return undefined
    return {
        imageUri: venueImageUri.value,
        seats: seatMarkers.value,
    }
})

const venueMapReady = computed(() =>
    !venueImageUploading.value && Boolean(validateVenueMap(venueMap.value) === undefined)
)

const canSubmit = computed(() =>
    eventDetailsDone.value &&
    !venueImageUploading.value &&
    !submitting.value &&
    sequentialSeatsValid.value &&
    (seatMarkers.value.length === 0 || Boolean(venueImageUri.value)) &&
    validateVenueMap(venueMap.value) === undefined
)

const seatErrorText = (error: VenueSeatValidationError) =>
    t(`cashpass.seatDialog.errors.${error}`, { max: MAX_SEAT_TEXT_BYTES })

const toDateTimeLocal = (seconds: number): string => {
    const date = new Date(seconds * 1000)
    const pad = (value: number) => String(value).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

let loadedAuthbase = ''
let suppressVenueSave = false
let venueSaveTimer: ReturnType<typeof setTimeout> | undefined

const resetVenueMap = () => {
    if (venueImagePreview.value) {
        URL.revokeObjectURL(venueImagePreview.value)
    }
    venueImagePreview.value = ''
    venueImageUri.value = ''
    venueImageFile.value = null
    seatMarkers.value = []
}

const persistVenueMap = async () => {
    const category = tokenCategory.value
    if (!category) return

    if (!venueImageUri.value && seatMarkers.value.length === 0) {
        await db.deleteVenueMap(category)
        return
    }

    await db.saveVenueMap({
        authbase: category,
        category,
        imageUri: venueImageUri.value,
        seats: JSON.parse(JSON.stringify(seatMarkers.value)) as VenueSeat[],
        eventTime: eventTimeSeconds.value ?? 0,
        sequentialSeats: sequentialSeats.value,
        seatCount: seatCount.value,
    })
}

const scheduleVenueSave = () => {
    if (suppressVenueSave || !loadedAuthbase) return
    if (venueSaveTimer) clearTimeout(venueSaveTimer)
    venueSaveTimer = setTimeout(() => { void persistVenueMap() }, 400)
}

const openSeatDialog = (position?: { x: number; y: number }, seat?: VenueSeat) => {
    if (!venueImageUri.value || sequentialSeats.value) return

    $q.dialog({
        component: SeatMarkerDialog,
        componentProps: {
            seat,
            seats: seatMarkers.value,
            position,
        },
    }).onOk((result: VenueSeat) => {
        const index = seatMarkers.value.findIndex((item) => item.id === result.id)
        if (index >= 0) {
            seatMarkers.value.splice(index, 1, result)
        } else {
            seatMarkers.value.push(result)
        }
    })
}

const onPlaceSeat = (position: { x: number; y: number }) => {
    openSeatDialog(position)
}

const onEditSeat = (seat: VenueSeat) => {
    openSeatDialog(undefined, seat)
}

const removeSeat = (seat: VenueSeat) => {
    seatMarkers.value = seatMarkers.value.filter((item) => item.id !== seat.id)
}

const onImageRejected = () => {
    $q.notify({ type: 'negative', message: t('cashpass.createEvent.venue.imageRejected') })
}

const removeVenueImage = () => {
    resetVenueMap()
}

watch(venueImageFile, async (file) => {
    if (!file) return

    if (!file.type.startsWith('image/')) {
        onImageRejected()
        venueImageFile.value = null
        return
    }

    if (venueImagePreview.value) URL.revokeObjectURL(venueImagePreview.value)
    venueImagePreview.value = URL.createObjectURL(file)
    venueImageUploading.value = true

    try {
        const upload = await uploadFile(file, file.name || 'venue-map')
        if (!upload.cid) throw new Error(t('cashpass.createEvent.venue.uploadFailed'))
        venueImageUri.value = `ipfs://${upload.cid}`
    } catch {
        venueImageUri.value = ''
        if (venueImagePreview.value) URL.revokeObjectURL(venueImagePreview.value)
        venueImagePreview.value = ''
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.venue.uploadFailed') })
    } finally {
        venueImageUploading.value = false
        // Clear the picker so choosing the same file again still fires a change.
        venueImageFile.value = null
    }
})

watch([venueImageUri, seatMarkers, eventTimeSeconds, seatCount, sequentialSeats], scheduleVenueSave, { deep: true })

watch(tokenCategory, async (category) => {
    if (!category || category === loadedAuthbase) return

    suppressVenueSave = true
    try {
        const saved = await db.getVenueMap(category)
        if (saved) {
            // Drop any preview belonging to the previous category before showing the saved map.
            if (venueImagePreview.value) URL.revokeObjectURL(venueImagePreview.value)
            venueImagePreview.value = ''
            venueImageFile.value = null
            venueImageUri.value = saved.imageUri
            seatMarkers.value = saved.seats.map((seat) => ({ ...seat }))
            sequentialSeats.value = Boolean(saved.sequentialSeats)
            seatCount.value = saved.seatCount && saved.seatCount > 0
                ? saved.seatCount
                : Math.max(saved.seats.length, 1)
            if (saved.eventTime) {
                eventDateTime.value = toDateTimeLocal(saved.eventTime)
            }
        } else {
            resetVenueMap()
        }
    } finally {
        loadedAuthbase = category
        suppressVenueSave = false
    }
})

const buildIdentitySnapshot = (eventTime: number): IdentitySnapshot => withVenueSchematics(withEventTime({
    name: eventName.value.trim(),
    description: eventDescription.value.trim(),
    token: {
        category: tokenCategory.value,
        symbol: ticketSymbol.value.trim().toUpperCase(),
        decimals: 0,
        nfts: {
            parse: {
                bytecode: '',
                types: {},
            },
        },
    },
    uris: {},
}, eventTime), venueImageUri.value)

const buildCashpassRegistry = (options: CreateBcmrOptions) =>
    createEventTicketRegistryTemplate({ ...options, tiers })

const onCreate = async () => {
    if (!eventDetailsDone.value) {
        step.value = 3
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.review.missingDetails') })
        return
    }

    if (venueImageUploading.value) {
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.review.uploading') })
        return
    }

    if (seatMarkers.value.length > 0 && !venueImageUri.value) {
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.error.imageRequiredForSeats') })
        return
    }

    const mapError = validateVenueMap(venueMap.value)
    if (mapError) {
        $q.notify({ type: 'negative', message: seatErrorText(mapError) })
        return
    }

    if (!isAuthguardStepDone.value) {
        step.value = 2
        return
    }

    const eventTime = eventTimeSeconds.value
    if (eventTime === undefined) {
        step.value = 3
        return
    }

    submitting.value = true
    try {
        await persistVenueMap()
        await submitToken({
            identitySnapshot: buildIdentitySnapshot(eventTime),
            tokenSpec: {
                amount: 0n,
                nft: {
                    capability: NFTCapability.minting,
                    commitment: encodeEventHeaderCommitment(eventTime),
                },
            },
            registryBuilder: buildCashpassRegistry,
            successMessage: t('cashpass.createEvent.successMessage', { name: eventName.value.trim() }),
            activityMessage: t('cashpass.createEvent.activityMessage', { name: eventName.value.trim() }),
            onSuccess: () => router.push({ name: 'managed-tokens' }),
        })
    } finally {
        submitting.value = false
    }
}

onMounted(async () => {
    await syncWallet()
})

onBeforeUnmount(() => {
    if (venueSaveTimer) {
        clearTimeout(venueSaveTimer)
        // Flush a pending debounce so a quick navigation cannot lose the last change.
        void persistVenueMap()
    }
    if (venueImagePreview.value) URL.revokeObjectURL(venueImagePreview.value)
})
</script>
