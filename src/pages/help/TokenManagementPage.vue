<template>
  <div class="column q-gutter-y-md">
    <div>
      <div class="text-h4 text-weight-bold text-white">
        {{ $t('help.tokenManagement.title') }}
      </div>
      <p
        class="text-body1 text-grey-4 q-mt-sm q-mb-none help-copy"
        v-html="$t('help.tokenManagement.lead')"
      ></p>
    </div>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="row items-center no-wrap q-gutter-x-sm q-mb-sm">
          <q-icon name="payments" size="26px" color="positive" />
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.tokenManagement.fungibleReservesTitle') }}
          </div>
        </div>
        <div
          class="text-body2 text-grey-3 help-copy"
          v-html="$t('help.tokenManagement.fungibleReservesBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="row items-center no-wrap q-gutter-x-sm q-mb-sm">
          <q-icon name="art_track" size="26px" color="primary" />
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.tokenManagement.nftReservesTitle') }}
          </div>
        </div>
        <div
          class="text-body2 text-grey-3 help-copy"
          v-html="$t('help.tokenManagement.nftReservesBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="row items-center no-wrap q-gutter-x-sm q-mb-sm">
          <q-icon name="send" size="26px" color="secondary" />
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.tokenManagement.issuanceTitle') }}
          </div>
        </div>
        <div
          class="text-body2 text-grey-3 help-copy"
          v-html="$t('help.tokenManagement.issuanceBody')"
        ></div>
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
            v-html="$t('help.tokenManagement.note')"
          ></div>
        </div>
      </q-card-section>
    </q-card>
  </div>
</template>
