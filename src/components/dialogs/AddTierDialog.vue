<template>
    <q-dialog ref="dialogRef" @hide="onDialogHide">
        <q-card class="bg-dark text-grey-2 rounded-borders" style="width: 100%; max-width: 32rem">
            <q-card-section class="row items-center q-gutter-x-sm">
                <q-icon name="confirmation_number" color="primary" size="28px" />
                <div class="col">
                    <div class="text-h6">{{ t('cashpass.tiers.dialogTitle') }}</div>
                    <div class="text-caption text-grey-5">
                        {{ t('cashpass.tiers.dialogDescription') }}
                    </div>
                </div>
            </q-card-section>

            <q-card-section class="q-gutter-y-md">
                <div class="row items-center q-gutter-x-sm">
                    <q-chip dense color="grey-9" text-color="white">
                        {{ t('cashpass.tiers.type') }} {{ nextType ?? '—' }}
                    </q-chip>
                    <q-chip dense color="grey-9" text-color="white">
                        {{ t('cashpass.tiers.available', { count: availableBuffer }) }}
                    </q-chip>
                </div>

                <q-input v-model="name" outlined dark dense :label="t('cashpass.tiers.name')"
                    :hint="t('cashpass.tiers.nameHint')" lazy-rules
                    :rules="[(value: string) => Boolean(value?.trim()) || t('cashpass.tiers.nameRequired')]" />
                <q-input v-model="description" outlined dark dense type="textarea" autogrow
                    :label="t('cashpass.tiers.descriptionLabel')"
                    :hint="t('cashpass.tiers.descriptionHint')" />
                <div class="row q-col-gutter-md">
                    <div class="col-12 col-sm-6">
                        <q-input v-model.number="priceSats" type="number" :min="0" outlined dark dense
                            :label="t('cashpass.tiers.price')" :hint="t('cashpass.tiers.priceHint')"
                            lazy-rules :rules="[(value: number) => Number.isInteger(value) && value >= 0 || t('cashpass.tiers.priceInvalid')]" />
                    </div>
                    <div class="col-12 col-sm-6">
                        <q-input v-model.number="maxQuantity" type="number" :min="1" :max="availableBuffer"
                            outlined dark dense :label="t('cashpass.tiers.maxQuantity')"
                            :hint="t('cashpass.tiers.maxQuantityHint')" lazy-rules :rules="[maxQuantityRule]" />
                    </div>
                </div>

                <div v-if="availableBuffer < 1"
                    class="text-caption text-negative flex items-center q-gutter-x-xs">
                    <q-icon name="warning" size="14px" />
                    <span>{{ t('cashpass.tiers.noCapacity') }}</span>
                </div>
            </q-card-section>

            <q-card-actions align="right">
                <q-btn flat no-caps :label="t('cashpass.tiers.cancel')" color="grey-5" @click="onDialogCancel" />
                <q-btn unelevated no-caps :label="t('cashpass.tiers.confirm')" color="primary" text-color="dark"
                    :disable="!valid" @click="onConfirm" />
            </q-card-actions>
        </q-card>
    </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDialogPluginComponent } from 'quasar'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
    availableBuffer: number
    nextType?: number
}>()

defineEmits([...useDialogPluginComponent.emits])

const { t } = useI18n()
const { dialogRef, onDialogHide, onDialogOK, onDialogCancel } = useDialogPluginComponent()

const name = ref('')
const description = ref('')
const priceSats = ref(0)
const maxQuantity = ref(Math.max(1, Math.min(props.availableBuffer, 10)))

const maxQuantityRule = (value: number) =>
    Number.isInteger(value) && value >= 1 && value <= props.availableBuffer
        ? true
        : t('cashpass.tiers.maxQuantityRule', { available: props.availableBuffer })

const valid = computed(() =>
    Boolean(name.value.trim()) &&
    Number.isInteger(priceSats.value) &&
    priceSats.value >= 0 &&
    Number.isInteger(maxQuantity.value) &&
    maxQuantity.value >= 1 &&
    maxQuantity.value <= props.availableBuffer
)

const onConfirm = () => {
    if (!valid.value) return
    onDialogOK({
        name: name.value.trim(),
        description: description.value.trim(),
        priceSats: Number(priceSats.value),
        maxQuantity: Number(maxQuantity.value),
    })
}
</script>
