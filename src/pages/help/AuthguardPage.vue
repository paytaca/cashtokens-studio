<template>
  <div class="column q-gutter-y-md">
    <div>
      <div class="text-h4 text-weight-bold text-white">
        {{ $t('help.authguard.title') }}
      </div>
      <p
        class="text-body1 text-grey-4 q-mt-sm q-mb-none help-copy"
        v-html="$t('help.authguard.lead')"
      ></p>
    </div>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="row items-center no-wrap q-gutter-x-sm q-mb-sm">
          <q-icon name="mdi-safe-square-outline" size="26px" color="warning" />
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.authguard.whatTitle') }}
          </div>
        </div>
        <div
          class="text-body2 text-grey-3 help-copy"
          v-html="$t('help.authguard.whatBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="row items-center no-wrap q-gutter-x-sm q-mb-sm">
          <q-icon name="key" size="26px" color="warning" />
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.authguard.keyTitle') }}
          </div>
        </div>
        <div
          class="text-body2 text-grey-3 help-copy"
          v-html="$t('help.authguard.keyBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="text-h6 text-weight-bold text-white">
          {{ $t('help.authguard.whyTitle') }}
        </div>
        <div
          class="text-body2 text-grey-3 q-mt-sm help-copy"
          v-html="$t('help.authguard.whyBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders authguard-warning">
      <q-card-section class="row no-wrap q-gutter-x-md">
        <q-icon
          name="mdi-shield-alert"
          size="28px"
          color="negative"
          class="q-mt-xs"
        />
        <div>
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.common.important') }}
          </div>
          <div
            class="text-body2 text-grey-3 q-mt-sm help-copy"
            v-html="$t('help.authguard.warning')"
          ></div>
        </div>
      </q-card-section>
    </q-card>
  </div>
</template>

<style scoped>
.authguard-warning {
  border: 1px solid rgba(244, 67, 54, 0.35);
}
</style>
