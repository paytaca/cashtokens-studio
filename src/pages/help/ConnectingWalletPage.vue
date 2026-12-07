<template>
  <div class="column q-gutter-y-md">
    <div>
      <div class="text-h4 text-weight-bold text-white">
        {{ $t('help.connectingWallet.title') }}
      </div>
      <p
        class="text-body1 text-grey-4 q-mt-sm q-mb-none help-copy"
        v-html="$t('help.connectingWallet.lead')"
      ></p>
    </div>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="text-h6 text-weight-bold text-white">
          {{ $t('help.connectingWallet.whyTitle') }}
        </div>
        <div
          class="text-body2 text-grey-3 q-mt-sm help-copy"
          v-html="$t('help.connectingWallet.whyBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="text-h6 text-weight-bold text-white">
          {{ $t('help.connectingWallet.whatTitle') }}
        </div>
        <div
          class="text-body2 text-grey-3 q-mt-sm help-copy"
          v-html="$t('help.connectingWallet.whatBody')"
        ></div>
      </q-card-section>
    </q-card>

    <div>
      <div class="text-h5 text-weight-bold text-white q-mb-sm">
        {{ $t('help.connectingWallet.chooseTitle') }}
      </div>
      <div class="row q-col-gutter-md">
        <div class="col-12 col-md-6">
          <q-card flat class="bg-dark rounded-borders full-height">
            <q-card-section class="q-gutter-y-sm">
              <div class="row items-center no-wrap q-gutter-x-sm">
                <q-avatar rounded size="44px" class="help-wallet-logo">
                  <q-img
                    :src="WIZARDCONNECT_LOGO"
                    :alt="$t('help.connectingWallet.wizardTitle')"
                    fit="contain"
                  />
                </q-avatar>
                <div class="text-h6 text-weight-bold text-white">
                  {{ $t('help.connectingWallet.wizardTitle') }}
                </div>
                <q-badge color="primary" class="q-ml-auto">{{
                  $t('help.common.recommended')
                }}</q-badge>
              </div>
              <div
                class="text-body2 text-grey-3 help-copy"
                v-html="$t('help.connectingWallet.wizardBody')"
              ></div>
            </q-card-section>
          </q-card>
        </div>

        <div class="col-12 col-md-6">
          <q-card flat class="bg-dark rounded-borders full-height">
            <q-card-section class="q-gutter-y-sm">
              <div class="row items-center no-wrap q-gutter-x-sm">
                <q-avatar
                  rounded
                  size="44px"
                  class="help-wallet-logo help-wallet-logo--light"
                >
                  <q-img
                    src="/images/walletconnect_icon.png"
                    :alt="$t('help.connectingWallet.walletConnectTitle')"
                    fit="contain"
                  />
                </q-avatar>
                <div class="text-h6 text-weight-bold text-white">
                  {{ $t('help.connectingWallet.walletConnectTitle') }}
                </div>
              </div>
              <div
                class="text-body2 text-grey-3 help-copy"
                v-html="$t('help.connectingWallet.walletConnectBody')"
              ></div>
            </q-card-section>
          </q-card>
        </div>
      </div>
    </div>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section>
        <div class="text-h6 text-weight-bold text-white">
          {{ $t('help.connectingWallet.differenceTitle') }}
        </div>
        <div
          class="text-body2 text-grey-3 q-mt-sm help-copy"
          v-html="$t('help.connectingWallet.differenceBody')"
        ></div>
      </q-card-section>
    </q-card>

    <q-card flat class="bg-dark rounded-borders">
      <q-card-section class="row no-wrap q-gutter-x-md">
        <q-icon name="link_off" size="28px" color="grey-5" class="q-mt-xs" />
        <div>
          <div class="text-h6 text-weight-bold text-white">
            {{ $t('help.connectingWallet.disconnectTitle') }}
          </div>
          <div
            class="text-body2 text-grey-3 q-mt-sm help-copy"
            v-html="$t('help.connectingWallet.disconnectBody')"
          ></div>
        </div>
      </q-card-section>
    </q-card>
  </div>
</template>

<script setup lang="ts">
import { WIZARDCONNECT_LOGO } from 'wizardconnect-vue';
</script>

<style scoped>
.help-wallet-logo {
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.06);
}

/* WalletConnect's mark is drawn for a light background. */
.help-wallet-logo--light {
  background: #fff;
  padding: 4px;
}
</style>
