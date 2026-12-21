<template>
    <q-dialog ref="dialogRef" @hide="onDialogHide">
        <q-card class="q-dialog-plugin bg-dark" style="min-width: min(92vw, 420px)">
            <q-toolbar class="q-pa-md q-pb-none">
                <q-toolbar-title class="text-h6 text-white text-weight-medium">
                    <q-icon name="event_seat" size="20px" class="q-mr-sm" color="primary" />
                    {{ t('cashpass.seatPicker.title') }}
                </q-toolbar-title>
                <q-btn dense flat round icon="close" color="grey-4" @click="onDialogCancel" />
            </q-toolbar>

            <q-card-section class="q-pa-md">
                <q-input v-model="search" outlined dark dense autofocus clearable
                    :label="t('cashpass.seatPicker.search')" :hint="t('cashpass.seatPicker.hint')">
                    <template v-slot:prepend>
                        <q-icon name="search" />
                    </template>
                </q-input>

                <q-list v-if="filtered.length > 0" separator class="rounded-borders q-mt-md"
                    style="max-height: 48vh; overflow: auto">
                    <q-item v-for="number in filtered" :key="number" clickable v-ripple
                        :active="number === selected" active-class="bg-primary text-dark"
                        @click="selected = number">
                        <q-item-section avatar>
                            <q-icon name="confirmation_number" />
                        </q-item-section>
                        <q-item-section>
                            <q-item-label class="text-mono">{{ number }}</q-item-label>
                        </q-item-section>
                        <q-item-section side v-if="number === selected">
                            <q-icon name="check" />
                        </q-item-section>
                    </q-item>
                </q-list>
                <div v-else class="text-caption text-grey-5 text-center q-mt-lg">
                    {{ t('cashpass.seatPicker.empty') }}
                </div>
            </q-card-section>

            <q-card-actions class="q-pa-md q-pt-none" align="right">
                <q-btn color="grey-6" :label="t('cashpass.seatPicker.cancel')" flat @click="onDialogCancel" />
                <q-btn color="primary" :label="t('cashpass.seatPicker.confirm')" unelevated
                    :disable="!selected" @click="onSubmit" />
            </q-card-actions>
        </q-card>
    </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDialogPluginComponent } from 'quasar'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
    /** Seat numbers not yet pinned on the map, in the order they should be offered. */
    available: string[]
}>()

defineEmits([
    ...useDialogPluginComponent.emits,
])

const { t } = useI18n()
const { dialogRef, onDialogHide, onDialogOK, onDialogCancel } = useDialogPluginComponent()

const search = ref('')
const selected = ref('')

const filtered = computed(() => {
    const query = search.value.trim().toLowerCase()
    if (!query) return props.available
    return props.available.filter((number) => number.toLowerCase().includes(query))
})

const onSubmit = () => {
    if (!selected.value) return
    onDialogOK(selected.value)
}
</script>
