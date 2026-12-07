<template>
  <q-page class="bg-dark-page text-grey-1">
    <div class="row justify-center q-pa-md">
      <div class="col-12 col-lg-10">
        <div class="q-mb-md q-px-sm">
          <q-btn
            flat
            dense
            no-caps
            to="/"
            :aria-label="$t('help.home')"
            class="help-home-btn"
          >
            <q-avatar rounded size="32px" class="q-mr-sm">
              <q-img src="/images/cts_icon.png" fit="contain" />
            </q-avatar>
            <span class="text-weight-medium">{{ $t('help.home') }}</span>
          </q-btn>
        </div>

        <div class="row q-col-gutter-lg">
          <div class="col-12 col-md-4 col-lg-3">
            <!-- Mobile: the topic list collapses so the article stays close to the top of the screen. -->
            <q-card v-if="$q.screen.lt.md" flat class="bg-dark rounded-borders">
              <q-expansion-item
                icon="menu_book"
                :label="$t('help.nav.title')"
                expand-separator
              >
                <HelpNav />
              </q-expansion-item>
            </q-card>

            <q-card v-else flat class="bg-dark rounded-borders help-nav-card">
              <q-card-section class="q-pb-none">
                <div class="text-overline text-grey-5">
                  {{ $t('help.nav.title') }}
                </div>
              </q-card-section>
              <HelpNav />
            </q-card>
          </div>

          <div class="col-12 col-md-8 col-lg-9 help-content">
            <router-view />
          </div>
        </div>
      </div>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import HelpNav from 'src/components/help/HelpNav.vue';
</script>

<style scoped>
.help-home-btn {
  color: rgba(255, 255, 255, 0.7);
  padding-left: 4px;
}

.help-home-btn:hover {
  color: #fff;
}

.help-nav-card {
  position: sticky;
  top: 24px;
}

/* The article copy is authored as small HTML strings so inline emphasis and lists stay in the
   translation resources. Give that markup the spacing Quasar's typography does not provide. */
.help-content :deep(.help-copy p) {
  margin: 0 0 8px;
}

.help-content :deep(.help-copy p:last-child) {
  margin-bottom: 0;
}

.help-content :deep(.help-copy ul),
.help-content :deep(.help-copy ol) {
  margin: 8px 0;
  padding-left: 20px;
}

.help-content :deep(.help-copy li) {
  margin-bottom: 6px;
}

.help-content :deep(.help-copy li:last-child) {
  margin-bottom: 0;
}

.help-content :deep(.help-copy strong) {
  color: #fff;
  font-weight: 600;
}
</style>
