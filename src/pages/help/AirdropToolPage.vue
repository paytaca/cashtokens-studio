<template>
  <div class="column q-gutter-y-md">
    <div>
      <div class="text-h4 text-weight-bold text-white">
        {{ $t('help.airdropTool.title') }}
      </div>
      <p
        class="text-body1 text-grey-4 q-mt-sm q-mb-none help-copy"
        v-html="$t('help.airdropTool.lead')"
      ></p>
    </div>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="row items-center no-wrap q-gutter-x-sm q-mb-sm">
          <q-icon name="mdi-parachute" size="26px" color="primary" />
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.airdropTool.whatTitle') }}
          </div>
        </div>
        <div
          class="text-body2 text-grey-3 help-copy"
          v-html="$t('help.airdropTool.whatBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="text-h6 text-weight-bold text-white">
          {{ $t('help.airdropTool.stepsTitle') }}
        </div>
        <div
          class="text-body2 text-grey-3 q-mt-sm help-copy"
          v-html="$t('help.airdropTool.stepsBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section class="row no-wrap q-gutter-x-md">
        <q-icon
          name="mdi-account-check"
          size="28px"
          color="positive"
          class="q-mt-xs"
        />
        <div>
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.airdropTool.optInTitle') }}
          </div>
          <div
            class="text-body2 text-grey-3 q-mt-sm help-copy"
            v-html="$t('help.airdropTool.optInBody')"
          ></div>
        </div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section class="row no-wrap q-gutter-x-md">
        <q-icon name="info" size="28px" color="warning" class="q-mt-xs" />
        <div>
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.common.note') }}
          </div>
          <div
            class="text-body2 text-grey-3 q-mt-sm help-copy"
            v-html="$t('help.airdropTool.note')"
          ></div>
        </div>
      </q-card-section>
    </q-card>
  </div>
</template>
