<template>
  <div class="column q-gutter-y-md">
    <div>
      <div class="text-h4 text-weight-bold text-white">
        {{ $t('help.introduction.title') }}
      </div>
      <p
        class="text-body1 text-grey-4 q-mt-sm q-mb-none help-copy"
        v-html="$t('help.introduction.lead')"
      ></p>
    </div>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="text-h6 text-weight-bold text-white">
          {{ $t('help.introduction.whatTitle') }}
        </div>
        <div
          class="text-body2 text-grey-3 q-mt-sm help-copy"
          v-html="$t('help.introduction.whatBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="text-h6 text-weight-bold text-white">
          {{ $t('help.introduction.studioTitle') }}
        </div>
        <div
          class="text-body2 text-grey-3 q-mt-sm help-copy"
          v-html="$t('help.introduction.studioBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section class="row no-wrap q-gutter-x-md">
        <q-icon name="key" size="28px" color="warning" class="q-mt-xs" />
        <div>
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.introduction.keysTitle') }}
          </div>
          <div
            class="text-body2 text-grey-3 q-mt-sm help-copy"
            v-html="$t('help.introduction.keysBody')"
          ></div>
        </div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section class="row no-wrap q-gutter-x-md">
        <q-icon name="menu_book" size="28px" color="primary" class="q-mt-xs" />
        <div>
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.introduction.nextTitle') }}
          </div>
          <div
            class="text-body2 text-grey-3 q-mt-sm help-copy"
            v-html="$t('help.introduction.nextBody')"
          ></div>
        </div>
      </q-card-section>
    </q-card>
  </div>
</template>
