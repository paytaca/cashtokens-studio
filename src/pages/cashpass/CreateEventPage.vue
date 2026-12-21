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
                                        {{ t('cashpass.createEvent.config.title') }}
                                    </div>
                                    <div class="text-caption text-grey-5 q-mt-xs">
                                        {{ t('cashpass.createEvent.config.description') }}
                                    </div>

                                    <div class="text-overline text-grey-6 q-mt-md">
                                        {{ t('cashpass.createEvent.config.seatingMode') }}
                                    </div>
                                    <q-option-group v-model="seatingMode" :options="seatingModeOptions" type="radio"
                                        inline dense />
                                    <div class="text-caption text-grey-5 q-mt-xs">{{ seatingModeHint }}</div>

                                    <div class="flex items-center justify-between q-mt-md">
                                        <div class="text-overline text-grey-6">
                                            {{ t('cashpass.createEvent.config.tiers') }}
                                        </div>
                                        <q-btn flat dense no-caps color="secondary" icon="add"
                                            :label="t('cashpass.createEvent.config.addTier')"
                                            :disable="tiersDraft.length >= 255" @click="addTierDraft" />
                                    </div>

                                    <q-card v-for="(tier, index) in tiersDraft" :key="tier.type" flat
                                        class="bg-dark q-pa-md q-mt-sm rounded-borders">
                                        <div class="row items-center q-gutter-sm">
                                            <q-badge color="grey-8" class="text-mono">
                                                {{ tierKey(tier.type) }}
                                            </q-badge>
                                            <q-input v-model="tier.name" dense outlined dark class="col"
                                                :label="t('cashpass.createEvent.config.tierName')" />
                                            <q-btn flat dense round icon="delete" color="negative"
                                                :disable="tiersDraft.length <= 1"
                                                @click="removeTierDraft(index)" />
                                        </div>
                                        <div class="row q-col-gutter-sm q-mt-xs">
                                            <div class="col-12 col-sm-6">
                                                <q-input v-model.number="tier.priceSats" type="number" min="0"
                                                    dense outlined dark suffix="sats"
                                                    :label="t('cashpass.createEvent.config.tierPrice')" />
                                            </div>
                                            <div class="col-12 col-sm-6">
                                                <q-input v-model.number="tier.maxQuantity" type="number" min="1"
                                                    dense outlined dark
                                                    :label="t('cashpass.createEvent.config.tierMaxQuantity')" />
                                            </div>
                                        </div>
                                        <q-input v-model="tier.description" dense outlined dark class="q-mt-xs"
                                            :label="t('cashpass.createEvent.config.tierDescription')" />
                                        <div v-if="seatingMode === SeatingMode.Open"
                                            class="row q-col-gutter-sm q-mt-xs">
                                            <div class="col-12 col-sm-6">
                                                <q-select v-model="tier.zoneKind" :options="zoneKindOptions" dense
                                                    outlined dark emit-value map-options
                                                    :label="t('cashpass.createEvent.config.tierZone')" />
                                            </div>
                                            <div class="col-12 col-sm-6">
                                                <q-input v-model="tier.zoneLabel" dense outlined dark
                                                    :disable="tier.zoneKind === 'none'"
                                                    :label="t('cashpass.createEvent.config.tierZoneLabel')"
                                                    :hint="t('cashpass.createEvent.config.tierZoneHint')" />
                                            </div>
                                        </div>
                                    </q-card>

                                    <div class="row q-col-gutter-sm q-mt-md">
                                        <div class="col-12 col-sm-6">
                                            <q-input v-model.number="bufferCount" type="number" min="0" dense
                                                outlined dark
                                                :label="t('cashpass.createEvent.config.bufferCount')"
                                                :hint="t('cashpass.createEvent.config.bufferHint')" />
                                        </div>
                                        <div class="col-12 col-sm-6">
                                            <q-input :model-value="sellableCapacity" dense outlined dark disable
                                                :label="t('cashpass.createEvent.config.sellableCapacity')" />
                                        </div>
                                    </div>
                                    <div class="row items-center q-gutter-sm q-mt-xs">
                                        <q-input :model-value="totalCapacity" dense outlined dark disable
                                            class="col" :label="t('cashpass.createEvent.config.totalCapacity')" />
                                        <q-checkbox v-model="waitlist" dense color="primary"
                                            :label="t('cashpass.createEvent.config.waitlist')" />
                                    </div>
                                </div>

                                <div class="bg-grey-9 rounded-borders q-pa-md q-mt-md">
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

                                <div v-if="seatingMode === SeatingMode.Assigned"
                                    class="bg-grey-9 rounded-borders q-pa-md q-mb-md">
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
                                    <div v-if="sequentialSeats" class="text-caption text-grey-5 q-mt-xs">
                                        {{ t('cashpass.createEvent.venue.sequentialSeatsPick', { available: availableSeatCount }) }}
                                    </div>
                                    <div v-if="sequentialSeats && !sequentialSeatsValid" class="text-negative text-caption q-mt-xs">
                                        {{ t('cashpass.createEvent.venue.sequentialSeatsInvalid') }}
                                    </div>
                                </div>

                                <div v-else class="bg-grey-9 rounded-borders q-pa-md q-mb-md">
                                    <div class="text-subtitle2 text-white text-weight-medium">
                                        {{ t('cashpass.createEvent.venue.openTitle') }}
                                    </div>
                                    <div class="text-caption text-grey-5 q-mt-xs">
                                        {{ t('cashpass.createEvent.venue.openDescription') }}
                                    </div>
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
                                        {{ seatingMode === SeatingMode.Open
                                            ? t('cashpass.createEvent.venue.openMapHint')
                                            : sequentialSeats
                                                ? t('cashpass.createEvent.venue.sequentialSeatsPlaced')
                                                : t('cashpass.createEvent.venue.clickToAdd') }}
                                    </div>
                                    <VenueMapEditor :image-src="venueImageDisplayUri"
                                        :seats="seatingMode === SeatingMode.Assigned ? seatMarkers : []"
                                        :disabled="seatingMode === SeatingMode.Open"
                                        @place="onPlaceSeat" @edit="onEditSeat" />
                                </div>
                                <div v-else class="bg-grey-9 rounded-borders q-pa-md text-center text-grey-5 q-mt-md">
                                    <q-icon name="map" size="32px" class="q-mb-xs" />
                                    <div class="text-caption">{{ t('cashpass.createEvent.venue.noImage') }}</div>
                                </div>

                                <template v-if="seatingMode === SeatingMode.Assigned">
                                    <div class="flex items-center justify-between q-mt-md">
                                        <div class="text-subtitle2 text-white">
                                            {{ t('cashpass.createEvent.venue.seats') }}
                                        </div>
                                        <q-btn flat dense no-caps color="secondary" icon="add"
                                            :disable="!venueImageUri || venueImageUploading || (sequentialSeats && availableSeatCount === 0)"
                                            :label="t('cashpass.createEvent.venue.addSeat')"
                                            @click="onPlaceSeat({ x: 0.5, y: 0.5 })" />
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
                                                <div class="row q-gutter-xs">
                                                    <q-btn v-if="!sequentialSeats" flat dense round icon="edit"
                                                        color="secondary" @click="onEditSeat(seat)" />
                                                    <q-btn flat dense round icon="delete" color="negative"
                                                        @click="removeSeat(seat)" />
                                                </div>
                                            </q-item-section>
                                        </q-item>
                                    </q-list>
                                    <div v-else class="text-caption text-grey-6 q-mt-sm">
                                        {{ t('cashpass.createEvent.venue.noSeats') }}
                                    </div>
                                </template>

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
                                                {{ t('cashpass.createEvent.config.seatingMode') }}
                                            </div>
                                            <div class="text-body2">
                                                {{ seatingMode === SeatingMode.Assigned
                                                    ? t('cashpass.createEvent.config.seatingAssigned')
                                                    : t('cashpass.createEvent.config.seatingOpen') }}
                                                <span v-if="seatingMode === SeatingMode.Assigned" class="text-grey-5">
                                                    · {{ seatMarkers.length }} {{ t('cashpass.createEvent.venue.seats') }}
                                                </span>
                                            </div>
                                        </div>
                                        <div class="col-12 col-sm-6">
                                            <div class="text-caption text-grey-5">
                                                {{ t('cashpass.createEvent.config.totalCapacity') }}
                                            </div>
                                            <div class="text-body2">
                                                {{ totalCapacity }}
                                                <span class="text-grey-5">
                                                    ({{ sellableCapacity }} + {{ normalizedBuffer }})
                                                </span>
                                            </div>
                                        </div>
                                        <div class="col-12 col-sm-6">
                                            <div class="text-caption text-grey-5">
                                                {{ t('cashpass.createEvent.config.waitlist') }}
                                            </div>
                                            <div class="text-body2">{{ waitlist ? t('cashpass.createEvent.config.yes') : t('cashpass.createEvent.config.no') }}</div>
                                        </div>
                                        <div class="col-12">
                                            <div class="text-caption text-grey-5">
                                                {{ t('cashpass.createEvent.config.tiers') }}
                                            </div>
                                            <div class="row q-gutter-xs q-mt-xs">
                                                <q-chip v-for="tier in tiersDraft" :key="tier.type" dense
                                                    color="grey-8" text-color="white">
                                                    {{ tier.name }} · {{ tier.priceSats }} sats ·
                                                    {{ tier.maxQuantity }}<template
                                                        v-if="tier.zoneKind !== 'none' && tier.zoneLabel.trim()">
                                                        · {{ tier.zoneKind === 'gate'
                                                            ? t('cashpass.zone.gate', { label: tier.zoneLabel.trim() })
                                                            : t('cashpass.zone.section', { label: tier.zoneLabel.trim() }) }}</template>
                                                </q-chip>
                                            </div>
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
import type { Network } from 'cashscript'
import { binToHex, cashAddressToLockingBytecode, decodeCashAddress } from 'bitauth-libauth-v3'
import { NFTCapability } from 'mainnet-js'
import { useCreateTokenFlow } from 'src/composables/useCreateTokenFlow'
import { useWalletSigner } from 'src/composables/useWalletSigner'
import type { IdentitySnapshot } from 'src/core/bcmr/bcmr-v2.schema'
import type { CreateBcmrOptions } from 'src/core/bcmr/registry-helpers'
import { isReservedTokenSymbol } from 'src/core/bcmr'
import { createAuthguardContract } from 'src/core/authguard'
import { MAX_VM_NUMBER } from 'src/core/constants'
import { db } from 'src/core/client-db'
import { uploadFile } from 'src/core/ipfs/upload-file'
import { ipfsToGatewayUrl } from 'src/core/ipfs'
import {
    MAX_SEAT_TEXT_BYTES,
    SeatMode,
    SeatingMode,
    availableSeatNumbers,
    bytecode,
    createEventTicketRegistryTemplate,
    encodeEventHeaderCommitment,
    encodeTierMinterCommitment,
    fields as cashpassFields,
    getTicketFields,
    isTicketTierZoneValid,
    nextTierType,
    seatToLocation,
    seatToSeatMode,
    tiers as defaultTiers,
    tierKey,
    validateVenueMap,
    withEventTime,
    withVenueSchematics,
    type EventSupplyMetadata,
    type TicketTier,
    type TicketTierZone,
    type VenueMap,
    type VenueSeat,
    type VenueSeatValidationError,
} from 'src/core/protocols/cashpass'
import { createCashpassContracts } from 'src/core/protocols/cashpass/contracts'
import FormField from 'src/components/FormField.vue'
import CopyText from 'src/components/CopyText.vue'
import VenueMapEditor from 'src/components/cashpass/VenueMapEditor.vue'
import SeatMarkerDialog from 'src/components/dialogs/SeatMarkerDialog.vue'
import SeatNumberPickerDialog from 'src/components/dialogs/SeatNumberPickerDialog.vue'

const $q = useQuasar()
const { t } = useI18n()
const router = useRouter()
const { wallet } = useWalletSigner()

const {
    authguardState,
    authkeys,
    genesisInputs,
    authKeySelected,
    tokenCategory,
    authKeyNftCategory,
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

const seatingMode = ref<SeatingMode>(SeatingMode.Open)

/**
 * A tier while it is being edited. The zone picker is UI-only state, so the draft keeps a `none`
 * sentinel plus the raw label and folds them into `TicketTier.zone` only on submit.
 */
type TierDraft = TicketTier & {
    zoneKind: 'none' | TicketTierZone['kind']
    zoneLabel: string
}

const toTierDraft = (tier: TicketTier): TierDraft => ({
    ...tier,
    zoneKind: tier.zone?.kind ?? 'none',
    zoneLabel: tier.zone?.label ?? '',
})

/** Folds a draft back into a tier, dropping the zone when the event assigns seats. */
const toTicketTier = (draft: TierDraft): TicketTier => {
    const { zoneKind, zoneLabel, ...tier } = draft
    const label = zoneLabel.trim()
    const zone = seatingMode.value === SeatingMode.Open && zoneKind !== 'none' && label
        ? { kind: zoneKind, label }
        : undefined
    return { ...tier, zone }
}

const tiersDraft = ref<TierDraft[]>(structuredClone(defaultTiers).map(toTierDraft))
const bufferCount = ref(0)
const waitlist = ref(false)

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

const seatingModeOptions = computed(() => [
    { label: t('cashpass.createEvent.config.seatingOpen'), value: SeatingMode.Open },
    { label: t('cashpass.createEvent.config.seatingAssigned'), value: SeatingMode.Assigned },
])

const seatingModeHint = computed(() =>
    seatingMode.value === SeatingMode.Assigned
        ? t('cashpass.createEvent.config.seatingAssignedHint')
        : t('cashpass.createEvent.config.seatingOpenHint')
)

const zoneKindOptions = computed(() => [
    { label: t('cashpass.createEvent.config.tierZoneNone'), value: 'none' },
    { label: t('cashpass.createEvent.config.tierZoneSection'), value: 'section' },
    { label: t('cashpass.createEvent.config.tierZoneGate'), value: 'gate' },
])

const tiersValid = computed(() =>
    tiersDraft.value.length > 0 &&
    tiersDraft.value.every((tier) =>
        Boolean(tier.name.trim()) &&
        Number.isInteger(tier.priceSats) &&
        tier.priceSats >= 0 &&
        Number.isInteger(tier.maxQuantity) &&
        tier.maxQuantity > 0 &&
        tier.maxQuantity <= 0xFFFFFFFF &&
        (seatingMode.value !== SeatingMode.Open ||
            tier.zoneKind === 'none' ||
            isTicketTierZoneValid({ kind: tier.zoneKind, label: tier.zoneLabel }))
    )
)

const sellableCapacity = computed(() =>
    tiersDraft.value.reduce((total, tier) => {
        const quantity = Number(tier.maxQuantity)
        return total + (Number.isFinite(quantity) && quantity > 0 ? quantity : 0)
    }, 0)
)

const normalizedBuffer = computed(() =>
    Number.isInteger(bufferCount.value) && bufferCount.value >= 0 ? bufferCount.value : 0
)

const totalCapacity = computed(() => sellableCapacity.value + normalizedBuffer.value)

const addTierDraft = () => {
    const type = nextTierType(tiersDraft.value)
    if (type === undefined) return
    tiersDraft.value.push({
        type,
        name: t('cashpass.createEvent.config.newTierName', { type }),
        description: '',
        fields: getTicketFields(),
        priceSats: 0,
        maxQuantity: 1,
        zoneKind: 'none',
        zoneLabel: '',
    })
}

const removeTierDraft = (index: number) => {
    if (tiersDraft.value.length <= 1) return
    tiersDraft.value.splice(index, 1)
}

// Owner address for the cashier/seller contracts. The wallet's receive address is a stable
// P2PKH, so the cashier can pay out long after the event page is closed.
const cashpassContracts = computed(() => {
    const category = tokenCategory.value
    const authkeyCategory = authKeyNftCategory.value
    const eventTime = eventTimeSeconds.value
    const ownerAddress = wallet.value?.getDepositAddress(0)
    if (!category || !authkeyCategory || eventTime === undefined || !ownerAddress) return undefined

    const owner = decodeCashAddress(ownerAddress)
    if (typeof owner === 'string') return undefined
    const ownerLockingBytecode = cashAddressToLockingBytecode(ownerAddress)
    if (typeof ownerLockingBytecode === 'string') return undefined

    const network = import.meta.env.VITE_BCH_NETWORK as Network
    const authguard = createAuthguardContract({ authkeyTokenId: authkeyCategory, network })

    return createCashpassContracts({
        ticketCategory: category,
        authkeyCategory,
        authguardLockingBytecode: authguard.bytecode,
        ownerPkh: binToHex(owner.payload),
        ownerLockingBytecode: ownerLockingBytecode.bytecode,
        eventEndTime: eventTime,
        network,
    })
})

const tierMinters = computed(() => {
    const contracts = cashpassContracts.value
    if (!contracts) return []
    return tiersDraft.value.map((tier) => ({
        address: contracts.minter.address,
        commitment: encodeTierMinterCommitment({
            tier: tier.type,
            remaining: tier.maxQuantity,
        }),
    }))
})

const eventSupply = computed<EventSupplyMetadata>(() => {
    const ownerAddress = wallet.value?.getDepositAddress(0)
    const owner = ownerAddress ? decodeCashAddress(ownerAddress) : undefined
    const ownerPkh = owner && typeof owner !== 'string' ? binToHex(owner.payload) : undefined
    return {
        seatingMode: seatingMode.value,
        totalCapacity: totalCapacity.value,
        bufferCount: normalizedBuffer.value,
        waitlist: waitlist.value,
        ownerPkh,
    }
})

// Venue map state
const venueImageFile = ref<File | null>(null)
const venueImageFileRef = ref()
const venueImageUploading = ref(false)
const venueImageUri = ref('')
const venueImagePreview = ref('')
const seatMarkers = ref<VenueSeat[]>([])
const sequentialSeats = ref(false)
const seatCount = ref(1)

const availableSeatNumbersList = computed(() =>
    availableSeatNumbers(seatCount.value, seatMarkers.value)
)
const availableSeatCount = computed(() => availableSeatNumbersList.value.length)

const sequentialSeatsValid = computed(() => {
    if (seatingMode.value === SeatingMode.Open) return seatMarkers.value.length === 0
    if (!sequentialSeats.value) return true
    if (!Number.isInteger(seatCount.value) || seatCount.value < 1) return false

    return seatMarkers.value.every((seat) => {
        const number = Number(seat.seat)
        return Number.isInteger(number) && number >= 1 && number <= seatCount.value
    })
})

// Sequential mode never auto-places markers: the issuer clicks the map and picks a number.
const onSequentialSeatsToggle = (enabled: boolean | null) => {
    if (!enabled) return
    if (!Number.isInteger(seatCount.value) || seatCount.value < 1) {
        seatCount.value = Math.max(seatMarkers.value.length, 1)
    }
}

watch(seatingMode, (mode) => {
    if (mode === SeatingMode.Open) {
        seatMarkers.value = []
        sequentialSeats.value = false
    }
})

const venueImageDisplayUri = computed(() => {
    if (venueImagePreview.value) return venueImagePreview.value
    return venueImageUri.value ? ipfsToGatewayUrl(venueImageUri.value) : ''
})

const venueMap = computed<VenueMap | undefined>(() => {
    if (!venueImageUri.value) return undefined
    return {
        imageUri: venueImageUri.value,
        seats: seatingMode.value === SeatingMode.Assigned ? seatMarkers.value : [],
    }
})

const canSubmit = computed(() =>
    eventDetailsDone.value &&
    tiersValid.value &&
    !venueImageUploading.value &&
    !submitting.value &&
    sequentialSeatsValid.value &&
    (seatingMode.value === SeatingMode.Open || seatMarkers.value.length === 0 || Boolean(venueImageUri.value)) &&
    validateVenueMap(venueMap.value) === undefined &&
    Boolean(cashpassContracts.value)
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

    const assigned = seatingMode.value === SeatingMode.Assigned
    const seats = assigned ? seatMarkers.value : []

    if (!venueImageUri.value && seats.length === 0) {
        await db.deleteVenueMap(category)
        return
    }

    await db.saveVenueMap({
        authbase: category,
        category,
        imageUri: venueImageUri.value,
        seats: JSON.parse(JSON.stringify(seats)) as VenueSeat[],
        eventTime: eventTimeSeconds.value ?? 0,
        seatingMode: seatingMode.value,
        sequentialSeats: assigned ? sequentialSeats.value : false,
        seatCount: assigned ? seatCount.value : 0,
    })
}

const scheduleVenueSave = () => {
    if (suppressVenueSave || !loadedAuthbase) return
    if (venueSaveTimer) clearTimeout(venueSaveTimer)
    venueSaveTimer = setTimeout(() => { void persistVenueMap() }, 400)
}

const openSeatDialog = (position?: { x: number; y: number }, seat?: VenueSeat) => {
    if (!venueImageUri.value) return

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
    if (seatingMode.value !== SeatingMode.Assigned || !venueImageUri.value) return

    if (!sequentialSeats.value) {
        openSeatDialog(position)
        return
    }

    const available = availableSeatNumbersList.value
    if (available.length === 0) {
        $q.notify({ type: 'warning', message: t('cashpass.createEvent.venue.noAvailableSeats') })
        return
    }

    $q.dialog({
        component: SeatNumberPickerDialog,
        componentProps: { available },
    }).onOk((seatNumber: string) => {
        seatMarkers.value.push({
            id: `seq-${seatNumber}-${Date.now()}`,
            x: position.x,
            y: position.y,
            seat: seatNumber,
        })
    })
}

const onEditSeat = (seat: VenueSeat) => {
    if (sequentialSeats.value) return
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

watch(
    [venueImageUri, seatMarkers, eventTimeSeconds, seatCount, sequentialSeats, seatingMode],
    scheduleVenueSave,
    { deep: true }
)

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
            seatingMode.value = saved.seatingMode === SeatingMode.Assigned || saved.seats.length > 0
                ? SeatingMode.Assigned
                : SeatingMode.Open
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

const buildCashpassRegistry = (options: CreateBcmrOptions) => {
    const contracts = cashpassContracts.value
    if (!contracts) throw new Error('CashPass contracts are not ready')

    return createEventTicketRegistryTemplate({
        ...options,
        tiers: tiersDraft.value.map(toTicketTier),
        supply: {
            ...eventSupply.value,
            minterAddress: contracts.minter.address,
            sellerAddress: contracts.seller.address,
            cashierAddress: contracts.cashier.address,
        },
    })
}

const onCreate = async () => {
    if (!eventDetailsDone.value) {
        step.value = 3
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.review.missingDetails') })
        return
    }

    if (!tiersValid.value) {
        step.value = 3
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.error.tiersInvalid') })
        return
    }

    if (venueImageUploading.value) {
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.review.uploading') })
        return
    }

    if (!sequentialSeatsValid.value) {
        step.value = 4
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.venue.sequentialSeatsInvalid') })
        return
    }

    if (seatingMode.value === SeatingMode.Assigned && seatMarkers.value.length > 0 && !venueImageUri.value) {
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.error.imageRequiredForSeats') })
        return
    }

    if (seatingMode.value === SeatingMode.Open && seatMarkers.value.length > 0) {
        seatMarkers.value = []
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

    if (!cashpassContracts.value || tierMinters.value.length !== tiersDraft.value.length) {
        $q.notify({ type: 'negative', message: t('cashpass.createEvent.error.contractsUnavailable') })
        return
    }

    submitting.value = true
    try {
        await persistVenueMap()
        await submitToken({
            identitySnapshot: buildIdentitySnapshot(eventTime),
            tokenSpec: {
                // Genesis mints the maximum fungible amount; capacity is enforced per tier.
                amount: MAX_VM_NUMBER,
                nft: {
                    capability: NFTCapability.minting,
                    commitment: encodeEventHeaderCommitment(eventTime),
                },
            },
            tierMinters: tierMinters.value,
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
